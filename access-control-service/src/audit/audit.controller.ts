import { Controller, ForbiddenException, Get, Query, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { Req } from '@nestjs/common';
import { AuditService } from './audit.service';

@Controller('v1/audit-log')
@UseGuards(JwtAuthGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  find(@Query('tenant_id') tenantId: string, @Req() req: Request & { user: any }) {
    if (!req.user.roles.includes('admin')) {
      throw new ForbiddenException('Only admins may read the audit log');
    }
    if (tenantId && tenantId !== req.user.tenantId) {
      throw new ForbiddenException('Cannot read another tenant audit log');
    }
    return this.auditService.findByTenant();
  }
}
