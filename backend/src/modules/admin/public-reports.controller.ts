import { Body, Controller, Ip, Post, UseGuards } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { AdminService } from './admin.service';
import { CreateUserReportDto } from './dto/user-report.dto';
import { AuthRateLimit } from '../auth/auth-rate-limit.decorator';
import { AuthRateLimitGuard } from '../auth/auth-rate-limit.guard';

@Controller('reports')
export class PublicReportsController {
  constructor(private readonly adminService: AdminService) {}

  @Public()
  @AuthRateLimit('report')
  @UseGuards(AuthRateLimitGuard)
  @Post()
  createReport(@Body() body: CreateUserReportDto, @Ip() ip: string) {
    return this.adminService.createUserReport(body, ip);
  }
}
