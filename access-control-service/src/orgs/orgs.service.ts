import { Injectable, NotFoundException } from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import { DbService } from '../common/db.service';
import { TenantContextService } from '../common/tenant-context.service';
import { Org } from '../common/types';

@Injectable()
export class OrgsService {
  constructor(private readonly db: DbService, private readonly tenantContext: TenantContextService) {}

  createOrg(name: string, parentOrgId?: string): Org {
    const tenantId = this.requireTenantId();
    const org: Org = {
      id: uuid(),
      tenantId,
      name,
      parentOrgId: parentOrgId ?? null,
      createdAt: new Date(),
    };
    this.db.addOrg(org);
    return org;
  }

  assignHead(orgId: string, userId: string): void {
    const tenantId = this.requireTenantId();
    const org = this.db.findOrgById(orgId);
    if (!org) {
      throw new NotFoundException(`Org ${orgId} not found`);
    }
    this.db.addOrgHead({ orgId, userId, tenantId });
  }

  assignMember(orgId: string, userId: string): void {
    const tenantId = this.requireTenantId();
    const org = this.db.findOrgById(orgId);
    if (!org) {
      throw new NotFoundException(`Org ${orgId} not found`);
    }
    this.db.addOrgMember({ orgId, userId, tenantId });
  }

  /**
   * In-memory equivalent of the recursive-CTE that walks org_heads ->
   * descendant orgs (via parent_org_id) for a given user.
   */
  getAuthorityOverOrgIds(userId: string): string[] {
    const orgs = this.db.findOrgsByTenant();
    const directlyHeaded = this.db.findOrgHeadsByUser(userId).map((h) => h.orgId);

    const result = new Set<string>(directlyHeaded);
    const queue = [...directlyHeaded];
    while (queue.length > 0) {
      const currentOrgId = queue.shift()!;
      const children = orgs.filter((o) => o.parentOrgId === currentOrgId);
      for (const child of children) {
        if (!result.has(child.id)) {
          result.add(child.id);
          queue.push(child.id);
        }
      }
    }
    return Array.from(result);
  }

  getMemberOfOrgIds(userId: string): string[] {
    return this.db.findOrgMembersByUser(userId).map((m) => m.orgId);
  }

  private requireTenantId(): string {
    const tenantId = this.tenantContext.getTenantId();
    if (!tenantId) {
      throw new NotFoundException('Tenant context required (must be authenticated)');
    }
    return tenantId;
  }
}
