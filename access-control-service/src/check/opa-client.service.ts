import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { evaluateFallback, POLICY_VERSION } from './policy/fallback-evaluator';
import { PolicyInput } from './policy/policy-input';

export interface PolicyDecision {
  allowed: boolean;
  policyVersion: string;
  source: 'opa' | 'fallback';
}

@Injectable()
export class OpaClientService {
  private readonly logger = new Logger(OpaClientService.name);
  private readonly opaUrl = process.env.OPA_URL ?? 'http://localhost:8181/v1/data/authz/authz/allow';

  async evaluate(input: PolicyInput): Promise<PolicyDecision> {
    try {
      const response = await axios.post(this.opaUrl, { input }, { timeout: 1000 });
      const allowed = Boolean(response.data?.result);
      this.logger.debug(`Decision evaluated via OPA at ${this.opaUrl}`);
      return { allowed, policyVersion: POLICY_VERSION, source: 'opa' };
    } catch (err) {
      this.logger.debug(
        `OPA unreachable (${(err as Error).message}); falling back to in-process TS evaluator`,
      );
      const allowed = evaluateFallback(input);
      return { allowed, policyVersion: POLICY_VERSION, source: 'fallback' };
    }
  }
}
