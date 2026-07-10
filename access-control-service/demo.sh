#!/usr/bin/env bash
# Executable demo script for the 7-step scenario in the README.
# Requires: access-control-service on :3000 and expense-service on :3001
# already running (see README "Run all three" quickstart). No OPA needed.
set -euo pipefail

ACS="${ACS_URL:-http://localhost:3000}"
EXP="${EXP_URL:-http://localhost:3001}"
KEY="${SERVICE_API_KEY:-expense-dev-key}"

json() { python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])"; }

echo "== 1. Login as tenant-A manager =="
MGR_TOKEN=$(curl -s -X POST "$ACS/v1/auth/login" -H 'Content-Type: application/json' \
  -d '{"email":"manager@tenant-a.example.com","password":"password123"}' | json)
echo "JWT acquired."

echo
echo "== 2. Manager approves the \$300 expense under their org tree =="
curl -s -X POST "$ACS/v1/check" -H 'Content-Type: application/json' -H "x-service-api-key: $KEY" -d '{
  "subject_id":"tenant-a-user-manager","tenant_id":"tenant-a","action":"approve_expense",
  "resource":{"type":"expense","id":"expense-tenant-a-1","tenant_id":"tenant-a","org_id":"tenant-a-org-grandchild","amount":300}
}'; echo
echo "-- same, via expense-service --"
curl -s -X POST "$EXP/expenses/expense-tenant-a-1/approve" -H 'Content-Type: application/json' \
  -d '{"subject_id":"tenant-a-user-manager"}'; echo

echo
echo "== 3. Same manager tries approving a tenant-B expense (tenant isolation -> denied) =="
curl -s -X POST "$ACS/v1/check" -H 'Content-Type: application/json' -H "x-service-api-key: $KEY" -d '{
  "subject_id":"tenant-a-user-manager","tenant_id":"tenant-a","action":"approve_expense",
  "resource":{"type":"expense","id":"expense-tenant-b-1","tenant_id":"tenant-b","org_id":"tenant-b-org-grandchild","amount":300}
}'; echo

echo
echo "== 4. Tenant-A employee tries to approve (role lacks approve_expense -> denied) =="
curl -s -X POST "$ACS/v1/check" -H 'Content-Type: application/json' -H "x-service-api-key: $KEY" -d '{
  "subject_id":"tenant-a-user-employee","tenant_id":"tenant-a","action":"approve_expense",
  "resource":{"type":"expense","id":"expense-tenant-a-1","tenant_id":"tenant-a","org_id":"tenant-a-org-grandchild","amount":300}
}'; echo

echo
echo "== 5. Employee views their own expense (view_expense via member_of_org_ids -> allowed) =="
curl -s -X POST "$ACS/v1/check" -H 'Content-Type: application/json' -H "x-service-api-key: $KEY" -d '{
  "subject_id":"tenant-a-user-employee","tenant_id":"tenant-a","action":"view_expense",
  "resource":{"type":"expense","id":"expense-tenant-a-1","tenant_id":"tenant-a","org_id":"tenant-a-org-grandchild","amount":300}
}'; echo

echo
echo "== 6. Manager tries approving a \$10,000 expense (ABAC threshold -> denied) =="
curl -s -X POST "$ACS/v1/check" -H 'Content-Type: application/json' -H "x-service-api-key: $KEY" -d '{
  "subject_id":"tenant-a-user-manager","tenant_id":"tenant-a","action":"approve_expense",
  "resource":{"type":"expense","id":"expense-tenant-a-huge","tenant_id":"tenant-a","org_id":"tenant-a-org-grandchild","amount":10000}
}'; echo

echo
echo "== 7. Admin reads the audit log =="
ADMIN_TOKEN=$(curl -s -X POST "$ACS/v1/auth/login" -H 'Content-Type: application/json' \
  -d '{"email":"admin@tenant-a.example.com","password":"password123"}' | json)
curl -s -X GET "$ACS/v1/audit-log?tenant_id=tenant-a" -H "Authorization: Bearer $ADMIN_TOKEN"; echo
