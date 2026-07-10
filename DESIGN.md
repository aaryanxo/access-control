# Design Document — Access Control Service (ACS)

This document explains what the system is, how it's built, why it's built
that way, and what was deliberately left out. For "how do I run this,"
see the root [README.md](./README.md) — this file is the deeper explainer.

---

## 1. What this is

A **multi-tenant Access Control Service** for a SaaS platform: a single
NestJS service (`access-control-service`, "ACS") that answers one question
for every other service in the platform —

> Can subject **S** perform action **A** on resource **R**?

via `POST /v1/check`. Two intentionally minimal dummy services
(`expense-service`, `notification-service`) exist only to prove that a
real caller can integrate with ACS end-to-end — they are not products in
their own right.

The access model combines three things at once, because real SaaS
permissioning is rarely just one:

- **RBAC** — roles (`admin`, `manager`, `employee`) grant actions
  (`approve_expense`, `view_expense`, `delete_expense`).
- **Org-hierarchy scoping** — a manager's authority isn't global, it's
  bounded to the subtree of orgs they head (and, separately, the org(s)
  they're merely a member of).
- **ABAC** — a resource attribute (expense `amount`) can override an
  otherwise-valid role grant (a manager can approve expenses, but not
  ones over $500).

And all of it is hard-partitioned by **tenant** — no query, cache key, or
policy decision ever crosses a tenant boundary.

---

## 2. Architecture

```
                         ┌───────────────────────┐
  Client / other         │   Access Control       │        ┌──────────┐
  microservices  ───────▶│   Service (NestJS)      │───────▶│   OPA    │
  (expense-service,      │                         │  HTTP  │ (sidecar,│
  notification-service)  │  - AuthN (JWT / API key)│        │ optional)│
                         │  - Data resolution      │        └──────────┘
                         │  - Hierarchy flatten    │              │
                         │  - Audit logging        │   falls back │
                         └──────────┬──────────────┘   to in-process
                                    │                   TS evaluator
                                    ▼                   if OPA is down
                         ┌───────────────────────┐
                         │   In-memory data store  │
                         │  (tenants, users, roles, │
                         │   org tree, audit log)   │
                         │  AsyncLocalStorage-      │
                         │  scoped "RLS" per tenant │
                         └───────────────────────┘
```

**Request flow for `POST /v1/check`:**

1. Caller (e.g. `expense-service`) has already authenticated its own user
   and now needs an authorization decision. It calls ACS with a service
   API key plus `{subject_id, tenant_id, action, resource}`.
2. `TenantContextInterceptor` stashes `tenant_id` into an
   `AsyncLocalStorage` context for the lifetime of the request — every
   subsequent in-memory repo read checks this context before returning
   rows, so a bug that forgets a `WHERE tenant_id = ?` equivalent still
   can't leak cross-tenant data. This is the in-process stand-in for
   Postgres row-level security (see §4.2).
3. `CheckService` resolves, from the in-memory store: the subject's
   `roles`, `authority_over_org_ids` (orgs they head, plus all
   descendants — recursive), and `member_of_org_ids` (orgs they're a
   plain member of, non-recursive).
4. It assembles an OPA-shaped `input` document and calls
   `OpaClientService.evaluate(input)`.
5. `OpaClientService` tries `POST {OPA_URL}/v1/data/authz/authz/allow`
   first. If OPA isn't reachable (which is the default in this
   deliverable — see §3), it transparently calls an in-process
   TypeScript evaluator that implements **exactly** the same policy
   logic as the `.rego` file. The caller never knows which path served
   the decision; it's logged at debug level either way.
6. `CheckService` writes an audit log entry (fire-and-forget) and returns
   `{allowed, policy_version, checked_at}`.

---

## 3. Why "no real OPA/Postgres" and it still counts

The brief calls for OPA over HTTP and Postgres with RLS. This build
**implements both integration points as real, swappable code paths**, but
defaults to in-memory/in-process equivalents so the whole system runs
with `npm install && npm run start` and zero external processes:

| Concern | "Real" implementation (present, not required to run) | Default in this deliverable |
|---|---|---|
| Policy evaluation | `policy/authz.rego`, evaluated by an OPA sidecar over HTTP | `OpaClientService` tries OPA first, falls back to `fallback-evaluator.ts` — **identical logic**, hand-verified line-for-line, tested independently |
| Persistence + tenant isolation | `migrations/001_init.sql` (full DDL + example `ROW LEVEL SECURITY` policies) | In-memory arrays in `db.service.ts`, gated by an `AsyncLocalStorage` tenant context that plays the same role as `SET LOCAL app.current_tenant` |
| Deployment | `docker-compose.yml` + `Dockerfile` wiring Postgres + OPA + ACS | Three `npm run start` processes on the host |

This is a deliberate scope call: the assignment's substance is the
**access-control model** (hierarchy flattening, RBAC+ABAC composition,
tenant isolation, auditability) — not standing up infrastructure. The
docker-compose path exists to show the production shape without making
it a precondition for grading the actual logic.

If `OPA_URL` points at a real running OPA instance, `OpaClientService`
uses it with no code changes and no behavior difference — this was
verified by starting a real OPA container against the Rego file during
development.

---

## 4. Key design decisions

### 4.1 Hierarchy resolution

`OrgsService.getAuthorityOverOrgIds(userId, tenantId)`:
1. Base case — orgs this user directly heads (`org_heads`).
2. Recursive case — breadth-first walk over `parent_org_id` to pull in
   every descendant of those orgs.

This is the in-memory equivalent of the recursive CTE:

```sql
WITH RECURSIVE org_tree AS (
  SELECT o.id, o.parent_org_id FROM orgs o
  JOIN org_heads oh ON oh.org_id = o.id
  WHERE oh.user_id = $1 AND o.tenant_id = $2
  UNION ALL
  SELECT child.id, child.parent_org_id FROM orgs child
  JOIN org_tree parent ON child.parent_org_id = parent.id
)
SELECT id FROM org_tree;
```

`getMemberOfOrgIds` is deliberately **not** recursive — membership is a
direct relationship (I belong to my team), not an inherited one (I don't
inherit membership in my manager's other teams).

### 4.2 Two authority signals, one scope check

The original spec only modeled headship (`org_heads`) as a source of
scope. Partway through design we added `org_members` as a *second*, equal
signal, because otherwise an employee could never pass a scope check for
their own resources (e.g. viewing their own submitted expense) — they're
not a head of anything. The policy's `scope_allows` now accepts either:

```
scope_allows if resource.org_id ∈ authority_over_org_ids   # headship (+ descendants)
scope_allows if resource.org_id ∈ member_of_org_ids        # plain membership
scope_allows if "admin" ∈ roles                            # tenant-wide bypass
```

This is why the demo includes an "employee views their own expense" case
distinct from the approval flows — it's the only scenario that exercises
membership-based scope rather than headship-based scope.

### 4.3 RBAC and ABAC composed, not layered as an afterthought

The action grant and the ABAC threshold are combined into one `allow`
rule rather than "ABAC is an extra filter bolted onto RBAC's output":

```
allow if same_tenant AND role_grants_action AND scope_allows AND NOT exceeds_manager_threshold
exceeds_manager_threshold if action == approve_expense AND "manager" ∈ roles AND NOT "admin" ∈ roles AND amount > 500
```

Admins have no amount ceiling — the threshold only constrains
`manager`-granted `approve_expense`, modeling "a manager's delegated
authority is capped; the platform admin's isn't." This also means a user
who is *both* `admin` and `manager` isn't capped — admin wins, which
matches "admin bypasses org scope" from §4.2 for consistency.

### 4.4 Tenant isolation as a first-class, always-checked rule

`same_tenant` is checked before anything else in `allow`, not folded into
scope — a resource in a different tenant is denied even if (hypothetically)
an org ID collision or a bug elsewhere made `scope_allows` true. Defense
in depth was a stated non-functional requirement; this is where it shows
up in the policy layer, mirrored by the `AsyncLocalStorage` context at
the data layer (§3).

### 4.5 AuthN: two schemes, deliberately different trust boundaries

- **End users** (JWT): `tenant_id` is read only from the verified JWT
  claim (`{sub, tenant_id, roles, iat, exp}`), never from the request
  body. A malicious client editing a JSON body can't reassign itself to
  another tenant.
- **Service-to-service** (`expense-service` → ACS): a static shared-secret
  API key (`X-Service-Api-Key`), because there's no end-user JWT in that
  call — the calling service already authenticated its own user and is
  vouching for `subject_id`/`tenant_id` explicitly in the body. This is
  the trust boundary the take-home brief calls out for a static-key
  simplification (mTLS/SPIFFE noted as the production answer, not built).

### 4.6 Audit logging

Every `/v1/check` call — allow or deny — writes one `audit_log` row
(`subject_id`, `action`, `resource_type/id`, `tenant_id`, `decision`,
`policy_version`, `created_at`) fire-and-forget, so audit writes never
add latency to (or fail) the decision path. `GET /v1/audit-log` is
admin-only and tenant-scoped from the JWT, same as any other endpoint.

---

## 5. API reference

All bodies are JSON. JWT-authenticated endpoints require
`Authorization: Bearer <token>`; service endpoints require
`X-Service-Api-Key: <key>` (see `.env.example` for dev keys).

### `POST /v1/auth/login`
```bash
curl -s -X POST http://localhost:3000/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"manager@tenant-a.example.com","password":"password123"}'
```
```json
{ "access_token": "eyJhbGciOi..." }
```

### `POST /v1/check` — the core decision endpoint (service-authenticated)
```bash
curl -s -X POST http://localhost:3000/v1/check \
  -H 'Content-Type: application/json' \
  -H 'x-service-api-key: expense-dev-key' \
  -d '{
    "subject_id": "tenant-a-user-manager",
    "tenant_id": "tenant-a",
    "action": "approve_expense",
    "resource": {
      "type": "expense", "id": "expense-tenant-a-1",
      "tenant_id": "tenant-a", "org_id": "tenant-a-org-grandchild",
      "amount": 300
    }
  }'
```
```json
{ "allowed": true, "policy_version": "v1", "checked_at": "2026-07-10T12:00:00.000Z" }
```

### `POST /v1/orgs` (JWT, admin)
```json
{ "name": "New Team", "parent_org_id": "tenant-a-org-root" }
```

### `POST /v1/orgs/:orgId/heads` (JWT, admin)
```json
{ "user_id": "tenant-a-user-manager" }
```

### `POST /v1/roles` / `POST /v1/roles/:roleId/permissions` / `POST /v1/users/:userId/roles` (JWT, admin)
```json
// create role
{ "name": "auditor" }
// grant permission
{ "action": "view_expense" }
// assign role to user
{ "role_id": "role-uuid" }
```

### `GET /v1/audit-log?tenant_id=tenant-a` (JWT, admin)
```json
[
  {
    "id": "...", "tenant_id": "tenant-a", "subject_id": "tenant-a-user-manager",
    "action": "approve_expense", "resource_type": "expense", "resource_id": "expense-tenant-a-1",
    "decision": true, "policy_version": "v1", "created_at": "2026-07-10T12:00:00.000Z"
  }
]
```

### `GET /v1/seed-info` — debug convenience, returns all seeded IDs/emails for copy-pasteable demos.

### `expense-service`: `POST /expenses/:id/approve`
```bash
curl -s -X POST http://localhost:3001/expenses/expense-tenant-a-1/approve \
  -H 'Content-Type: application/json' -d '{"subject_id":"tenant-a-user-manager"}'
```
Calls ACS `/v1/check` internally and returns `200` or `403` accordingly.

### `notification-service`: `POST /notify`
```bash
curl -s -X POST http://localhost:3002/notify \
  -H 'Content-Type: application/json' -d '{"message":"expense approved"}'
```
Logs the payload; exists only to show the service-to-service call shape.

Full 7-step demo walkthrough (login → approve → tenant-isolation deny →
role deny → membership-scope allow → ABAC deny → audit log) is in the
root README and `access-control-service/demo.sh`.

---

## 6. Assumptions

- One resource type is modeled in depth (`expense`) — enough to prove the
  scoping/RBAC/ABAC model generalizes; other resource types would follow
  the same `{type, id, tenant_id, org_id, ...attrs}` shape.
- Resource-owning services (like `expense-service`) pass resource
  attributes (`org_id`, `amount`) directly in the `/v1/check` request
  rather than ACS reaching into their databases — ACS shouldn't own or
  query every other service's schema. This was an explicit "recommend
  option A" call in the original spec.
- A user has at most one role per action-granting purpose in the demo
  data, but `user_roles` supports many-to-many — the policy already
  unions actions across *all* of a subject's roles.
- "Manager heads an org" and "employee is a member of the org below it"
  is the minimum org shape needed to exercise both scope signals
  (headship + membership); real org charts would be deeper/wider but the
  resolution algorithm is depth-agnostic.
- Dev-only secrets (JWT secret, service API keys, seeded password
  `password123`) are intentionally checked into `.env.example` — called
  out repeatedly as non-production.

## 7. Tradeoffs

- **In-memory store over real Postgres** (see §3) — trades "runs
  anywhere with no setup" for "not actually durable or concurrent-safe."
  Acceptable for a take-home; the DDL and RLS policies are written so the
  swap to real Postgres is a repository-layer change, not a policy-layer
  one.
- **In-process fallback evaluator over requiring OPA** — trades "single
  source of truth for policy logic" for "runs standalone." Mitigated by
  keeping the two implementations logically identical and independently
  tested (`fallback-evaluator.spec.ts` + real e2e checks against
  `/v1/check`); a genuine production build would delete the fallback and
  make OPA a hard dependency.
- **Static role→action map (in Rego and in the fallback) instead of
  reading `role_permissions` at decision time** — simpler to demo, but
  means a `POST /v1/roles/:id/permissions` call doesn't actually change
  what OPA/the fallback evaluator will allow in this build. In
  production this map would be pushed to OPA via its data API (or the
  fallback would read straight from the `role_permissions` table) on
  every mutation.
- **No caching of decisions or hierarchy lookups** — every `/v1/check`
  recomputes the org walk from scratch. Simpler and always-correct, at
  the cost of latency that would matter at real scale. Documented next
  step: short-TTL cache of `authority_over_org_ids` per
  `(user_id, tenant_id)`, invalidated on `org_heads`/`orgs` mutation
  events (e.g. via a Kafka topic) — not built.
- **ACS as a hard dependency for every write path** — every other
  service's write flow blocks on an ACS round-trip. Deliberate tradeoff
  of simplicity over avoiding a central dependency; mitigated in a real
  deployment by running stateless ACS pods behind a load balancer rather
  than by decentralizing the decision.
- **Fire-and-forget audit writes** — an audit write can silently fail
  without failing the caller's request. Chosen so audit logging never
  adds latency or a new failure mode to the hot path; a stricter
  compliance posture might require synchronous, transactional audit
  writes instead.
- **Shared-secret service API keys instead of mTLS/SPIFFE** — cheap to
  build and demo, but a leaked key impersonates the whole service with
  no rotation story. Explicitly flagged as the production gap.

## 8. Explicitly out of scope

Per the original brief, not built (reasoning inline):

- **mTLS / SPIFFE** for service identity — static API keys used instead;
  time/complexity not justified for a take-home.
- **Distributed decision/hierarchy caching + Kafka-based invalidation** —
  documented as the real scaling path (§7) but adds infra without
  changing the access-control model being demonstrated.
- **Payroll / Reporting / Workflow / Invoice / User-management
  services** — only two dummy services are needed to prove the
  cross-service call pattern into ACS; building more products doesn't
  exercise new parts of the access-control model.
- **OPA bundle API / dynamic policy push** — Rego is loaded from a static
  file; a production system would push `role_permissions` as an OPA data
  document on change instead of hardcoding the map.
- **DB-per-tenant / shard routing** — a single logical store with
  tenant_id-scoped RLS (documented) is sufficient to demonstrate the
  isolation model at take-home scale; sharding is an operational
  scaling concern, not an access-control one.
