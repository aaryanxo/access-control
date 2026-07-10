export interface Expense {
  id: string;
  orgId: string;
  amount: number;
  tenantId: string;
}

// Mirrors access-control-service's seeded IDs (see ACS README / GET /v1/seed-info).
export const EXPENSES: Expense[] = [
  { id: 'expense-tenant-a-1', orgId: 'tenant-a-org-grandchild', amount: 300, tenantId: 'tenant-a' },
  { id: 'expense-tenant-b-1', orgId: 'tenant-b-org-grandchild', amount: 300, tenantId: 'tenant-b' },
  { id: 'expense-tenant-a-huge', orgId: 'tenant-a-org-grandchild', amount: 10000, tenantId: 'tenant-a' },
];
