import { IsIn, IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength, Min, IsInt, Max } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { verificationKinds, verificationStatuses, type VerificationKind, type VerificationStatus } from './verification.schema';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class SubmitVerificationDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  information: string;
}

export class ReviewVerificationDto {
  @IsIn(['verified', 'rejected'])
  decision: 'verified' | 'rejected';

  @IsInt()
  @Min(1)
  revision: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class DesignateAgencyVerifierDto {
  @IsMongoId()
  agentId: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  agencyName: string;
}

export class VerificationQueryDto {
  @IsOptional()
  @IsIn(verificationKinds)
  kind?: VerificationKind;

  @IsOptional()
  @IsIn(verificationStatuses)
  status?: VerificationStatus;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page = 1;
}
