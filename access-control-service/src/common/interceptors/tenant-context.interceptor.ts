import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { TenantContextService } from '../tenant-context.service';

/**
 * Establishes the per-request "current tenant" (analogous to RLS's
 * `SET LOCAL app.current_tenant`). For JWT-authenticated requests the
 * tenant comes ONLY from the verified token claim. For service-to-service
 * calls (guarded by ServiceApiKeyGuard, no JWT) the caller must pass an
 * explicit tenant_id in the body, which becomes the context.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  constructor(private readonly tenantContext: TenantContextService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const jwtTenantId = req.user?.tenantId ?? null;
    const bodyTenantId = req.body?.tenant_id ?? req.body?.tenantId ?? null;
    const tenantId = jwtTenantId ?? bodyTenantId ?? null;

    return new Observable((subscriber) => {
      this.tenantContext.run({ tenantId }, () => {
        next.handle().subscribe({
          next: (v) => subscriber.next(v),
          error: (e) => subscriber.error(e),
          complete: () => subscriber.complete(),
        });
      });
    });
  }
}
