import { Body, Controller, Get, Header, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { SendRequirementMessageDto } from './dto/send-requirement-message.dto';
import { MarketplaceRequirementsQueryDto } from './marketplace-requirements.controller';
import { RequirementChatService } from './requirement-chat.service';

@Controller('requirements/conversations')
@UseGuards(JwtAuthGuard)
export class RequirementChatController {
  constructor(private readonly chat: RequirementChatService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  inbox(@CurrentUser('id') userId: string, @Query() query: MarketplaceRequirementsQueryDto) {
    return this.chat.inbox(userId, query.cursor);
  }

  @Post(':requirementId')
  @Header('Cache-Control', 'private, no-store')
  open(
    @CurrentUser('id') userId: string,
    @Param('requirementId', ParseObjectIdPipe) requirementId: string,
  ) {
    return this.chat.open(requirementId, userId);
  }

  @Get(':id/messages')
  @Header('Cache-Control', 'private, no-store')
  read(
    @CurrentUser('id') userId: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() query: MarketplaceRequirementsQueryDto,
  ) {
    return this.chat.read(id, userId, query.cursor);
  }

  @Post(':id/messages')
  @Header('Cache-Control', 'private, no-store')
  send(
    @CurrentUser('id') userId: string,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: SendRequirementMessageDto,
  ) {
    return this.chat.send(id, userId, dto);
  }
}
