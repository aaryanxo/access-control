import { Injectable } from '@nestjs/common';
import {
  AuditLogEntry,
  Org,
  OrgHead,
  OrgMember,
  Role,
  RolePermission,
  Tenant,
  User,
  UserRole,
} from './types';
import { TenantContextService } from './tenant-context.service';

/**
 * Single in-memory data store standing in for Postgres. All read/write
 * methods enforce tenant isolation via TenantContextService the same way
 * Postgres RLS policies would scope every query to `app.current_tenant`.
 */
@Injectable()
export class DbService {
  tenants: Tenant[] = [];
  users: User[] = [];
  orgs: Org[] = [];
  orgHeads: OrgHead[] = [];
  orgMembers: OrgMember[] = [];
  roles: Role[] = [];
  userRoles: UserRole[] = [];
  rolePermissions: RolePermission[] = [];
  auditLog: AuditLogEntry[] = [];

  constructor(private readonly tenantContext: TenantContextService) {}

  private assertTenant(rowTenantId: string): void {
    const ctx = this.tenantContext.getContext();
    if (ctx.tenantId !== null && ctx.tenantId !== rowTenantId) {
      throw new Error('Cross-tenant access denied by tenant context (RLS simulation)');
    }
  }

  private scoped<T extends { tenantId: string }>(rows: T[]): T[] {
    const tenantId = this.tenantContext.getTenantId();
    if (tenantId === null) return rows;
    return rows.filter((r) => r.tenantId === tenantId);
  }

  findUsersByTenant(): User[] {
    return this.scoped(this.users);
  }

  findUserByEmailGlobal(email: string): User | undefined {
    // Login must search across tenants by email before tenant is known.
    return this.users.find((u) => u.email === email);
  }

  findUserById(id: string): User | undefined {
    return this.scoped(this.users).find((u) => u.id === id);
  }

  findOrgsByTenant(): Org[] {
    return this.scoped(this.orgs);
  }

  findOrgById(id: string): Org | undefined {
    return this.scoped(this.orgs).find((o) => o.id === id);
  }

  addOrg(org: Org): void {
    this.assertTenant(org.tenantId);
    this.orgs.push(org);
  }

  addOrgHead(head: OrgHead): void {
    this.assertTenant(head.tenantId);
    this.orgHeads.push(head);
  }

  addOrgMember(member: OrgMember): void {
    this.assertTenant(member.tenantId);
    this.orgMembers.push(member);
  }

  findOrgHeadsByUser(userId: string): OrgHead[] {
    return this.scoped(this.orgHeads).filter((h) => h.userId === userId);
  }

  findOrgMembersByUser(userId: string): OrgMember[] {
    return this.scoped(this.orgMembers).filter((m) => m.userId === userId);
  }

  addRole(role: Role): void {
    this.assertTenant(role.tenantId);
    this.roles.push(role);
  }

  findRoleById(id: string): Role | undefined {
    return this.scoped(this.roles).find((r) => r.id === id);
  }

  findRolesByTenant(): Role[] {
    return this.scoped(this.roles);
  }

  addRolePermission(perm: RolePermission): void {
    this.assertTenant(perm.tenantId);
    this.rolePermissions.push(perm);
  }

  addUserRole(userRole: UserRole): void {
    this.assertTenant(userRole.tenantId);
    this.userRoles.push(userRole);
  }

  findRoleNamesForUser(userId: string): string[] {
    const roleIds = this.scoped(this.userRoles)
      .filter((ur) => ur.userId === userId)
      .map((ur) => ur.roleId);
    return this.scoped(this.roles)
      .filter((r) => roleIds.includes(r.id))
      .map((r) => r.name);
  }

  appendAuditLog(entry: AuditLogEntry): void {
    this.assertTenant(entry.tenantId);
    this.auditLog.push(entry);
  }

  findAuditLogByTenant(): AuditLogEntry[] {
    return this.scoped(this.auditLog);
  }
}
