import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { OrgsModule } from '../orgs/orgs.module';
import { UsersModule } from '../users/users.module';
import { CheckController } from './check.controller';
import { CheckService } from './check.service';
import { OpaClientService } from './opa-client.service';

@Module({
  imports: [UsersModule, OrgsModule, AuditModule],
  controllers: [CheckController],
  providers: [CheckService, OpaClientService],
})
export class CheckModule {}
