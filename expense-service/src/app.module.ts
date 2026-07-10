import { Module } from '@nestjs/common';
import { AcsClientService } from './acs-client.service';
import { ExpensesController } from './expenses.controller';

@Module({
  controllers: [ExpensesController],
  providers: [AcsClientService],
})
export class AppModule {}
