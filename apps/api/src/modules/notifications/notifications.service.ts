import {
  Injectable,
  Logger,
  Inject,
  forwardRef,
  BadRequestException,
  UnauthorizedException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { NotificationChannel, NotificationPayload } from './notification-channel.interface';
import { NotificationsGateway } from './notifications.gateway';
import { EmailAdapterStub } from './adapters/email.stub';
import { SmsAdapterStub } from './adapters/sms.stub';
import { pool, withTenantContext } from '../../database/db';
import { AuditService } from '../audit/audit.service';
import { NotificationRouter } from './notification-router.service';
import {
  DEFAULT_ROUTING_MATRIX,
  NotificationRoutingMode,
} from './domain-events/domain-event.types';
import { verifyPassword } from '../../common/utils/password-policy';
import { UserPayload } from '../../common/decorators/current-user.decorator';

export interface FeedQueryFilters {
  tab?: 'needs_attention' | 'alerts' | 'all';
  module?: string;
  severity?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class NotificationsService implements NotificationChannel {
  name = 'IN_APP';
  private readonly logger = new Logger(NotificationsService.name);
  private emailAdapter = new EmailAdapterStub();
  private smsAdapter = new SmsAdapterStub();

  constructor(
    @Inject(NotificationsGateway) private gateway: NotificationsGateway,
    @Inject(AuditService) private auditService: AuditService,
    @Inject(forwardRef(() => NotificationRouter))
    private notificationRouter: NotificationRouter
  ) {}

  async send(payload: NotificationPayload): Promise<boolean> {
    try {
      let insertedRow: any;

      await withTenantContext(payload.societyId || null, payload.userId || null, true, async (_txDb, client) => {
        const res = await client.query(`
          INSERT INTO in_app_notification (society_id, user_id, target_role, title, message, type, link)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          RETURNING *;
        `, [
          payload.societyId,
          payload.userId || null,
          payload.targetRole || null,
          payload.title,
          payload.message,
          payload.type || 'INFO',
          payload.link || null,
        ]);
        insertedRow = res.rows[0];
      });

      // Realtime push via Socket.io
      if (this.gateway && payload.userId) {
        this.gateway.emitToUser(payload.userId, insertedRow);
      }
      if (this.gateway && payload.targetRole && payload.societyId) {
        this.gateway.emitToRole(payload.societyId, payload.targetRole, insertedRow);
      }

      // Feature-flagged stub adapters
      await this.emailAdapter.send(payload);
      await this.smsAdapter.send(payload);

      return true;
    } catch (err: any) {
      this.logger.error(`Failed to send notification: ${err.message}`);
      return false;
    }
  }

  async getUserNotifications(userId: string, limit: number = 50) {
    const res = await pool.query(`
      SELECT * FROM in_app_notification
      WHERE user_id = $1 OR user_id IS NULL
      ORDER BY created_at DESC
      LIMIT $2;
    `, [userId, limit]);
    return res.rows;
  }

  async getUnreadCount(userId: string): Promise<number> {
    const res = await pool.query(`
      SELECT COUNT(*) as count FROM in_app_notification
      WHERE (user_id = $1 OR user_id IS NULL) AND read = false;
    `, [userId]);
    return Number(res.rows[0]?.count || 0);
  }

  async markAsRead(id: string, userId: string) {
    await pool.query(`
      UPDATE in_app_notification
      SET read = true
      WHERE id = $1 AND (user_id = $2 OR user_id IS NULL);
    `, [id, userId]);
    return { success: true };
  }

  async markAllAsRead(userId: string) {
    await pool.query(`
      UPDATE in_app_notification
      SET read = true
      WHERE user_id = $1 AND read = false;
    `, [userId]);
    return { success: true };
  }

  // ==========================================
  // ACTIVITY FEED & ACKNOWLEDGEMENTS
  // ==========================================

  async getActivityFeed(
    userId: string,
    societyId: string,
    filters: FeedQueryFilters = {},
    isSuperAdmin = false
  ) {
    const page = Math.max(1, Number(filters.page || 1));
    const limit = Math.min(100, Math.max(1, Number(filters.limit || 20)));
    const offset = (page - 1) * limit;

    const conditions: string[] = ['afi.recipient_user_id = $1'];
    const params: any[] = [userId];
    let paramIndex = 2;

    if (societyId) {
      conditions.push(`afi.society_id = $${paramIndex}`);
      params.push(societyId);
      paramIndex += 1;
    }

    if (filters.tab === 'needs_attention') {
      conditions.push(`afi.mode = 'ACTION'`);
    } else if (filters.tab === 'alerts') {
      conditions.push(`afi.mode = 'ALERT'`);
    }

    if (filters.module) {
      conditions.push(`(afi.payload->>'module' = $${paramIndex} OR afi.title ILIKE $${paramIndex + 1})`);
      params.push(filters.module);
      params.push(`%${filters.module}%`);
      paramIndex += 2;
    }

    if (filters.severity) {
      conditions.push(`afi.level = $${paramIndex}`);
      params.push(filters.severity);
      paramIndex += 1;
    }

    if (filters.dateFrom) {
      conditions.push(`afi.created_at >= $${paramIndex}`);
      params.push(filters.dateFrom);
      paramIndex += 1;
    }

    if (filters.dateTo) {
      conditions.push(`afi.created_at <= $${paramIndex}`);
      params.push(filters.dateTo);
      paramIndex += 1;
    }

    const whereClause = conditions.join(' AND ');

    // Query items within tenant context using SET LOCAL inside transaction
    return withTenantContext(societyId || null, userId, isSuperAdmin, async (_txDb, conn) => {
      const query = `
        SELECT 
          afi.*,
          ack_u.full_name as acknowledged_by_name
        FROM activity_feed_item afi
        LEFT JOIN app_user ack_u ON afi.acknowledged_by = ack_u.id
        WHERE ${whereClause}
        ORDER BY afi.created_at DESC
        LIMIT $${paramIndex} OFFSET $${paramIndex + 1};
      `;
      params.push(limit, offset);

      const res = await conn.query(query, params);
      const items = res.rows;

      // Total count for current filters
      const countQuery = `
        SELECT COUNT(*) as total
        FROM activity_feed_item afi
        WHERE ${whereClause};
      `;
      const countRes = await conn.query(countQuery, params.slice(0, paramIndex - 1));
      const total = Number(countRes.rows[0]?.total || 0);

      // Unread count
      const unreadRes = await conn.query(
        `SELECT COUNT(*) as unread FROM activity_feed_item WHERE recipient_user_id = $1 AND read_at IS NULL;`,
        [userId]
      );
      const unreadCount = Number(unreadRes.rows[0]?.unread || 0);

      // Unacknowledged alerts count
      const unackedRes = await conn.query(
        `SELECT COUNT(*) as unacked FROM activity_feed_item WHERE recipient_user_id = $1 AND mode = 'ALERT' AND acknowledged_at IS NULL;`,
        [userId]
      );
      const unacknowledgedCount = Number(unackedRes.rows[0]?.unacked || 0);

      // For CRITICAL items, gather "seen by" info across recipients
      const criticalEventIds = items
        .filter((it: any) => it.level === 'CRITICAL')
        .map((it: any) => it.event_id);

      const seenByMap = new Map<string, Array<{ userId: string; fullName: string; role: string; seenAt: string }>>();

      if (criticalEventIds.length > 0) {
        const seenRes = await conn.query(
          `SELECT 
            afi.event_id,
            afi.recipient_user_id as user_id,
            u.full_name,
            u.role,
            COALESCE(afi.acknowledged_at, afi.read_at) as seen_at
           FROM activity_feed_item afi
           JOIN app_user u ON afi.recipient_user_id = u.id
           WHERE afi.event_id = ANY($1) 
             AND (afi.read_at IS NOT NULL OR afi.acknowledged_at IS NOT NULL)
           ORDER BY seen_at DESC;`,
          [criticalEventIds]
        );

        for (const row of seenRes.rows) {
          const evId = row.event_id;
          if (!seenByMap.has(evId)) {
            seenByMap.set(evId, []);
          }
          seenByMap.get(evId)!.push({
            userId: row.user_id,
            fullName: row.full_name || 'Member',
            role: row.role,
            seenAt: row.seen_at,
          });
        }
      }

      const enrichedItems = items.map((it: any) => {
        if (it.level === 'CRITICAL') {
          return {
            ...it,
            seen_by: seenByMap.get(it.event_id) || [],
          };
        }
        return it;
      });

      return {
        items: enrichedItems,
        total,
        page,
        limit,
        unreadCount,
        unacknowledgedCount,
      };
    });
  }

  async acknowledgeFeedItem(id: string, userId: string, societyId?: string, isSuperAdmin = false) {
    return withTenantContext(societyId || null, userId, isSuperAdmin, async (_txDb, conn) => {
      // 1. Fetch item
      const itemRes = await conn.query(
        `SELECT * FROM activity_feed_item WHERE id = $1;`,
        [id]
      );
      if (itemRes.rows.length === 0) {
        throw new NotFoundException('Activity feed item not found');
      }
      const targetItem = itemRes.rows[0];

      // 2. Fetch acknowledging user name
      const userRes = await conn.query(
        `SELECT id, full_name, role FROM app_user WHERE id = $1;`,
        [userId]
      );
      const acknowledgingUser = userRes.rows[0];
      const ackName = acknowledgingUser?.full_name || 'Admin';

      // 3. Update all items for this event in the society
      const updateRes = await conn.query(
        `UPDATE activity_feed_item
         SET acknowledged_at = NOW(),
             acknowledged_by = $1,
             read_at = COALESCE(read_at, NOW())
         WHERE (id = $2 OR event_id = $3)
         RETURNING *;`,
        [userId, id, targetItem.event_id]
      );

      const updatedItem = updateRes.rows.find((r: any) => r.id === id) || updateRes.rows[0];

      // 4. Emit live update via Socket.io
      const socId = societyId || targetItem.society_id;
      if (this.gateway && socId) {
        this.gateway.emitToSociety(socId, 'feed.item_acknowledged', {
          feedItemId: id,
          eventId: targetItem.event_id,
          acknowledgedBy: userId,
          acknowledgedByName: ackName,
          acknowledgedAt: new Date().toISOString(),
        });
      }

      return {
        success: true,
        item: {
          ...updatedItem,
          acknowledged_by_name: ackName,
        },
      };
    });
  }

  // ==========================================
  // DAILY SUMMARY CARD (ADMIN HOME)
  // ==========================================

  async getDailySummary(societyId: string, isSuperAdmin = false) {
    return withTenantContext(societyId, null, isSuperAdmin, async (_txDb, conn) => {
      // 1. New complaints today
      const complaintsRes = await conn.query(
        `SELECT COUNT(*) as count FROM grievance
         WHERE society_id = $1 AND created_at >= CURRENT_DATE;`,
        [societyId]
      ).catch(() => ({ rows: [{ count: 0 }] }));

      // 2. Escalations today
      const escalationsRes = await conn.query(
        `SELECT COUNT(*) as count FROM domain_event_outbox
         WHERE society_id = $1 AND type = 'grievance.escalated' AND occurred_at >= CURRENT_DATE;`,
        [societyId]
      ).catch(() => ({ rows: [{ count: 0 }] }));

      // 3. Overdue complaints
      const overdueRes = await conn.query(
        `SELECT COUNT(*) as count FROM grievance
         WHERE society_id = $1 
           AND status NOT IN ('RESOLVED', 'CLOSED', 'REJECTED')
           AND (target_resolution_at < NOW() OR is_overdue = true);`,
        [societyId]
      ).catch(() => ({ rows: [{ count: 0 }] }));

      // 4. SOS alerts today
      const sosRes = await conn.query(
        `SELECT COUNT(*) as count FROM domain_event_outbox
         WHERE society_id = $1 AND module = 'SOS' AND occurred_at >= CURRENT_DATE;`,
        [societyId]
      ).catch(() => ({ rows: [{ count: 0 }] }));

      // 5. Blocked attempts today
      const blockedRes = await conn.query(
        `SELECT COUNT(*) as count FROM domain_event_outbox
         WHERE society_id = $1 
           AND type IN ('visitor.blocklist_attempt', 'staff.blocked') 
           AND occurred_at >= CURRENT_DATE;`,
        [societyId]
      ).catch(() => ({ rows: [{ count: 0 }] }));

      // 6. Uncollected deliveries today
      const deliveriesRes = await conn.query(
        `SELECT COUNT(*) as count FROM domain_event_outbox
         WHERE society_id = $1 AND type = 'delivery.uncollected_too_long' AND occurred_at >= CURRENT_DATE;`,
        [societyId]
      ).catch(() => ({ rows: [{ count: 0 }] }));

      // 7. Bills collected today (paise)
      const billsRes = await conn.query(
        `SELECT COALESCE(SUM(amount_paise), 0) as total FROM ledger_entry
         WHERE society_id = $1 AND direction = 'CREDIT' AND created_at >= CURRENT_DATE;`,
        [societyId]
      ).catch(() => ({ rows: [{ total: 0 }] }));

      // 8. Exceptions today (notable events)
      const exceptionsRes = await conn.query(
        `SELECT id, type, module, severity, payload, occurred_at 
         FROM domain_event_outbox
         WHERE society_id = $1
           AND (severity = 'CRITICAL' OR type LIKE '%block%' OR type LIKE '%override%' OR type LIKE '%variance%' OR type LIKE '%escalated%')
           AND occurred_at >= CURRENT_DATE
         ORDER BY occurred_at DESC
         LIMIT 10;`,
        [societyId]
      ).catch(() => ({ rows: [] }));

      return {
        date: new Date().toISOString().slice(0, 10),
        newComplaints: Number(complaintsRes.rows[0]?.count || 0),
        escalations: Number(escalationsRes.rows[0]?.count || 0),
        overdue: Number(overdueRes.rows[0]?.count || 0),
        sosAlerts: Number(sosRes.rows[0]?.count || 0),
        blockedAttempts: Number(blockedRes.rows[0]?.count || 0),
        uncollectedDeliveries: Number(deliveriesRes.rows[0]?.count || 0),
        billsCollectedPaise: Number(billsRes.rows[0]?.total || 0),
        exceptions: exceptionsRes.rows,
      };
    });
  }

  // ==========================================
  // ROUTING RULES (SUPER ADMIN)
  // ==========================================

  async getRoutingRules(societyId: string, isSuperAdmin = false) {
    return withTenantContext(societyId, null, isSuperAdmin, async (_txDb, conn) => {
      let res = await conn.query(
        `SELECT * FROM notification_routing_rule
         WHERE society_id = $1
         ORDER BY event_type ASC, governance_level ASC, recipient_role ASC;`,
        [societyId]
      );

      if (res.rows.length === 0) {
        await this.insertDefaultRoutingRules(societyId, conn);
        res = await conn.query(
          `SELECT * FROM notification_routing_rule
           WHERE society_id = $1
           ORDER BY event_type ASC, governance_level ASC, recipient_role ASC;`,
          [societyId]
        );
      }

      return res.rows;
    });
  }

  async seedDefaultRouting(societyId: string, client?: PoolClient) {
    if (client) {
      await this.insertDefaultRoutingRules(societyId, client);
    } else {
      await withTenantContext(societyId, null, true, async (_txDb, conn) => {
        await this.insertDefaultRoutingRules(societyId, conn);
      });
    }
  }

  private async insertDefaultRoutingRules(societyId: string, qClient: PoolClient | typeof pool) {
    for (const item of DEFAULT_ROUTING_MATRIX) {
      await qClient.query(
        `INSERT INTO notification_routing_rule (
           society_id, event_type, recipient_role, governance_level, mode, enabled, updated_at
         ) VALUES ($1, $2, $3, $4, $5, true, NOW())
         ON CONFLICT (society_id, event_type, recipient_role, governance_level)
         DO UPDATE SET mode = EXCLUDED.mode, enabled = true, updated_at = NOW();`,
        [
          societyId,
          item.eventType,
          item.recipientRole || null,
          item.governanceLevel !== undefined ? item.governanceLevel : null,
          item.mode,
        ]
      );
    }
  }

  async verifyAdminPassword(userId: string, password?: string): Promise<boolean> {
    if (!password) {
      throw new BadRequestException('Password re-entry is required for security verification');
    }
    const hash = await withTenantContext(null, userId, true, async (_txDb, conn) => {
      const userRes = await conn.query(
        `SELECT password_hash FROM app_user WHERE id = $1;`,
        [userId]
      );
      if (userRes.rows.length === 0) {
        throw new UnauthorizedException('User not found');
      }
      return userRes.rows[0].password_hash;
    });

    const isValid = await verifyPassword(hash, password);
    if (!isValid) {
      throw new UnauthorizedException('Invalid password. Re-entry verification failed.');
    }
    return true;
  }

  async updateRoutingRule(
    id: string,
    societyId: string,
    actor: UserPayload,
    mode?: string,
    enabled?: boolean,
    password?: string
  ) {
    // Super Admin or Admin step-up check
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new ForbiddenException('Super Admin access required to update notification routing');
    }

    await this.verifyAdminPassword(actor.userId, password);
    const isSuper = actor.role === 'SUPER_ADMIN';

    const { beforeRow, updatedRow } = await withTenantContext(societyId, actor.userId, isSuper, async (_txDb, conn) => {
      const beforeRes = await conn.query(
        `SELECT * FROM notification_routing_rule WHERE id = $1 AND society_id = $2;`,
        [id, societyId]
      );
      if (beforeRes.rows.length === 0) {
        throw new NotFoundException('Routing rule not found');
      }
      const before = beforeRes.rows[0];

      const res = await conn.query(
        `UPDATE notification_routing_rule
         SET mode = COALESCE($1, mode),
             enabled = COALESCE($2, enabled),
             updated_at = NOW()
         WHERE id = $3 AND society_id = $4
         RETURNING *;`,
        [mode || null, enabled !== undefined ? enabled : null, id, societyId]
      );
      return { beforeRow: before, updatedRow: res.rows[0] };
    });

    // Audit log
    await this.auditService.append({
      societyId,
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'NOTIFICATION_ROUTING_RULE_UPDATED',
      entityType: 'notification_routing_rule',
      entityId: id,
      before: beforeRow,
      after: updatedRow,
    }).catch((err) => this.logger.error(`Audit logging failed: ${err.message}`));

    // Announce to Chairman and Governing Body
    await this.announceLeadershipNotice(
      societyId,
      'Notification Routing Changed',
      `Routing rule for "${beforeRow.event_type}" was updated to ${updatedRow.mode} by ${actor.username || 'Super Admin'}.`
    );

    return updatedRow;
  }

  async restoreDefaultRouting(
    societyId: string,
    actor: UserPayload,
    password?: string
  ) {
    if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'ADMIN') {
      throw new ForbiddenException('Super Admin access required to restore notification routing');
    }

    await this.verifyAdminPassword(actor.userId, password);
    const isSuper = actor.role === 'SUPER_ADMIN';

    await withTenantContext(societyId, actor.userId, isSuper, async (_txDb, conn) => {
      await conn.query(
        `DELETE FROM notification_routing_rule WHERE society_id = $1;`,
        [societyId]
      );
      await this.insertDefaultRoutingRules(societyId, conn);
    });

    // Audit log
    await this.auditService.append({
      societyId,
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'NOTIFICATION_ROUTING_RESTORE_DEFAULTS',
      entityType: 'notification_routing_rule',
      entityId: societyId,
      after: { restoredCount: DEFAULT_ROUTING_MATRIX.length },
    }).catch((err) => this.logger.error(`Audit logging failed: ${err.message}`));

    // Announce to Chairman and Governing Body
    await this.announceLeadershipNotice(
      societyId,
      'Notification Routing Restored to Defaults',
      `All notification routing rules were restored to default matrix by ${actor.username || 'Super Admin'}.`
    );

    return { success: true, count: DEFAULT_ROUTING_MATRIX.length };
  }

  async previewRouting(societyId: string, eventType: string, isSuperAdmin = false) {
    return withTenantContext(societyId, null, isSuperAdmin, async (_txDb, conn) => {
      // Fetch rules for this event
      const rulesRes = await conn.query(
        `SELECT * FROM notification_routing_rule
         WHERE society_id = $1 AND event_type = $2;`,
        [societyId, eventType]
      );

      const rules = rulesRes.rows.length > 0
        ? rulesRes.rows
        : DEFAULT_ROUTING_MATRIX.filter((r) => r.eventType === eventType);

      const recipients: Array<{
        userId: string;
        fullName: string;
        role: string;
        governanceLevel?: number | null;
        mode: NotificationRoutingMode;
        language: string;
      }> = [];

      for (const rule of rules) {
        if (rule.mode === 'OFF' || rule.enabled === false) continue;

        if (rule.governance_level !== null && rule.governance_level !== undefined) {
          // Resolve governance resolver
          const resolver = await this.notificationRouter.resolveGovernanceResolver(
            societyId,
            Number(rule.governance_level),
            conn
          );
          if (resolver) {
            recipients.push({
              userId: resolver.id,
              fullName: resolver.full_name || 'Resolver',
              role: resolver.role,
              governanceLevel: rule.governance_level,
              mode: rule.mode,
              language: resolver.language || 'en',
            });
          }
        } else if (rule.recipient_role) {
          const usersRes = await conn.query(
            `SELECT id, full_name, role, language FROM app_user
             WHERE society_id = $1 AND role = $2 AND status = 'ACTIVE'
             LIMIT 10;`,
            [societyId, rule.recipient_role]
          );
          for (const u of usersRes.rows) {
            recipients.push({
              userId: u.id,
              fullName: u.full_name || u.role,
              role: u.role,
              governanceLevel: null,
              mode: rule.mode,
              language: u.language || 'en',
            });
          }
        }
      }

      return {
        eventType,
        rules,
        recipients,
      };
    });
  }

  private async announceLeadershipNotice(
    societyId: string,
    title: string,
    message: string
  ) {
    try {
      const leaders = await withTenantContext(societyId, null, true, async (_txDb, conn) => {
        const leadersRes = await conn.query(
          `SELECT id, full_name, role FROM app_user
           WHERE society_id = $1 AND role IN ('CHAIRMAN', 'GOVERNING_BODY') AND status = 'ACTIVE';`,
          [societyId]
        );
        return leadersRes.rows;
      });

      for (const leader of leaders) {
        await this.send({
          societyId,
          userId: leader.id,
          title,
          message,
          type: 'INFO',
          link: '/admin/settings/notification-routing',
        });
      }

      if (this.gateway) {
        this.gateway.emitToRole(societyId, 'CHAIRMAN', {
          title,
          message,
          type: 'INFO',
          link: '/admin/settings/notification-routing',
        });
        this.gateway.emitToRole(societyId, 'GOVERNING_BODY', {
          title,
          message,
          type: 'INFO',
          link: '/admin/settings/notification-routing',
        });
      }
    } catch (err: any) {
      this.logger.error(`Failed to announce to leadership: ${err.message}`);
    }
  }

  // ==========================================
  // USER NOTIFICATION PREFERENCES
  // ==========================================

  async getUserPreferences(userId: string, societyId: string, isSuperAdmin = false) {
    return withTenantContext(societyId, userId, isSuperAdmin, async (_txDb, conn) => {
      const res = await conn.query(
        `SELECT * FROM user_notification_pref
         WHERE user_id = $1 AND society_id = $2;`,
        [userId, societyId]
      );
      return res.rows;
    });
  }

  async setUserPreference(
    userId: string,
    societyId: string,
    eventType: string,
    mute: boolean,
    isSuperAdmin = false
  ) {
    return withTenantContext(societyId, userId, isSuperAdmin, async (_txDb, conn) => {
      // Check if any rule for this eventType in the society is ALERT or ACTION
      const ruleRes = await conn.query(
        `SELECT mode FROM notification_routing_rule
         WHERE society_id = $1 AND event_type = $2 AND mode IN ('ALERT', 'ACTION') AND enabled = true;`,
        [societyId, eventType]
      );
      if (ruleRes.rows.length > 0 && mute) {
        throw new BadRequestException('ACTION and ALERT notifications cannot be muted. Only FYI categories can be muted.');
      }

      const res = await conn.query(
        `INSERT INTO user_notification_pref (society_id, user_id, event_type, mute, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (society_id, user_id, event_type)
         DO UPDATE SET mute = EXCLUDED.mute, updated_at = NOW()
         RETURNING *;`,
        [societyId, userId, eventType, mute]
      );
      return res.rows[0];
    });
  }
}
