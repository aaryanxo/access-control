import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AddPermissionDto } from './dto/add-permission.dto';
import { AssignRoleDto } from './dto/assign-role.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { RolesService } from './roles.service';

@Controller('v1')
@UseGuards(JwtAuthGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Post('roles')
  create(@Body() dto: CreateRoleDto) {
    return this.rolesService.createRole(dto.name);
  }

  @Post('roles/:roleId/permissions')
  addPermission(@Param('roleId') roleId: string, @Body() dto: AddPermissionDto) {
    this.rolesService.addPermission(roleId, dto.action);
    return { roleId, action: dto.action };
  }

  @Post('users/:userId/roles')
  assignRole(@Param('userId') userId: string, @Body() dto: AssignRoleDto) {
    this.rolesService.assignRoleToUser(userId, dto.roleId);
    return { userId, roleId: dto.roleId };
  }
}
