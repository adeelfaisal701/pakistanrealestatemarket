import { Body, Controller, Header, HttpCode, Post, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsMongoId, IsObject, IsOptional, Matches, Max, Min, ValidateNested } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PushInstallationsService } from './push-installations.service';

class InstallationProofDto {
  @IsMongoId()
  installationId: string;

  @Matches(/^[a-f0-9]{64}$/)
  secret: string;

  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  revision: number;
}

class RegisterPushInstallationDto {
  @Matches(/^(?:ExpoPushToken|ExponentPushToken)\[[\w-]{10,200}\]$/)
  token: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => InstallationProofDto)
  proof?: InstallationProofDto;
}

@Controller('notifications/installations')
@UseGuards(JwtAuthGuard)
export class PushInstallationsController {
  constructor(private readonly installations: PushInstallationsService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  register(@CurrentUser('id') userId: string, @CurrentUser('role') role: string, @Body() dto: RegisterPushInstallationDto) {
    return this.installations.register(userId, role, dto.token, dto.proof);
  }

  // The installation capability can only disable its own binding, even after JWT logout.
  @Public()
  @Post('revoke')
  @HttpCode(204)
  async revoke(@Body() proof: InstallationProofDto) {
    await this.installations.revoke(proof);
  }
}
