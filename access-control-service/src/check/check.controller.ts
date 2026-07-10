import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ServiceApiKeyGuard } from '../common/guards/service-api-key.guard';
import { CheckDto } from './dto/check.dto';
import { CheckService } from './check.service';

@Controller('v1/check')
@UseGuards(ServiceApiKeyGuard)
export class CheckController {
  constructor(private readonly checkService: CheckService) {}

  @Post()
  check(@Body() dto: CheckDto) {
    return this.checkService.check(dto);
  }
}
