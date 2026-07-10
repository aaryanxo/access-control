export interface Tenant {
  id: string;
  name: string;
  createdAt: Date;
}

export interface User {
  id: string;
  tenantId: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
}

export interface Org {
  id: string;
  tenantId: string;
  name: string;
  parentOrgId: string | null;
  createdAt: Date;
}

export interface OrgHead {
  orgId: string;
  userId: string;
  tenantId: string;
}

export interface OrgMember {
  orgId: string;
  userId: string;
  tenantId: string;
}

export interface Role {
  id: string;
  tenantId: string;
  name: string;
}

export interface UserRole {
  userId: string;
  roleId: string;
  tenantId: string;
}

export interface RolePermission {
  roleId: string;
  action: string;
  tenantId: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  subjectId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  decision: boolean;
  policyVersion: string;
  createdAt: Date;
}
