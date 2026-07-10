import { Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../common/db.service';
import { User } from '../common/types';

@Injectable()
export class UsersService {
  constructor(private readonly db: DbService) {}

  getById(id: string): User {
    const user = this.db.findUserById(id);
    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }
    return user;
  }

  getRoleNames(userId: string): string[] {
    return this.db.findRoleNamesForUser(userId);
  }
}
