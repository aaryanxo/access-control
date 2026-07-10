import { Body, Controller, ForbiddenException, NotFoundException, Param, Post } from '@nestjs/common';
import { IsString } from 'class-validator';
import { AcsClientService } from './acs-client.service';
import { EXPENSES } from './expenses.data';

class ApproveDto {
  @IsString()
  subject_id: string;
}

@Controller('expenses')
export class ExpensesController {
  constructor(private readonly acsClient: AcsClientService) {}

  @Post(':id/approve')
  async approve(@Param('id') id: string, @Body() dto: ApproveDto) {
    const expense = EXPENSES.find((e) => e.id === id);
    if (!expense) {
      throw new NotFoundException(`Expense ${id} not found`);
    }

    const decision = await this.acsClient.check({
      subject_id: dto.subject_id,
      tenant_id: expense.tenantId,
      action: 'approve_expense',
      resource: {
        type: 'expense',
        id: expense.id,
        tenant_id: expense.tenantId,
        org_id: expense.orgId,
        amount: expense.amount,
      },
    });

    if (!decision.allowed) {
      throw new ForbiddenException({ allowed: false, expense_id: id });
    }
    return { allowed: true, expense_id: id, policy_version: decision.policy_version };
  }
}
