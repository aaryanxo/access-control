import { PolicyInput } from './policy-input';

/**
 * In-process TypeScript evaluator implementing IDENTICAL logic to
 * /policy/authz.rego. Used whenever a real OPA process is unreachable,
 * and directly in unit tests so no OPA process is needed to test policy.
 */
export const POLICY_VERSION = 'fallback-ts-v1';

// Mirrors the `role -> action` static map used in authz.rego's `data.roles`.
// In production this syncs from role_permissions table via OPA's data API.
const ROLE_ACTION_MAP: Record<string, string[]> = {
  admin: ['approve_expense', 'view_expense', 'delete_expense'],
  manager: ['approve_expense', 'view_expense'],
  employee: ['view_expense'],
};

const MANAGER_APPROVAL_THRESHOLD = 500;

export function evaluateFallback(input: PolicyInput): boolean {
  const { subject, action, resource } = input;

  if (subject.tenant_id !== resource.tenant_id) {
    return false;
  }

  const roleGrantsAction = subject.roles.some((role) => ROLE_ACTION_MAP[role]?.includes(action));
  if (!roleGrantsAction) {
    return false;
  }

  const scopeAllows =
    subject.authority_over_org_ids.includes(resource.org_id) ||
    subject.member_of_org_ids.includes(resource.org_id) ||
    subject.roles.includes('admin');
  if (!scopeAllows) {
    return false;
  }

  const isManagerNotAdmin = subject.roles.includes('manager') && !subject.roles.includes('admin');
  if (
    action === 'approve_expense' &&
    isManagerNotAdmin &&
    (resource.amount ?? 0) > MANAGER_APPROVAL_THRESHOLD
  ) {
    return false;
  }

  return true;
}
