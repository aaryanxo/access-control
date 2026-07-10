import { Injectable, NotFoundException } from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import { DbService } from '../common/db.service';
import { TenantContextService } from '../common/tenant-context.service';
import { Role } from '../common/types';

@Injectable()
export class RolesService {
  constructor(private readonly db: DbService, private readonly tenantContext: TenantContextService) {}

  createRole(name: string): Role {
    const tenantId = this.requireTenantId();
    const role: Role = { id: uuid(), tenantId, name };
    this.db.addRole(role);
    return role;
  }

  addPermission(roleId: string, action: string): void {
    const tenantId = this.requireTenantId();
    const role = this.db.findRoleById(roleId);
    if (!role) {
      throw new NotFoundException(`Role ${roleId} not found`);
    }
    this.db.addRolePermission({ roleId, action, tenantId });
  }

  assignRoleToUser(userId: string, roleId: string): void {
    const tenantId = this.requireTenantId();
    const role = this.db.findRoleById(roleId);
    if (!role) {
      throw new NotFoundException(`Role ${roleId} not found`);
    }
    this.db.addUserRole({ userId, roleId, tenantId });
  }

  private requireTenantId(): string {
    const tenantId = this.tenantContext.getTenantId();
    if (!tenantId) {
      throw new NotFoundException('Tenant context required (must be authenticated)');
    }
    return tenantId;
  }
}
