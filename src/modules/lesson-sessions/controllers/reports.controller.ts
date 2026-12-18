import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { LessonReportsService } from '../services/lesson-reports.service.js';
import {
  MyBillingReportQueryDto,
  StudentBillingReportQueryDto,
  TutorHonorReportQueryDto,
} from '../dto/report-query.dto.js';
import {
  MyBillingReportResponseDto,
  StudentBillingReportResponseDto,
  TutorHonorReportResponseDto,
} from '../dto/report-response.dto.js';

@ApiTags('reports')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('reports')
export class ReportsController {
  constructor(private readonly lessonReportsService: LessonReportsService) {}

  @ApiOperation({ summary: 'Get student billing report' })
  @ApiResponse({ status: 200, type: StudentBillingReportResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid date range' })
  @Roles('ADMIN')
  @Get('student-billing')
  getStudentBilling(
    @Query() query: StudentBillingReportQueryDto,
  ): Promise<StudentBillingReportResponseDto> {
    return this.lessonReportsService.getStudentBilling(query);
  }

  @ApiOperation({ summary: 'Get tutor honor report' })
  @ApiResponse({ status: 200, type: TutorHonorReportResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid date range' })
  @Roles('ADMIN', 'TUTOR')
  @Get('tutor-honor')
  getTutorHonor(
    @CurrentUser() user: AuthUser,
    @Query() query: TutorHonorReportQueryDto,
  ): Promise<TutorHonorReportResponseDto> {
    return this.lessonReportsService.getTutorHonor(user, query);
  }

  @ApiOperation({ summary: 'Get own children billing report' })
  @ApiResponse({ status: 200, type: MyBillingReportResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid date range' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Student not found' })
  @Roles('PARENT')
  @Get('my-billing')
  getMyBilling(
    @CurrentUser() user: AuthUser,
    @Query() query: MyBillingReportQueryDto,
  ): Promise<MyBillingReportResponseDto> {
    return this.lessonReportsService.getMyBilling(user, query);
  }
}
