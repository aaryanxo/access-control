import { Controller, Get } from '@nestjs/common';
import { SEED_PASSWORD, SeedService } from './seed.service';

@Controller('v1/seed-info')
export class SeedController {
  constructor(private readonly seedService: SeedService) {}

  @Get()
  info() {
    return { password: SEED_PASSWORD, tenants: this.seedService.tenants };
  }
}
