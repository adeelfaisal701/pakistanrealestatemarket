import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** Facts are JSON so multipart image uploads can use the same request. */
export class CreateListingAiDraftDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(12_000)
  facts: string;

  @IsOptional()
  @IsIn(['web', 'mobile'])
  client?: 'web' | 'mobile';
}
