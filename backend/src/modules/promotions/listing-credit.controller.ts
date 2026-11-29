import { Body, Controller, Get, Header, Param, ParseEnumPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { AdminMutationRateLimitGuard } from '../admin/admin-mutation-rate-limit.guard';
import { UserRole } from '../users/schemas/user.schema';
import { ActivateListingPackageDto, CreditAccountsDto, CreditManagerDto, CreditMutationDto, CreditPageDto, ListingPackageDto, RevokeListingPromotionDto } from './dto/listing-credit.dto';
import { listingPackageKeys, type CreditAccountKind, type ListingPackage } from './listing-credit.constants';
import { ListingCreditService } from './listing-credit.service';

const kindPipe = new ParseEnumPipe({ agent: 'agent', agency: 'agency' });
const packagePipe = new ParseEnumPipe(Object.fromEntries(listingPackageKeys.map((key) => [key, key])));
const privateCache = 'private, no-store';

@Controller('promotion-credits')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.AGENT)
export class ListingCreditController {
  constructor(private readonly credits: ListingCreditService) {}

  @Get('packages')
  @Header('Cache-Control', privateCache)
  packages() {
    return this.credits.packages();
  }

  @Get(':kind')
  @Header('Cache-Control', privateCache)
  history(@Param('kind', kindPipe) kind: CreditAccountKind, @CurrentUser('id') id: string, @Query() query: CreditPageDto) {
    return this.credits.ownHistory(kind, id, query.page);
  }

  @Get(':kind/advertisements')
  @Header('Cache-Control', privateCache)
  advertisements(@Param('kind', kindPipe) kind: CreditAccountKind, @CurrentUser('id') id: string, @Query() query: CreditPageDto) {
    return this.credits.advertisements(kind, id, query.page);
  }

  @Get(':kind/advertisements/:id/promotion')
  @Header('Cache-Control', privateCache)
  promotion(@Param('kind', kindPipe) kind: CreditAccountKind, @Param('id', ParseObjectIdPipe) id: string, @CurrentUser('id') actor: string) {
    return this.credits.ownPromotion(kind, actor, id);
  }

  @Post(':kind/change')
  @Header('Cache-Control', privateCache)
  change(@Param('kind', kindPipe) kind: CreditAccountKind, @CurrentUser('id') actor: string, @Body() body: ActivateListingPackageDto) {
    return this.credits.changePromotion(kind, actor, body);
  }

  @Post(':kind/activate')
  @Header('Cache-Control', privateCache)
  activate(@Param('kind', kindPipe) kind: CreditAccountKind, @CurrentUser('id') id: string, @Body() body: ActivateListingPackageDto) {
    return this.credits.activate(kind, id, body);
  }
}

@Controller('admin/promotion-credits')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminListingCreditController {
  constructor(private readonly credits: ListingCreditService) {}

  @Get('packages')
  @Header('Cache-Control', privateCache)
  packages() {
    return this.credits.packages();
  }

  @Patch('packages/:package')
  @UseGuards(AdminMutationRateLimitGuard)
  setPackage(@Param('package', packagePipe) key: ListingPackage, @CurrentUser('id') admin: string, @Body() body: ListingPackageDto) {
    return this.credits.setPackage(key, body, admin);
  }

  @Get('advertisements/:id/promotion')
  @Header('Cache-Control', privateCache)
  promotion(@Param('id', ParseObjectIdPipe) id: string) {
    return this.credits.adminPromotion(id);
  }

  @Post('advertisements/:id/revoke')
  @UseGuards(AdminMutationRateLimitGuard)
  @Header('Cache-Control', privateCache)
  revoke(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser('id') admin: string, @Body() body: RevokeListingPromotionDto) {
    return this.credits.revokePromotion(id, admin, body);
  }

  @Get('accounts/:kind')
  @Header('Cache-Control', privateCache)
  accounts(@Param('kind', kindPipe) kind: CreditAccountKind, @Query() query: CreditAccountsDto) {
    return this.credits.search(kind, query);
  }

  @Patch('accounts/agency/:id/manager')
  @UseGuards(AdminMutationRateLimitGuard)
  manager(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser('id') admin: string, @Body() body: CreditManagerDto) {
    return this.credits.designateManager(id, body.agentId, admin);
  }

  @Get('accounts/:kind/:id')
  @Header('Cache-Control', privateCache)
  history(@Param('kind', kindPipe) kind: CreditAccountKind, @Param('id', ParseObjectIdPipe) id: string, @Query() query: CreditPageDto) {
    return this.credits.adminHistory(kind, id, query.page);
  }

  @Post('accounts/:kind/:id')
  @UseGuards(AdminMutationRateLimitGuard)
  adjust(
    @Param('kind', kindPipe) kind: CreditAccountKind,
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentUser('id') admin: string,
    @Body() body: CreditMutationDto,
  ) {
    return this.credits.adjust(kind, id, admin, body);
  }
}
