import { Body, Controller, Logger, Post } from '@nestjs/common';

@Controller('notify')
export class NotifyController {
  private readonly logger = new Logger(NotifyController.name);

  @Post()
  notify(@Body() payload: Record<string, unknown>) {
    // Proves the service-to-service call pattern: a caller (e.g. expense-service)
    // would POST here after a decision to fan out a notification.
    this.logger.log(`Received notification payload: ${JSON.stringify(payload)}`);
    return { received: true };
  }
}
