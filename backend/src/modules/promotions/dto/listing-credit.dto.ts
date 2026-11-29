import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { listingPackageKeys, MAX_CREDIT_BALANCE, type ListingPackage } from '../listing-credit.constants';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CreditPageDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(10000)
  page = 1;
}

export class CreditAccountsDto extends CreditPageDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100)
  search?: string;
}

export class CreditMutationDto {
  @IsIn(['assignment', 'adjustment', 'revocation'])
  operation: 'assignment' | 'adjustment' | 'revocation';

  @IsInt() @Min(-MAX_CREDIT_BALANCE) @Max(MAX_CREDIT_BALANCE)
  amount: number;

  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(500)
  reason: string;

  @IsUUID('4') key: string;
}

export class CreditManagerDto {
  @IsMongoId() agentId: string;
}

export class ListingPackageDto {
  @IsInt() @Min(1) @Max(MAX_CREDIT_BALANCE)
  cost: number;

  @IsBoolean() active: boolean;
}

export class ActivateListingPackageDto {
  @IsMongoId() advertisementId: string;
  @IsIn(listingPackageKeys) package: ListingPackage;
  @IsInt() @Min(1) packageVersion: number;
  @IsUUID('4') key: string;
}

export class RevokeListingPromotionDto {
  @IsMongoId() activationId: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(500) reason: string;
  @IsIn([true]) acknowledgeNoCreditReturn: true;
  @IsUUID('4') key: string;
}
