import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { ListTutorsQueryDto } from './dto/list-tutors-query.dto.js';
import { ReplaceTutorAvailabilityDto } from './dto/replace-tutor-availability.dto.js';
import { ReplaceTutorSubjectsDto } from './dto/replace-tutor-subjects.dto.js';
import { UpdateTutorProfileDto } from './dto/update-tutor-profile.dto.js';
import {
  TutorAvailabilityDto,
  TutorListResponseDto,
  TutorProfileDetailDto,
  TutorSubjectDto,
} from './dto/tutor-response.dto.js';
import { TutorsService } from './tutors.service.js';

@ApiTags('tutors')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'Role is not allowed' })
@Controller('tutors')
export class TutorsController {
  constructor(private readonly tutorsService: TutorsService) {}

  @ApiOperation({ summary: 'Get own tutor profile' })
  @ApiResponse({ status: 200, type: TutorProfileDetailDto })
  @Roles('TUTOR')
  @Get('me')
  getMe(@CurrentUser() user: AuthUser): Promise<TutorProfileDetailDto> {
    return this.tutorsService.getMe(user);
  }

  @ApiOperation({ summary: 'Update own tutor profile' })
  @ApiResponse({ status: 200, type: TutorProfileDetailDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid coordinates or payload' })
  @Roles('TUTOR')
  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateTutorProfileDto,
  ): Promise<TutorProfileDetailDto> {
    return this.tutorsService.updateMe(user, dto);
  }

  @ApiOperation({ summary: 'Replace own teaching subjects' })
  @ApiResponse({ status: 200, type: [TutorSubjectDto] })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Duplicate or invalid subject pairs' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Subject or education level not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Subject-level pair is not available' })
  @Roles('TUTOR')
  @Put('me/subjects')
  replaceMySubjects(
    @CurrentUser() user: AuthUser,
    @Body() dto: ReplaceTutorSubjectsDto,
  ): Promise<TutorSubjectDto[]> {
    return this.tutorsService.replaceMySubjects(user, dto);
  }

  @ApiOperation({ summary: 'Replace own availability' })
  @ApiResponse({ status: 200, type: [TutorAvailabilityDto] })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid or overlapping time slots' })
  @Roles('TUTOR')
  @Put('me/availability')
  replaceMyAvailability(
    @CurrentUser() user: AuthUser,
    @Body() dto: ReplaceTutorAvailabilityDto,
  ): Promise<TutorAvailabilityDto[]> {
    return this.tutorsService.replaceMyAvailability(user, dto);
  }

  @ApiOperation({ summary: 'List tutors' })
  @ApiResponse({ status: 200, type: TutorListResponseDto })
  @Roles('ADMIN')
  @Get()
  findAll(@Query() query: ListTutorsQueryDto) {
    return this.tutorsService.findAll(query);
  }

  @ApiOperation({ summary: 'Get tutor profile detail' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiResponse({ status: 200, type: TutorProfileDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Tutor not found' })
  @Roles('ADMIN')
  @Get(':userId')
  findOne(@Param('userId', ParseUUIDPipe) userId: string): Promise<TutorProfileDetailDto> {
    return this.tutorsService.findOne(userId);
  }

  @ApiOperation({ summary: 'Update tutor profile' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiResponse({ status: 200, type: TutorProfileDetailDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid coordinates or payload' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Tutor not found' })
  @Roles('ADMIN')
  @Patch(':userId')
  updateProfile(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: UpdateTutorProfileDto,
  ): Promise<TutorProfileDetailDto> {
    return this.tutorsService.updateProfileForAdmin(userId, dto);
  }

  @ApiOperation({ summary: 'Replace tutor teaching subjects' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiResponse({ status: 200, type: [TutorSubjectDto] })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Duplicate or invalid subject pairs' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Tutor, subject, or education level not found' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'Subject-level pair is not available' })
  @Roles('ADMIN')
  @Put(':userId/subjects')
  replaceSubjects(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: ReplaceTutorSubjectsDto,
  ): Promise<TutorSubjectDto[]> {
    return this.tutorsService.replaceSubjectsForAdmin(userId, dto);
  }

  @ApiOperation({ summary: 'Replace tutor availability' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  @ApiResponse({ status: 200, type: [TutorAvailabilityDto] })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Invalid or overlapping time slots' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'Tutor not found' })
  @Roles('ADMIN')
  @Put(':userId/availability')
  replaceAvailability(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: ReplaceTutorAvailabilityDto,
  ): Promise<TutorAvailabilityDto[]> {
    return this.tutorsService.replaceAvailabilityForAdmin(userId, dto);
  }
}
