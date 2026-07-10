# Access Control (take-home)

Three independent NestJS + TypeScript apps demonstrating a multi-tenant
Access Control Service (ACS) with OPA-style policy evaluation, org-hierarchy
based authority, RBAC + ABAC, tenant isolation, and audit logging.

- `access-control-service/` — the ACS itself (auth, orgs, roles, `/v1/check`, audit log)
- `expense-service/` — dummy service that calls the ACS before approving an expense
- `notification-service/` — dummy service proving the service-to-service call pattern

Everything runs **standalone with in-memory data seeded at boot** — no
Postgres, no OPA process, no Docker required to run or demo this.

## How the three relate

```
        JWT login                     service API key
  user ───────────► access-control-service ◄────────── expense-service
                          ▲   /v1/check                     │
                          │                                  │ (approve_expense)
                          └── in-memory tenants/orgs/roles    │
                                                       notification-service
                                                       (independent dummy, POST /notify)
```

`expense-service` and `notification-service` are **not** part of a Nest
monorepo workspace — each is a fully independent app with its own
package.json / tsconfig / nest-cli.json.

## Quickstart: run all three

```bash
# terminal 1
cd access-control-service
cp .env.example .env
npm install
npm run start        # listens on :3000, prints seed info

# terminal 2
cd expense-service
cp .env.example .env
npm install
npm run start        # listens on :3001

# terminal 3
cd notification-service
cp .env.example .env
npm install
npm run start        # listens on :3002
```

Then either run `access-control-service/demo.sh` (bash + curl + python3) or
follow the curl walkthrough below.

Seed data / IDs are printed to the ACS console at boot and available at
`GET http://localhost:3000/v1/seed-info`. All seeded users share the
password **`password123`** (dev-only, documented here on purpose).

## Data model

```
tenants(id, name, created_at)
users(id, tenant_id, email, password_hash, created_at)
orgs(id, tenant_id, name, parent_org_id, created_at)
org_heads(org_id, user_id, tenant_id)
org_members(org_id, user_id, tenant_id)
roles(id, tenant_id, name)
user_roles(user_id, role_id, tenant_id)
role_permissions(role_id, action, tenant_id)
audit_log(id, tenant_id, subject_id, action, resource_type, resource_id, decision, policy_version, created_at)
```

See `access-control-service/migrations/001_init.sql` for full DDL and example
RLS policies — **documentation only**, not executed. The running app uses
in-memory arrays (`src/common/db.service.ts`) scoped by an
`AsyncLocalStorage`-based `TenantContextService` that simulates
`SET LOCAL app.current_tenant` + Postgres RLS: every repo method checks the
current-request tenant context before returning rows.

## Org hierarchy resolution

Given a user + tenant, `OrgsService.getAuthorityOverOrgIds` starts from the
orgs the user directly heads (`org_heads`) and does a breadth-first walk
over `parent_org_id` children to flatten all descendant orgs — the in-memory
equivalent of a recursive CTE. `getMemberOfOrgIds` is non-recursive:
just the orgs in `org_members`.

## Seed data

Per tenant (`tenant-a`, `tenant-b`):
- 1 root org, 2 child orgs under root, 1 grandchild org under child-2
- 1 admin user (role `admin`)
- 1 manager user (role `manager`, **heads child-2** — the child with the
  grandchild under it — so `authority_over_org_ids` = `[child-2, grandchild]`)
- 1 employee user (role `employee`, **member of the grandchild org**)
- roles/role_permissions matching the static role→action map below
- expense-service seeds one $300 expense per tenant under the grandchild org
  (`expense-tenant-a-1`, `expense-tenant-b-1`), plus a $10,000 one for the
  ABAC-threshold demo (`expense-tenant-a-huge`)

Run `GET /v1/seed-info` for the exact generated IDs/emails.

## Policy logic

Implemented identically in `policy/authz.rego` (real Rego, used only if a
real OPA is running) and `src/check/policy/fallback-evaluator.ts` (in-process
TS evaluator, used automatically when OPA is unreachable):

- Default deny.
- Cross-tenant is always denied: `subject.tenant_id must == resource.tenant_id`.
- Static role → action map (in prod this would sync from `role_permissions`
  via OPA's data API):
  - `admin`: `approve_expense`, `view_expense`, `delete_expense`
  - `manager`: `approve_expense`, `view_expense`
  - `employee`: `view_expense`
- Scope allows if: `resource.org_id` ∈ `authority_over_org_ids`, OR
  ∈ `member_of_org_ids`, OR subject has role `admin` (tenant-wide bypass).
- ABAC: `approve_expense` + role `manager` (not `admin`) + `amount > 500`
  → denied even if otherwise scope-allowed. Admin has no amount limit.

`OpaClientService` POSTs to `OPA_URL`
(`http://localhost:8181/v1/data/authz/authz/allow` by default). On any
failure (ECONNREFUSED, timeout, etc.) it transparently falls back to the TS
evaluator and logs which path was used at debug level — no behavior change
for callers either way.

## AuthN

- `POST /v1/auth/login` — email+password, bcrypt-checked against seeded
  users, returns a JWT: `{sub, tenant_id, roles, iat, exp}`.
- JWT-authenticated endpoints derive `tenant_id` **only** from the verified
  JWT claim, never from the request body.
- Service-to-service calls (expense-service/notification-service → ACS) use
  a static shared-secret API key (`X-Service-Api-Key` header), checked by
  `ServiceApiKeyGuard`. These endpoints (`/v1/check`) accept an explicit
  `tenant_id`/`subject_id` in the body since there's no JWT to derive them
  from — see `.env.example` for the (dummy) per-service keys.
- JWT secret and service keys have insecure dev defaults — see
  `access-control-service/.env.example`. Do not use in production.

## Demo walkthrough (curl)

```bash
ACS=http://localhost:3000
EXP=http://localhost:3001

# 1. Login as tenant-A manager
curl -s -X POST $ACS/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"manager@tenant-a.example.com","password":"password123"}'

# 2. Manager approves the $300 expense under their org tree -> allowed:true
curl -s -X POST $ACS/v1/check -H 'Content-Type: application/json' \
  -H 'x-service-api-key: expense-dev-key' -d '{
  "subject_id":"tenant-a-user-manager","tenant_id":"tenant-a","action":"approve_expense",
  "resource":{"type":"expense","id":"expense-tenant-a-1","tenant_id":"tenant-a","org_id":"tenant-a-org-grandchild","amount":300}
}'
# ...and via expense-service itself:
curl -s -X POST $EXP/expenses/expense-tenant-a-1/approve -H 'Content-Type: application/json' \
  -d '{"subject_id":"tenant-a-user-manager"}'

# 3. Same manager tries approving a tenant-B expense -> allowed:false (tenant isolation)
curl -s -X POST $ACS/v1/check -H 'Content-Type: application/json' \
  -H 'x-service-api-key: expense-dev-key' -d '{
  "subject_id":"tenant-a-user-manager","tenant_id":"tenant-a","action":"approve_expense",
  "resource":{"type":"expense","id":"expense-tenant-b-1","tenant_id":"tenant-b","org_id":"tenant-b-org-grandchild","amount":300}
}'

# 4. Tenant-A employee tries to approve -> allowed:false (role doesn't grant approve_expense)
curl -s -X POST $ACS/v1/check -H 'Content-Type: application/json' \
  -H 'x-service-api-key: expense-dev-key' -d '{
  "subject_id":"tenant-a-user-employee","tenant_id":"tenant-a","action":"approve_expense",
  "resource":{"type":"expense","id":"expense-tenant-a-1","tenant_id":"tenant-a","org_id":"tenant-a-org-grandchild","amount":300}
}'

# 5. Employee views their own expense -> allowed:true (member_of_org_ids)
curl -s -X POST $ACS/v1/check -H 'Content-Type: application/json' \
  -H 'x-service-api-key: expense-dev-key' -d '{
  "subject_id":"tenant-a-user-employee","tenant_id":"tenant-a","action":"view_expense",
  "resource":{"type":"expense","id":"expense-tenant-a-1","tenant_id":"tenant-a","org_id":"tenant-a-org-grandchild","amount":300}
}'

# 6. Manager tries approving a $10,000 expense -> allowed:false (ABAC threshold)
curl -s -X POST $ACS/v1/check -H 'Content-Type: application/json' \
  -H 'x-service-api-key: expense-dev-key' -d '{
  "subject_id":"tenant-a-user-manager","tenant_id":"tenant-a","action":"approve_expense",
  "resource":{"type":"expense","id":"expense-tenant-a-huge","tenant_id":"tenant-a","org_id":"tenant-a-org-grandchild","amount":10000}
}'

# 7. Admin reads the audit log -> shows all the above decisions
ADMIN_TOKEN=$(curl -s -X POST $ACS/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"admin@tenant-a.example.com","password":"password123"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])")
curl -s "$ACS/v1/audit-log?tenant_id=tenant-a" -H "Authorization: Bearer $ADMIN_TOKEN"
```

Or just run `access-control-service/demo.sh` once all three services are up.

## Running the full docker-compose stack (optional)

Not required for the demo, but `access-control-service/docker-compose.yml`
shows how this would wire into a real OPA process:

```bash
cd access-control-service
docker compose up --build
```

## Tests

```bash
cd access-control-service
npm test
```

15 tests: 8 direct unit tests of the fallback policy evaluator
(`src/check/policy/fallback-evaluator.spec.ts`) covering tenant isolation,
role-based deny, org_members scope, ABAC threshold (incl. boundary at
exactly $500), admin bypass, and out-of-scope orgs — plus a 7-case e2e suite
against a real Nest app instance (`src/check/check.e2e.spec.ts`) hitting
`/v1/check` end-to-end with the seeded data, entirely in-memory, no OPA
process required.

## Explicitly out of scope

mTLS/SPIFFE, real distributed caching + Kafka-based cache invalidation,
Payroll/Reporting/Workflow/Invoice/User-management services, OPA bundle
API / dynamic policy push, DB-per-tenant or sharding, actually executing the
Postgres RLS policies (documented as SQL only — enforcement here is
simulated via the `AsyncLocalStorage`-based `TenantContextService`).

## Known deviations from a "real" production build

- Passwords are seeded in cleartext in this README/seed for demo
  convenience (`password123`) — obviously never do this in production.
- `expense-service`'s `POST /expenses/:id/approve` accepts `subject_id` in
  the request body rather than deriving it from a verified JWT, since it's
  a minimal dummy service standing in for "some other backend that already
  knows who's calling."
- The Rego file is illustrative/documentation-only; it is not executed by
  tests or the default run path (only if OPA_URL points at a real running
  OPA instance).
