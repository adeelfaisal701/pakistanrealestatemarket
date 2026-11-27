import { Controller, Get, Header, Param, Query, UseGuards } from '@nestjs/common';
import { IsMongoId, IsOptional } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { RequirementsService } from './requirements.service';

export class MarketplaceRequirementsQueryDto {
  @IsOptional()
  @IsMongoId()
  cursor?: string;
}

@Controller('requirements/marketplace')
@UseGuards(JwtAuthGuard)
export class MarketplaceRequirementsController {
  constructor(private readonly requirements: RequirementsService) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: MarketplaceRequirementsQueryDto) {
    return this.requirements.listMarketplaceRequirements(query.cursor);
  }

  @Public()
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(@Param('id', ParseObjectIdPipe) id: string) {
    return this.requirements.getMarketplaceRequirement(id);
  }

  @Get(':id/contact')
  @Header('Cache-Control', 'private, no-store')
  contact(@Param('id', ParseObjectIdPipe) id: string) {
    return this.requirements.getMarketplaceRequirementContact(id);
  }
}
