import { Injectable, Logger } from '@nestjs/common';
import { v4 as uuid } from 'uuid';
import { DbService } from '../common/db.service';
import { AuditLogEntry } from '../common/types';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly db: DbService) {}

  /** Fire-and-forget write; failures are logged but never block the caller's response. */
  record(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): void {
    try {
      const record: AuditLogEntry = { ...entry, id: uuid(), createdAt: new Date() };
      this.db.appendAuditLog(record);
    } catch (err) {
      this.logger.error(`Failed to write audit log entry: ${(err as Error).message}`);
    }
  }

  findByTenant(): AuditLogEntry[] {
    return this.db.findAuditLogByTenant();
  }
}
