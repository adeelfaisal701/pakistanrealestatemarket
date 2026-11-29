import { Body, Controller, Post, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { UserRole } from '../users/schemas/user.schema';
import { CreateListingAiDraftDto } from './dto/create-listing-ai-draft.dto';
import { ListingAiService } from './listing-ai.service';

@Controller('listing-ai')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.AGENT, UserRole.ADMIN)
export class ListingAiController {
  constructor(private readonly service: ListingAiService) {}

  @Post('drafts')
  @UseInterceptors(FilesInterceptor('images', 10, { storage: memoryStorage(), limits: { files: 10, fileSize: 10 * 1024 * 1024 } }))
  create(@Body() body: CreateListingAiDraftDto, @UploadedFiles() files: Express.Multer.File[], @CurrentUser('id') agentId: string) {
    return this.service.createDraft(agentId, body.facts, files ?? []);
  }
}
