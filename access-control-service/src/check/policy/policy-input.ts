export interface PolicySubject {
  id: string;
  tenant_id: string;
  roles: string[];
  authority_over_org_ids: string[];
  member_of_org_ids: string[];
}

export interface PolicyResource {
  type: string;
  id: string;
  tenant_id: string;
  org_id: string;
  amount?: number;
}

export interface PolicyInput {
  subject: PolicySubject;
  action: string;
  resource: PolicyResource;
}
