import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { DbService } from '../common/db.service';

@Injectable()
export class AuthService {
  constructor(private readonly db: DbService, private readonly jwt: JwtService) {}

  async login(email: string, password: string): Promise<{ access_token: string }> {
    const user = this.db.findUserByEmailGlobal(email);
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const roles = this.db.findRoleNamesForUser(user.id);
    const payload = { sub: user.id, tenant_id: user.tenantId, roles };
    return { access_token: this.jwt.sign(payload) };
  }
}
