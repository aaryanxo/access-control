import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, ValidateNested } from 'class-validator';

export class ResourceDto {
  @IsIn(['expense'])
  type: string;

  @IsString()
  id: string;

  @IsString()
  tenant_id: string;

  @IsString()
  org_id: string;

  @IsOptional()
  @IsNumber()
  amount?: number;
}

export class CheckDto {
  @IsString()
  subject_id: string;

  @IsString()
  tenant_id: string;

  @IsString()
  action: string;

  @ValidateNested()
  @Type(() => ResourceDto)
  resource: ResourceDto;
}
