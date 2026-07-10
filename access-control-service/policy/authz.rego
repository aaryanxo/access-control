package authz.authz

# Real Rego policy, used only when a real OPA process is running
# (OPA_URL, default http://localhost:8181/v1/data/authz/authz/allow).
# Logic here MUST stay identical to src/check/policy/fallback-evaluator.ts,
# which is used transparently whenever OPA is unreachable.

default allow = false

# In production this map syncs from the role_permissions table via OPA's
# data API (`data.role_actions`); hardcoded here for the take-home demo.
role_actions := {
	"admin": {"approve_expense", "view_expense", "delete_expense"},
	"manager": {"approve_expense", "view_expense"},
	"employee": {"view_expense"},
}

same_tenant {
	input.subject.tenant_id == input.resource.tenant_id
}

role_grants_action {
	some role
	role := input.subject.roles[_]
	role_actions[role][input.action]
}

scope_allows {
	input.resource.org_id == input.subject.authority_over_org_ids[_]
}

scope_allows {
	input.resource.org_id == input.subject.member_of_org_ids[_]
}

scope_allows {
	input.subject.roles[_] == "admin"
}

is_manager_not_admin {
	input.subject.roles[_] == "manager"
	not input.subject.roles[_] == "admin"
}

exceeds_manager_threshold {
	input.action == "approve_expense"
	is_manager_not_admin
	input.resource.amount > 500
}

allow {
	same_tenant
	role_grants_action
	scope_allows
	not exceeds_manager_threshold
}
