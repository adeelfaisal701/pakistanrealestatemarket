import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { REQUIREMENT_MESSAGE_LIMIT } from '../schemas/requirement-message.schema';

export class SendRequirementMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(REQUIREMENT_MESSAGE_LIMIT)
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  text: string;

  @IsString()
  @Matches(/^[a-zA-Z0-9-]{16,80}$/)
  requestId: string;
}
