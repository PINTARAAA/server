import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../common/decorators/current-user.decorator.js';
import { Roles } from '../../../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../../../common/dto/error-response.dto.js';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface.js';
import { ListNotificationsQueryDto } from '../dto/list-notifications-query.dto.js';
import {
  MarkAllReadResponseDto,
  NotificationDto,
  NotificationListResponseDto,
  UnreadCountResponseDto,
} from '../dto/notification-response.dto.js';
import { NotificationsService } from '../services/notifications.service.js';

@ApiTags('notifications')
@ApiBearerAuth('access-token')
@ApiResponse({
  status: 401,
  type: ErrorResponseDto,
  description: 'Access token is invalid or session has ended',
})
@ApiResponse({
  status: 403,
  type: ErrorResponseDto,
  description: 'Role is not allowed',
})
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @ApiOperation({ summary: 'List in-app notifications for the current user' })
  @ApiResponse({ status: 200, type: NotificationListResponseDto })
  @Roles('ADMIN', 'PARENT', 'TUTOR')
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<NotificationListResponseDto> {
    return this.notificationsService.findAll(user.id, query);
  }

  @ApiOperation({ summary: 'Get unread notification count for the current user' })
  @ApiResponse({ status: 200, type: UnreadCountResponseDto })
  @Roles('ADMIN', 'PARENT', 'TUTOR')
  @Get('unread-count')
  async unreadCount(
    @CurrentUser() user: AuthUser,
  ): Promise<UnreadCountResponseDto> {
    return { unreadCount: await this.notificationsService.unreadCount(user.id) };
  }

  @ApiOperation({ summary: 'Mark all notifications as read' })
  @ApiResponse({ status: 200, type: MarkAllReadResponseDto })
  @Roles('ADMIN', 'PARENT', 'TUTOR')
  @Post('read-all')
  @HttpCode(200)
  async markAllRead(
    @CurrentUser() user: AuthUser,
  ): Promise<MarkAllReadResponseDto> {
    const updated = await this.notificationsService.markAllRead(user.id);
    return {
      message: 'Semua notifikasi ditandai sudah dibaca',
      updated,
    };
  }

  @ApiOperation({ summary: 'Mark a notification as read' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: NotificationDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @Roles('ADMIN', 'PARENT', 'TUTOR')
  @Patch(':id/read')
  markRead(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationDto> {
    return this.notificationsService.markRead(user.id, id);
  }
}
