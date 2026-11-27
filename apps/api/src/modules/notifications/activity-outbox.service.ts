import { Injectable, Logger, OnModuleInit, OnModuleDestroy, Inject, forwardRef } from '@nestjs/common';
import { PoolClient } from 'pg';
import { withTenantContext } from '../../database/db';
import { NotificationRouter } from './notification-router.service';
import { DomainEvent } from './domain-events/domain-event.types';
import { AuditService } from '../audit/audit.service';
import { NotificationsGateway } from './notifications.gateway';

@Injectable()
export class ActivityOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ActivityOutboxService.name);
  private workerTimer: NodeJS.Timeout | null = null;
  private realertTimer: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private isRealerting = false;

  constructor(
    @Inject(forwardRef(() => NotificationRouter))
    private router: NotificationRouter,
    @Inject(AuditService)
    private auditService: AuditService,
    @Inject(forwardRef(() => NotificationsGateway))
    private gateway: NotificationsGateway
  ) {}

  onModuleInit() {
    this.startWorker();
    this.startRealertTimer();
  }

  onModuleDestroy() {
    if (this.workerTimer) clearInterval(this.workerTimer);
    if (this.realertTimer) clearInterval(this.realertTimer);
  }

  /**
   * Convenience method to publish domain event outside an existing transaction.
   */
  async publish(event: Omit<DomainEvent, 'id' | 'occurred_at'>): Promise<string> {
    return withTenantContext(event.society_id, event.actor_user_id || null, true, async (_txDb, client) => {
      return this.publishTransactional(client, event);
    });
  }

  /**
   * Write event row to outbox in the same database transaction as the business change.
   */
  async publishTransactional(
    client: PoolClient,
    event: Omit<DomainEvent, 'id' | 'occurred_at'>
  ): Promise<string> {
    const res = await client.query(
      `INSERT INTO domain_event_outbox (
        society_id, type, module, severity, actor_user_id, actor_role,
        entity_type, entity_id, anonymous, payload, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'PENDING')
      RETURNING id;`,
      [
        event.society_id,
        event.type,
        event.module || 'GRIEVANCE',
        event.severity || 'INFO',
        event.actor_user_id || null,
        event.actor_role || null,
        event.entity_type,
        event.entity_id,
        Boolean(event.anonymous),
        JSON.stringify(event.payload || {}),
      ]
    );

    const eventId = res.rows[0].id;

    // Trigger asynchronous queue process tick shortly after commit
    setImmediate(() => {
      this.processPendingEvents().catch(() => {});
    });

    return eventId;
  }

  /**
   * Starts background outbox worker with retry and dead-letter handling.
   */
  private startWorker() {
    const intervalMs = Number(process.env.OUTBOX_WORKER_INTERVAL_MS || 3000);
    this.workerTimer = setInterval(() => {
      this.processPendingEvents().catch((err) => {
        this.logger.error(`Outbox worker loop error: ${err.message}`);
      });
    }, intervalMs);
  }

  /**
   * Process pending outbox events idempotently.
   */
  async processPendingEvents(): Promise<number> {
    if (this.isProcessing) return 0;
    this.isProcessing = true;

    let processedCount = 0;

    try {
      await withTenantContext(null, null, true, async (_txDb, client) => {
        // Fetch pending or failed events with FOR UPDATE SKIP LOCKED
        const res = await client.query(
          `SELECT * FROM domain_event_outbox
           WHERE status = 'PENDING' OR (status = 'FAILED' AND retry_count < 3)
           ORDER BY created_at ASC
           LIMIT 25
           FOR UPDATE SKIP LOCKED;`
        );

        for (const row of res.rows) {
          const domainEvent: DomainEvent = {
            id: row.id,
            society_id: row.society_id,
            type: row.type,
            module: row.module,
            severity: row.severity,
            actor_user_id: row.actor_user_id,
            actor_role: row.actor_role,
            entity_type: row.entity_type,
            entity_id: row.entity_id,
            anonymous: row.anonymous,
            payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
            occurred_at: row.occurred_at,
          };

          try {
            // Deliver to resolved recipients idempotently
            await this.router.deliver(domainEvent);

            // Mark as published
            await client.query(
              `UPDATE domain_event_outbox
               SET status = 'PUBLISHED', processed_at = NOW(), last_error = NULL
               WHERE id = $1;`,
              [row.id]
            );
            processedCount++;
          } catch (err: any) {
            const newRetryCount = row.retry_count + 1;
            const newStatus = newRetryCount >= 3 ? 'DEAD_LETTER' : 'FAILED';
            const safeError = this.sanitizeErrorLog(err?.message || 'Unknown delivery failure');

            await client.query(
              `UPDATE domain_event_outbox
               SET status = $1, retry_count = $2, last_error = $3
               WHERE id = $4;`,
              [newStatus, newRetryCount, safeError, row.id]
            );

            // Safe fallback log without exposing user PII
            this.logger.warn(
              `Outbox event ${row.id} [${row.type}] failed (attempt ${newRetryCount}): ${safeError}`
            );
          }
        }
      });
    } catch (err: any) {
      this.logger.error(`Error querying outbox events: ${this.sanitizeErrorLog(err.message)}`);
    } finally {
      this.isProcessing = false;
    }

    return processedCount;
  }

  /**
   * Starts periodic timer to re-alert unacknowledged ALERT items.
   */
  private startRealertTimer() {
    const intervalMs = Number(process.env.ALERT_REALERT_SWEEP_INTERVAL_MS || 60000); // 1 minute check
    this.realertTimer = setInterval(() => {
      this.sweepUnacknowledgedAlerts().catch((err) => {
        this.logger.error(`Re-alert sweep error: ${err.message}`);
      });
    }, intervalMs);
  }

  /**
   * Sweeps unacknowledged ALERT items, re-alerts, escalates to next governance level,
   * repeats at most 3 times, stops at Level 4 by notifying Super Admin, and audits each re-alert.
   */
  async sweepUnacknowledgedAlerts(forceAllDue = false): Promise<number> {
    if (this.isRealerting) return 0;
    this.isRealerting = true;
    let escalatedCount = 0;

    try {
      await withTenantContext(null, null, true, async (_txDb, client) => {
        // 1. Fetch configurable delays per society
      const settingsRes = await client.query(`
        SELECT society_id, key, value FROM society_setting
        WHERE key IN ('realert_delay_emergency_minutes', 'realert_delay_default_minutes', 'realert_max_attempts');
      `);

      const settingsMap = new Map<string, { emergencyMins: number; defaultMins: number; maxAttempts: number }>();
      for (const row of settingsRes.rows) {
        if (!settingsMap.has(row.society_id)) {
          settingsMap.set(row.society_id, {
            emergencyMins: 10,
            defaultMins: 30,
            maxAttempts: 3,
          });
        }
        const cfg = settingsMap.get(row.society_id)!;
        if (row.key === 'realert_delay_emergency_minutes') cfg.emergencyMins = Number(row.value) || 10;
        if (row.key === 'realert_delay_default_minutes') cfg.defaultMins = Number(row.value) || 30;
        if (row.key === 'realert_max_attempts') cfg.maxAttempts = Number(row.value) || 3;
      }

      // 2. Query unacknowledged root ALERT items with realert_count < 3
      const res = await client.query(`
        SELECT 
          fi.*, 
          COALESCE(o.entity_id, fi.payload->>'grievance_id', fi.payload->>'entity_id') as entity_id,
          o.type as event_type,
          o.module as event_module
        FROM activity_feed_item fi
        LEFT JOIN domain_event_outbox o ON o.id = fi.event_id
        WHERE fi.mode = 'ALERT'
          AND fi.acknowledged_at IS NULL
          AND fi.parent_item_id IS NULL
          AND fi.realert_count < 3
          AND NOT EXISTS (
            SELECT 1 FROM activity_feed_item c
            WHERE c.parent_item_id = fi.id AND c.acknowledged_at IS NOT NULL
          )
        ORDER BY fi.created_at ASC
        LIMIT 50;
      `);

      const now = Date.now();

      for (const item of res.rows) {
        const socConfig = settingsMap.get(item.society_id) || {
          emergencyMins: 10,
          defaultMins: 30,
          maxAttempts: 3,
        };

        const isEmergency = item.level === 'CRITICAL' || String(item.event_type || '').includes('EMERGENCY') || String(item.event_type || '').includes('SOS');
        const delayMins = isEmergency ? socConfig.emergencyMins : socConfig.defaultMins;
        const createdAt = new Date(item.created_at).getTime();
        const elapsedMins = (now - createdAt) / (60 * 1000);

        // Required threshold for this attempt
        const requiredMins = delayMins * (item.realert_count + 1);
        if (!forceAllDue && elapsedMins < requiredMins) {
          continue; // Not yet due for re-alert
        }

        // 3. Determine the governance level of the unacknowledged recipient
        const userLevelRes = await client.query(`
          SELECT ga.level, u.role
          FROM app_user u
          LEFT JOIN governance_assignment ga 
            ON ga.user_id = u.id 
            AND ga.society_id = $1
            AND (ga.active_to IS NULL OR ga.active_to >= NOW())
          WHERE u.id = $2;
        `, [item.society_id, item.recipient_user_id]);

        let initialLevel = 1;
        if (userLevelRes.rows.length > 0) {
          const row = userLevelRes.rows[0];
          if (row.level) {
            initialLevel = Number(row.level);
          } else if (row.role === 'GOVERNING_BODY') {
            initialLevel = 4;
          } else if (row.role === 'CHAIRMAN') {
            initialLevel = 3;
          } else if (row.role === 'COMMITTEE' || row.role === 'TREASURER') {
            initialLevel = 2;
          } else {
            initialLevel = 1;
          }
        }

        const currentLevel = initialLevel + item.realert_count;
        const nextLevel = currentLevel + 1;
        let targetResolvers: Array<{ id: string; role: string; language: string }> = [];

        if (nextLevel <= 4) {
          // Resolve resolver for next level up
          const resolved = await this.router.resolveGovernanceResolver(item.society_id, nextLevel, client);
          if (resolved) {
            targetResolvers.push({ id: resolved.id, role: resolved.role, language: resolved.language || 'en' });
          } else {
            // Role fallback for next level
            const roleName = nextLevel === 2 ? 'COMMITTEE' : nextLevel === 3 ? 'CHAIRMAN' : 'GOVERNING_BODY';
            const users = await client.query(`
              SELECT id, role, language FROM app_user
              WHERE society_id = $1 AND role = $2 AND status = 'ACTIVE' LIMIT 2;
            `, [item.society_id, roleName]);
            targetResolvers = users.rows.map((u: any) => ({ id: u.id, role: u.role, language: u.language || 'en' }));
          }
        } else {
          // "stop at Level 4 by notifying the Super Admin"
          const superAdmins = await client.query(`
            SELECT id, role, language FROM app_user
            WHERE role IN ('SUPER_ADMIN', 'ADMIN') AND (society_id = $1 OR society_id IS NULL) AND status = 'ACTIVE'
            ORDER BY (role = 'SUPER_ADMIN') DESC
            LIMIT 2;
          `, [item.society_id]);
          targetResolvers = superAdmins.rows.map((u: any) => ({ id: u.id, role: u.role, language: u.language || 'en' }));
        }

        const newCount = item.realert_count + 1;

        for (const target of targetResolvers) {
          const isHi = target.language === 'hi';
          const title = isHi
            ? `🚨 पुनः चेतावनी (री-अलर्ट प्रयास ${newCount}/3): अहस्तक्षेप चेतावनी`
            : `🚨 RE-ALERT (Attempt ${newCount}/3): Unacknowledged Urgent Alert`;
          const levelDesc = nextLevel <= 4 ? `Level ${nextLevel}` : 'Super Admin';
          const levelDescHi = nextLevel <= 4 ? `स्तर ${nextLevel}` : 'सुपर एडमिन';
          const message = isHi
            ? `स्तर ${currentLevel} के उत्तरदायी ने समय सीमा में अलर्ट स्वीकार नहीं किया। कार्रवाई हेतु ${levelDescHi} को प्रेषित।`
            : `Level ${currentLevel} assignee did not acknowledge alert in time. Escalated to ${levelDesc} for urgent intervention.`;

          await client.query(`
            INSERT INTO activity_feed_item (
              society_id, event_id, recipient_user_id, level, mode, title, message, payload, realert_count, parent_item_id
            ) VALUES ($1, $2, $3, 'CRITICAL', 'ALERT', $4, $5, $6, $7, $8);
          `, [
            item.society_id,
            item.event_id,
            target.id,
            title,
            message,
            item.payload,
            newCount,
            item.id,
          ]);

          const link = item.entity_id ? `/admin/grievances/${item.entity_id}` : '/admin/activity';
          await client.query(`
            INSERT INTO in_app_notification (
              society_id, user_id, target_role, title, message, type, link
            ) VALUES ($1, $2, $3, $4, $5, 'ALERT', $6);
          `, [
            item.society_id,
            target.id,
            target.role,
            title,
            message,
            link,
          ]);

          // Socket push
          if (this.gateway) {
            this.gateway.emitToUser(target.id, {
              eventId: item.event_id,
              title,
              message,
              mode: 'ALERT',
              severity: 'CRITICAL',
              realertCount: newCount,
              timestamp: new Date().toISOString(),
            });
          }
        }

        // Increment realert_count on parent item
        await client.query(`
          UPDATE activity_feed_item
          SET realert_count = realert_count + 1
          WHERE id = $1;
        `, [item.id]);

        // Audit each re-alert!
        await this.auditService.append({
          societyId: item.society_id,
          actorId: null,
          actorRole: 'SYSTEM',
          action: 'ALERT_RENOTIFIED',
          entityType: 'activity_feed_item',
          entityId: item.id,
          before: {
            unacknowledgedBy: item.recipient_user_id,
            currentLevel,
            attempt: item.realert_count,
            severity: item.level,
          },
          after: {
            nextLevel: nextLevel <= 4 ? nextLevel : 'SUPER_ADMIN',
            attempt: newCount,
            notifiedUserIds: targetResolvers.map((t) => t.id),
          },
        });

        escalatedCount++;
      }

      });
    } catch (err: any) {
      this.logger.error(`Realert sweep failed: ${err.message}`);
    } finally {
      this.isRealerting = false;
    }

    return escalatedCount;
  }

  /**
   * Sanitizes log string to prevent accidental identity leak in logs
   */
  private sanitizeErrorLog(msg: string): string {
    return msg
      .replace(/password=[^&]*/gi, 'password=***')
      .replace(/token=[^&]*/gi, 'token=***')
      .replace(/\+91\d{10}/g, '+91**********');
  }
}
