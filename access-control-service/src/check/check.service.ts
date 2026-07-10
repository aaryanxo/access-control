import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { OrgsService } from '../orgs/orgs.service';
import { UsersService } from '../users/users.service';
import { CheckDto } from './dto/check.dto';
import { OpaClientService } from './opa-client.service';

export interface CheckResult {
  allowed: boolean;
  policy_version: string;
  checked_at: string;
}

@Injectable()
export class CheckService {
  constructor(
    private readonly usersService: UsersService,
    private readonly orgsService: OrgsService,
    private readonly opaClient: OpaClientService,
    private readonly auditService: AuditService,
  ) {}

  async check(dto: CheckDto): Promise<CheckResult> {
    const roles = this.usersService.getRoleNames(dto.subject_id);
    const authorityOverOrgIds = this.orgsService.getAuthorityOverOrgIds(dto.subject_id);
    const memberOfOrgIds = this.orgsService.getMemberOfOrgIds(dto.subject_id);

    const input = {
      subject: {
        id: dto.subject_id,
        tenant_id: dto.tenant_id,
        roles,
        authority_over_org_ids: authorityOverOrgIds,
        member_of_org_ids: memberOfOrgIds,
      },
      action: dto.action,
      resource: dto.resource,
    };

    const decision = await this.opaClient.evaluate(input);
    const checkedAt = new Date();

    this.auditService.record({
      tenantId: dto.tenant_id,
      subjectId: dto.subject_id,
      action: dto.action,
      resourceType: dto.resource.type,
      resourceId: dto.resource.id,
      decision: decision.allowed,
      policyVersion: decision.policyVersion,
    });

    return {
      allowed: decision.allowed,
      policy_version: decision.policyVersion,
      checked_at: checkedAt.toISOString(),
    };
  }
}
