import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DbService } from '../common/db.service';
import { TenantContextService } from '../common/tenant-context.service';

export const SEED_PASSWORD = 'password123';

export interface SeedTenantInfo {
  tenantId: string;
  tenantName: string;
  rootOrgId: string;
  childOrg1Id: string;
  childOrg2Id: string;
  grandchildOrgId: string;
  adminUserId: string;
  adminEmail: string;
  managerUserId: string;
  managerEmail: string;
  employeeUserId: string;
  employeeEmail: string;
  roleIds: { admin: string; manager: string; employee: string };
}

const ROLE_ACTIONS: Record<string, string[]> = {
  admin: ['approve_expense', 'view_expense', 'delete_expense'],
  manager: ['approve_expense', 'view_expense'],
  employee: ['view_expense'],
};

@Injectable()
export class SeedService implements OnModuleInit {
  private readonly logger = new Logger(SeedService.name);
  readonly tenants: SeedTenantInfo[] = [];

  constructor(private readonly db: DbService, private readonly tenantContext: TenantContextService) {}

  onModuleInit(): void {
    this.tenantContext.run({ tenantId: null }, () => {
      this.seedTenant('tenant-a', 'Tenant A');
      this.seedTenant('tenant-b', 'Tenant B');
    });
    this.logger.log('Seed complete. Seeded tenants:');
    for (const t of this.tenants) {
      this.logger.log(JSON.stringify(t, null, 2));
    }
    this.logger.log(`All seeded users share password: "${SEED_PASSWORD}"`);
  }

  private seedTenant(slug: string, name: string): void {
    const passwordHash = bcrypt.hashSync(SEED_PASSWORD, 10);
    const now = new Date();

    const tenantId = `${slug}`;
    this.db.tenants.push({ id: tenantId, name, createdAt: now });

    const rootOrgId = `${slug}-org-root`;
    const childOrg1Id = `${slug}-org-child-1`;
    const childOrg2Id = `${slug}-org-child-2`;
    const grandchildOrgId = `${slug}-org-grandchild`;

    this.db.orgs.push(
      { id: rootOrgId, tenantId, name: `${name} Root`, parentOrgId: null, createdAt: now },
      { id: childOrg1Id, tenantId, name: `${name} Child 1`, parentOrgId: rootOrgId, createdAt: now },
      { id: childOrg2Id, tenantId, name: `${name} Child 2`, parentOrgId: rootOrgId, createdAt: now },
      {
        id: grandchildOrgId,
        tenantId,
        name: `${name} Grandchild`,
        parentOrgId: childOrg2Id,
        createdAt: now,
      },
    );

    const roleIds = {
      admin: `${slug}-role-admin`,
      manager: `${slug}-role-manager`,
      employee: `${slug}-role-employee`,
    };
    for (const [roleName, roleId] of Object.entries(roleIds)) {
      this.db.roles.push({ id: roleId, tenantId, name: roleName });
      for (const action of ROLE_ACTIONS[roleName]) {
        this.db.rolePermissions.push({ roleId, action, tenantId });
      }
    }

    const adminUserId = `${slug}-user-admin`;
    const managerUserId = `${slug}-user-manager`;
    const employeeUserId = `${slug}-user-employee`;
    const adminEmail = `admin@${slug}.example.com`;
    const managerEmail = `manager@${slug}.example.com`;
    const employeeEmail = `employee@${slug}.example.com`;

    this.db.users.push(
      { id: adminUserId, tenantId, email: adminEmail, passwordHash, createdAt: now },
      { id: managerUserId, tenantId, email: managerEmail, passwordHash, createdAt: now },
      { id: employeeUserId, tenantId, email: employeeEmail, passwordHash, createdAt: now },
    );

    this.db.userRoles.push(
      { userId: adminUserId, roleId: roleIds.admin, tenantId },
      { userId: managerUserId, roleId: roleIds.manager, tenantId },
      { userId: employeeUserId, roleId: roleIds.employee, tenantId },
    );

    // Manager heads childOrg2 (the child that has the grandchild under it) -> authority
    // over childOrg2 + grandchildOrg via hierarchy resolution.
    this.db.orgHeads.push({ orgId: childOrg2Id, userId: managerUserId, tenantId });
    // Employee is a direct member of the grandchild org (no recursion needed for member_of).
    this.db.orgMembers.push({ orgId: grandchildOrgId, userId: employeeUserId, tenantId });

    this.tenants.push({
      tenantId,
      tenantName: name,
      rootOrgId,
      childOrg1Id,
      childOrg2Id,
      grandchildOrgId,
      adminUserId,
      adminEmail,
      managerUserId,
      managerEmail,
      employeeUserId,
      employeeEmail,
      roleIds,
    });
  }
}
