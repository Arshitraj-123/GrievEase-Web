import {
  Controller,
  Get,
  Patch,
  Post,
  Put,
  Param,
  Body,
  Query,
  UseGuards,
  Inject,
  ForbiddenException,
} from '@nestjs/common';
import { NotificationsService, FeedQueryFilters } from './notifications.service';
import { JwtGuard } from '../../common/guards/jwt.guard';
import { CurrentUser, UserPayload } from '../../common/decorators/current-user.decorator';
import { pool } from '../../database/db';

@Controller('notifications')
@UseGuards(JwtGuard)
export class NotificationsController {
  constructor(
    @Inject(NotificationsService) private notificationsService: NotificationsService
  ) {}

  @Get()
  async list(@CurrentUser() user: UserPayload) {
    const items = await this.notificationsService.getUserNotifications(user.userId);
    const unreadCount = await this.notificationsService.getUnreadCount(user.userId);
    return { items, unreadCount };
  }

  @Patch(':id/read')
  async markRead(@Param('id') id: string, @CurrentUser() user: UserPayload) {
    return this.notificationsService.markAsRead(id, user.userId);
  }

  @Post('read-all')
  async markAllRead(@CurrentUser() user: UserPayload) {
    return this.notificationsService.markAllAsRead(user.userId);
  }

  // ==========================================
  // ACTIVITY FEED & ACKNOWLEDGEMENTS
  // ==========================================

  @Get('feed')
  async listFeed(
    @CurrentUser() user: UserPayload,
    @Query('tab') tab?: 'needs_attention' | 'alerts' | 'all',
    @Query('module') module?: string,
    @Query('severity') severity?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string
  ) {
    if (!user.societyId && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Society context required');
    }
    const filters: FeedQueryFilters = {
      tab: tab || 'all',
      module,
      severity,
      dateFrom,
      dateTo,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    };
    return this.notificationsService.getActivityFeed(
      user.userId,
      user.societyId || '',
      filters,
      user.role === 'SUPER_ADMIN'
    );
  }

  @Patch('feed/:id/ack')
  async acknowledgeFeedItem(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload
  ) {
    return this.notificationsService.acknowledgeFeedItem(
      id,
      user.userId,
      user.societyId,
      user.role === 'SUPER_ADMIN'
    );
  }

  private async resolveSocietyId(user: UserPayload): Promise<string> {
    if (user.societyId) return user.societyId;
    if (user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Society context required');
    }
    const res = await pool.query('SELECT id FROM society ORDER BY created_at ASC LIMIT 1;');
    if (res.rows.length === 0) throw new ForbiddenException('Society context required');
    return res.rows[0].id;
  }

  // ==========================================
  // DAILY SUMMARY (ADMIN HOME)
  // ==========================================

  @Get('daily-summary')
  async getDailySummary(@CurrentUser() user: UserPayload) {
    const societyId = await this.resolveSocietyId(user);
    return this.notificationsService.getDailySummary(societyId, user.role === 'SUPER_ADMIN');
  }

  // ==========================================
  // ROUTING RULES (SUPER ADMIN)
  // ==========================================

  @Get('routing-rules')
  async getRoutingRules(@CurrentUser() user: UserPayload) {
    if (user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Super Admin access required');
    }
    const societyId = await this.resolveSocietyId(user);
    const rules = await this.notificationsService.getRoutingRules(societyId, true);
    return { rules };
  }

  @Post('routing-rules/verify-password')
  async verifyPassword(
    @CurrentUser() user: UserPayload,
    @Body() body: { password: string }
  ) {
    await this.notificationsService.verifyAdminPassword(user.userId, body.password);
    return { verified: true };
  }

  @Put('routing-rules/:id')
  async updateRoutingRule(
    @Param('id') id: string,
    @CurrentUser() user: UserPayload,
    @Body() body: { mode?: string; enabled?: boolean; password?: string }
  ) {
    const societyId = await this.resolveSocietyId(user);
    const updated = await this.notificationsService.updateRoutingRule(
      id,
      societyId,
      user,
      body.mode,
      body.enabled,
      body.password
    );
    return { rule: updated };
  }

  @Post('routing-rules/restore-defaults')
  async restoreDefaults(
    @CurrentUser() user: UserPayload,
    @Body() body: { password?: string }
  ) {
    const societyId = await this.resolveSocietyId(user);
    return this.notificationsService.restoreDefaultRouting(
      societyId,
      user,
      body.password
    );
  }

  @Get('routing-preview')
  async previewRouting(
    @CurrentUser() user: UserPayload,
    @Query('eventType') eventType: string
  ) {
    if (user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Super Admin access required');
    }
    const societyId = await this.resolveSocietyId(user);
    return this.notificationsService.previewRouting(societyId, eventType, true);
  }

  // ==========================================
  // USER NOTIFICATION PREFERENCES
  // ==========================================

  @Get('preferences')
  async getPreferences(@CurrentUser() user: UserPayload) {
    if (!user.societyId) throw new ForbiddenException('Society context required');
    const preferences = await this.notificationsService.getUserPreferences(
      user.userId,
      user.societyId
    );
    return { preferences };
  }

  @Put('preferences')
  async setPreference(
    @CurrentUser() user: UserPayload,
    @Body() body: { eventType: string; mute: boolean }
  ) {
    if (!user.societyId) throw new ForbiddenException('Society context required');
    const updated = await this.notificationsService.setUserPreference(
      user.userId,
      user.societyId,
      body.eventType,
      Boolean(body.mute)
    );
    return { preference: updated };
  }
}
