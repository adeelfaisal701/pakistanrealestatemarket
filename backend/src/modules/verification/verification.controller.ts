import {
  Body, Controller, Get, Header, Param, ParseEnumPipe, ParseIntPipe, Patch, Post, Query, Res,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { AdminMutationRateLimitGuard } from '../admin/admin-mutation-rate-limit.guard';
import { MAINTENANCE_IMAGE_UPLOAD_OPTIONS, type UploadedMaintenanceImage } from '../maintenance/maintenance-image-storage.service';
import { UserRole } from '../users/schemas/user.schema';
import { DesignateAgencyVerifierDto, ReviewVerificationDto, SubmitVerificationDto, VerificationQueryDto } from './verification.dto';
import type { VerificationKind } from './verification.schema';
import { VerificationService } from './verification.service';

const kindPipe = new ParseEnumPipe({ agent: 'agent', agency: 'agency' });
const privateCache = 'private, no-store';

@Controller('verification')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.AGENT)
export class VerificationController {
  constructor(private readonly service: VerificationService) {}

  @Get(':kind')
  @Header('Cache-Control', privateCache)
  own(@Param('kind', kindPipe) kind: VerificationKind, @CurrentUser('id') applicantId: string) {
    return this.service.getOwn(kind, applicantId);
  }

  @Post(':kind')
  @Header('Cache-Control', privateCache)
  @UseInterceptors(FileInterceptor('document', {
    storage: memoryStorage(),
    limits: { files: 1, fileSize: 4 * 1024 * 1024, fields: 1, fieldSize: 4096, parts: 2 },
    fileFilter: MAINTENANCE_IMAGE_UPLOAD_OPTIONS.fileFilter,
  }))
  submit(
    @Param('kind', kindPipe) kind: VerificationKind,
    @CurrentUser('id') applicantId: string,
    @Body() body: SubmitVerificationDto,
    @UploadedFile() document: UploadedMaintenanceImage,
  ) {
    return this.service.submit(kind, applicantId, body.information, document);
  }

  @Get(':kind/documents/:revision')
  @Header('Cache-Control', privateCache)
  @Header('X-Content-Type-Options', 'nosniff')
  async document(
    @Param('kind', kindPipe) kind: VerificationKind,
    @CurrentUser('id') applicantId: string,
    @Param('revision', ParseIntPipe) revision: number,
    @Res() response: Response,
  ) {
    const file = await this.service.readOwnDocument(kind, applicantId, revision);
    response.set({ 'Content-Type': file.contentType, 'Content-Disposition': 'attachment', 'Cache-Control': privateCache, 'X-Content-Type-Options': 'nosniff' }).send(file.buffer);
  }
}

@Controller('admin/verification')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminVerificationController {
  constructor(private readonly service: VerificationService) {}

  @Get()
  @Header('Cache-Control', privateCache)
  list(@Query() query: VerificationQueryDto) {
    return this.service.list(query);
  }

  @Post('agency-applicant')
  @UseGuards(AdminMutationRateLimitGuard)
  designate(@Body() body: DesignateAgencyVerifierDto) {
    return this.service.designateAgencyApplicant(body);
  }

  @Patch(':id/review')
  @UseGuards(AdminMutationRateLimitGuard)
  @Header('Cache-Control', privateCache)
  review(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUser('id') reviewerId: string,
    @Body() body: ReviewVerificationDto,
  ) {
    return this.service.review(id, reviewerId, body);
  }

  @Get(':id/documents/:revision')
  @Header('Cache-Control', privateCache)
  @Header('X-Content-Type-Options', 'nosniff')
  async document(
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('revision', ParseIntPipe) revision: number,
    @Res() response: Response,
  ) {
    const file = await this.service.readAdminDocument(id, revision);
    response.set({ 'Content-Type': file.contentType, 'Content-Disposition': 'attachment', 'Cache-Control': privateCache, 'X-Content-Type-Options': 'nosniff' }).send(file.buffer);
  }
}
