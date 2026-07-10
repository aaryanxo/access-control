import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';

interface ServiceKeyEntry {
  serviceName: string;
  apiKey: string;
}

/**
 * Authenticates service-to-service calls via a static shared-secret API key
 * (X-Service-Api-Key header). These endpoints trust an explicit tenant_id /
 * subject_id in the request body since there is no user JWT to derive it from.
 */
@Injectable()
export class ServiceApiKeyGuard implements CanActivate {
  private readonly keys: ServiceKeyEntry[];

  constructor() {
    const raw = process.env.SERVICE_API_KEYS ?? '';
    this.keys = raw
      .split(',')
      .filter(Boolean)
      .map((entry) => {
        const [serviceName, apiKey] = entry.split(':');
        return { serviceName, apiKey };
      });
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const provided = req.headers['x-service-api-key'];
    const match = this.keys.find((k) => k.apiKey === provided);
    if (!match) {
      throw new UnauthorizedException('Invalid or missing service API key');
    }
    req.serviceCaller = match.serviceName;
    return true;
  }
}
