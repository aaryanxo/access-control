import { IsString } from 'class-validator';

export class AssignMemberDto {
  @IsString()
  userId: string;
}
