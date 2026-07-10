import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AssignHeadDto } from './dto/assign-head.dto';
import { AssignMemberDto } from './dto/assign-member.dto';
import { CreateOrgDto } from './dto/create-org.dto';
import { OrgsService } from './orgs.service';

@Controller('v1/orgs')
@UseGuards(JwtAuthGuard)
export class OrgsController {
  constructor(private readonly orgsService: OrgsService) {}

  @Post()
  create(@Body() dto: CreateOrgDto) {
    return this.orgsService.createOrg(dto.name, dto.parentOrgId);
  }

  @Post(':orgId/heads')
  assignHead(@Param('orgId') orgId: string, @Body() dto: AssignHeadDto) {
    this.orgsService.assignHead(orgId, dto.userId);
    return { orgId, userId: dto.userId, role: 'head' };
  }

  @Post(':orgId/members')
  assignMember(@Param('orgId') orgId: string, @Body() dto: AssignMemberDto) {
    this.orgsService.assignMember(orgId, dto.userId);
    return { orgId, userId: dto.userId, role: 'member' };
  }
}
