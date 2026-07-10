import { evaluateFallback } from './fallback-evaluator';
import { PolicyInput } from './policy-input';

function buildInput(overrides: Partial<PolicyInput> = {}): PolicyInput {
  return {
    subject: {
      id: 'user-1',
      tenant_id: 'tenant-a',
      roles: ['manager'],
      authority_over_org_ids: ['org-child-2', 'org-grandchild'],
      member_of_org_ids: [],
    },
    action: 'approve_expense',
    resource: {
      type: 'expense',
      id: 'expense-1',
      tenant_id: 'tenant-a',
      org_id: 'org-grandchild',
      amount: 300,
    },
    ...overrides,
  };
}

describe('evaluateFallback (mirrors policy/authz.rego)', () => {
  it('allows a manager to approve a $300 expense within their org authority', () => {
    expect(evaluateFallback(buildInput())).toBe(true);
  });

  it('denies cross-tenant access even with matching role/scope', () => {
    const input = buildInput({
      resource: {
        type: 'expense',
        id: 'expense-2',
        tenant_id: 'tenant-b',
        org_id: 'org-grandchild',
        amount: 300,
      },
    });
    expect(evaluateFallback(input)).toBe(false);
  });

  it('denies employees from approving expenses (role does not grant approve_expense)', () => {
    const input = buildInput({
      subject: {
        id: 'user-3',
        tenant_id: 'tenant-a',
        roles: ['employee'],
        authority_over_org_ids: [],
        member_of_org_ids: ['org-grandchild'],
      },
    });
    expect(evaluateFallback(input)).toBe(false);
  });

  it('allows an employee to view an expense in their own org via member_of_org_ids', () => {
    const input = buildInput({
      subject: {
        id: 'user-3',
        tenant_id: 'tenant-a',
        roles: ['employee'],
        authority_over_org_ids: [],
        member_of_org_ids: ['org-grandchild'],
      },
      action: 'view_expense',
    });
    expect(evaluateFallback(input)).toBe(true);
  });

  it('denies a manager approving a $10,000 expense (ABAC threshold)', () => {
    const input = buildInput({
      resource: {
        type: 'expense',
        id: 'expense-4',
        tenant_id: 'tenant-a',
        org_id: 'org-grandchild',
        amount: 10000,
      },
    });
    expect(evaluateFallback(input)).toBe(false);
  });

  it('allows an admin to approve any amount via tenant-wide bypass', () => {
    const input = buildInput({
      subject: {
        id: 'user-admin',
        tenant_id: 'tenant-a',
        roles: ['admin'],
        authority_over_org_ids: [],
        member_of_org_ids: [],
      },
      resource: {
        type: 'expense',
        id: 'expense-5',
        tenant_id: 'tenant-a',
        org_id: 'org-grandchild',
        amount: 10000,
      },
    });
    expect(evaluateFallback(input)).toBe(true);
  });

  it('denies access when org is outside both authority and membership scope', () => {
    const input = buildInput({
      resource: {
        type: 'expense',
        id: 'expense-6',
        tenant_id: 'tenant-a',
        org_id: 'some-unrelated-org',
        amount: 50,
      },
    });
    expect(evaluateFallback(input)).toBe(false);
  });

  it('allows a manager to approve exactly at the $500 threshold', () => {
    const input = buildInput({
      resource: {
        type: 'expense',
        id: 'expense-7',
        tenant_id: 'tenant-a',
        org_id: 'org-grandchild',
        amount: 500,
      },
    });
    expect(evaluateFallback(input)).toBe(true);
  });
});
