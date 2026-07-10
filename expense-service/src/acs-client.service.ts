import { Injectable } from '@nestjs/common';
import axios from 'axios';

export interface CheckRequest {
  subject_id: string;
  tenant_id: string;
  action: string;
  resource: { type: string; id: string; tenant_id: string; org_id: string; amount?: number };
}

export interface CheckResponse {
  allowed: boolean;
  policy_version: string;
  checked_at: string;
}

@Injectable()
export class AcsClientService {
  private readonly acsUrl = process.env.ACS_URL ?? 'http://localhost:3000';
  private readonly apiKey = process.env.SERVICE_API_KEY ?? 'expense-dev-key';

  async check(body: CheckRequest): Promise<CheckResponse> {
    const response = await axios.post(`${this.acsUrl}/v1/check`, body, {
      headers: { 'x-service-api-key': this.apiKey },
    });
    return response.data;
  }
}
