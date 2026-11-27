import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ParseObjectIdPipe } from '../../common/pipes/parse-object-id.pipe';
import { AdminMutationRateLimitGuard } from '../admin/admin-mutation-rate-limit.guard';
import { UserRole } from '../users/schemas/user.schema';
import {
  CreateTechnicianDto,
  TechnicianActivationDto,
  TechniciansQueryDto,
  UpdateTechnicianDto,
} from './dto/maintenance.dto';
import { TechnicianManagementService } from './technician-management.service';

@Controller(['care-ops/technicians', 'admin/maintenance/technicians'])
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminTechniciansController {
  constructor(private readonly technicianService: TechnicianManagementService) {}

  @Get()
  listTechnicians(@Query() query: TechniciansQueryDto) {
    return this.technicianService.list(query);
  }

  @Post()
  @UseGuards(AdminMutationRateLimitGuard)
  createTechnician(@Body() dto: CreateTechnicianDto, @CurrentUser('id') adminId: string) {
    return this.technicianService.create(adminId, dto);
  }

  @Get(':id')
  getTechnician(@Param('id', ParseObjectIdPipe) id: string) {
    return this.technicianService.get(id);
  }

  @Patch(':id')
  @UseGuards(AdminMutationRateLimitGuard)
  updateTechnician(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateTechnicianDto,
    @CurrentUser('id') adminId: string,
  ) {
    return this.technicianService.update(adminId, id, dto);
  }

  @Patch(':id/status')
  @UseGuards(AdminMutationRateLimitGuard)
  setTechnicianStatus(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: TechnicianActivationDto,
    @CurrentUser('id') adminId: string,
  ) {
    return this.technicianService.setActive(adminId, id, dto);
  }
}
