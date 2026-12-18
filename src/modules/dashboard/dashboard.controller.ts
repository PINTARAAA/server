import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { DashboardService } from './dashboard.service.js';
import { DashboardSummaryDto } from './dto/dashboard-summary.dto.js';

@ApiTags('dashboard')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @ApiOperation({ summary: 'Get role-aware dashboard summary' })
  @ApiResponse({ status: 200, type: DashboardSummaryDto })
  @Roles('ADMIN', 'TUTOR', 'PARENT')
  @Get('summary')
  getSummary(@CurrentUser() user: AuthUser): Promise<DashboardSummaryDto> {
    return this.dashboardService.getSummary(user);
  }
}
