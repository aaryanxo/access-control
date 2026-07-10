import { IsString } from 'class-validator';

export class AssignHeadDto {
  @IsString()
  userId: string;
}
