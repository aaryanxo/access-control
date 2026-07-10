import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface TenantContext {
  tenantId: string | null;
  /** admin-only bypass used for the audit-log cross-tenant admin query path */
  bypass?: boolean;
}

/**
 * Simulates `SET LOCAL app.current_tenant = ...` + Postgres RLS.
 * Every in-memory repo read/write must go through `run`/`get` here so that
 * a request can only ever see rows belonging to its own tenant.
 */
@Injectable()
export class TenantContextService {
  private readonly als = new AsyncLocalStorage<TenantContext>();

  run<T>(context: TenantContext, fn: () => T): T {
    return this.als.run(context, fn);
  }

  getContext(): TenantContext {
    const ctx = this.als.getStore();
    if (!ctx) {
      throw new Error('No tenant context set — request must pass through TenantContextInterceptor');
    }
    return ctx;
  }

  getTenantId(): string | null {
    return this.getContext().tenantId;
  }
}
