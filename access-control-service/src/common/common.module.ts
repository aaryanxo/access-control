import { Global, Module } from '@nestjs/common';
import { DbService } from './db.service';
import { TenantContextService } from './tenant-context.service';

@Global()
@Module({
  providers: [DbService, TenantContextService],
  exports: [DbService, TenantContextService],
})
export class CommonModule {}
