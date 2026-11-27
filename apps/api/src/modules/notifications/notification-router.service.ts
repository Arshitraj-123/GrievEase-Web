import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { PoolClient } from 'pg';
import { pool, withTenantContext } from '../../database/db';
import { NotificationsGateway } from './notifications.gateway';
import {
  DomainEvent,
  ResolvedRecipient,
  NotificationRoutingMode,
  GrievanceEventTypes,
  VisitorEventTypes,
  DeliveryEventTypes,
  StaffEventTypes,
  AmenityEventTypes,
  BillingEventTypes,
  SosEventTypes,
  GuardEventTypes,
  VendorEventTypes,
  SupportEventTypes,
  SecurityEventTypes,
} from './domain-events/domain-event.types';
import {
  filterVisitorPayloadByRole,
  filterDeliveryPayloadByRole,
  filterStaffPayloadByRole,
} from './domain-events/activity-payload.builder';

export interface DeliveryResult {
  eventId: string;
  deliveredCount: number;
  skippedDuplicateCount: number;
  recipients: string[];
}

@Injectable()
export class NotificationRouter {
  constructor(
    @Inject(forwardRef(() => NotificationsGateway))
    private gateway: NotificationsGateway
  ) {}

  /**
   * Resolve recipients for a domain event based on society routing rules,
   * governance assignments, resolver leave, vacancy fallbacks, actor exclusion,
   * and user notification preferences.
   */
  async resolveRecipients(
    event: DomainEvent,
    dbClient?: PoolClient
  ): Promise<ResolvedRecipient[]> {
    if (!dbClient) {
      return withTenantContext(event.society_id, null, true, async (_txDb, client) => {
        return this.resolveRecipients(event, client);
      });
    }

    const qClient = dbClient;

    // 1. Fetch active routing rules for this society and event type
    const rulesRes = await qClient.query(
      `SELECT * FROM notification_routing_rule
       WHERE society_id = $1 AND event_type = $2 AND enabled = true;`,
      [event.society_id, event.type]
    );

    if (rulesRes.rows.length === 0) {
      return [];
    }

    const candidateMap = new Map<string, ResolvedRecipient>();

    for (const rule of rulesRes.rows) {
      const mode: NotificationRoutingMode = rule.mode;
      if (mode === 'OFF') continue;

      // Case A: Rule routes by governance_level
      if (rule.governance_level !== null && rule.governance_level !== undefined) {
        const assignedUser = await this.resolveGovernanceResolver(
          event.society_id,
          Number(rule.governance_level),
          qClient
        );

        if (assignedUser) {
          this.addCandidate(candidateMap, {
            userId: assignedUser.id,
            role: assignedUser.role,
            governanceLevel: rule.governance_level,
            mode,
            language: assignedUser.language === 'hi' ? 'hi' : 'en',
          });
        }
      }

      // Case B: Rule routes by recipient_role
      if (rule.recipient_role) {
        if (rule.recipient_role === 'RESIDENT') {
          // If broadcast to all residents in society (e.g. fire/disaster SOS)
          if (event.payload?.broadcast_all_residents) {
            const allRes = await qClient.query(
              `SELECT id, role, language FROM app_user
               WHERE society_id = $1 AND role = 'RESIDENT' AND status = 'ACTIVE';`,
              [event.society_id]
            );
            for (const u of allRes.rows) {
              this.addCandidate(candidateMap, {
                userId: u.id,
                role: u.role,
                mode,
                language: u.language === 'hi' ? 'hi' : 'en',
              });
            }
          } else {
            // Targeted resident: target_user_id, resident_user_id, or filer_user_id
            const targetUserId =
              event.payload?.target_user_id ||
              event.payload?.resident_user_id ||
              event.payload?.filer_user_id;

            if (targetUserId && !event.anonymous) {
              const userRes = await qClient.query(
                `SELECT id, role, language FROM app_user WHERE id = $1 AND status = 'ACTIVE';`,
                [targetUserId]
              );
              if (userRes.rows.length > 0) {
                const u = userRes.rows[0];
                this.addCandidate(candidateMap, {
                  userId: u.id,
                  role: u.role,
                  mode,
                  language: u.language === 'hi' ? 'hi' : 'en',
                });
              }
            } else if (event.payload?.flat_id) {
              // Find residents of flat
              const flatRes = await qClient.query(
                `SELECT id, role, language FROM app_user
                 WHERE society_id = $1 AND flat_id = $2 AND role = 'RESIDENT' AND status = 'ACTIVE';`,
                [event.society_id, event.payload.flat_id]
              );
              for (const u of flatRes.rows) {
                this.addCandidate(candidateMap, {
                  userId: u.id,
                  role: u.role,
                  mode,
                  language: u.language === 'hi' ? 'hi' : 'en',
                });
              }
            }
          }
        } else if (rule.recipient_role === 'VENDOR') {
          const vendorUserId = event.payload?.vendor_user_id;
          if (vendorUserId) {
            const userRes = await qClient.query(
              `SELECT id, role, language FROM app_user WHERE id = $1 AND status = 'ACTIVE';`,
              [vendorUserId]
            );
            if (userRes.rows.length > 0) {
              const u = userRes.rows[0];
              this.addCandidate(candidateMap, {
                userId: u.id,
                role: u.role,
                mode,
                language: u.language === 'hi' ? 'hi' : 'en',
              });
            }
          } else {
            const vendorUsers = await qClient.query(
              `SELECT id, role, language FROM app_user
               WHERE society_id = $1 AND role = 'VENDOR' AND status = 'ACTIVE';`,
              [event.society_id]
            );
            for (const u of vendorUsers.rows) {
              this.addCandidate(candidateMap, {
                userId: u.id,
                role: u.role,
                mode,
                language: u.language === 'hi' ? 'hi' : 'en',
              });
            }
          }
        } else {
          // Other roles (e.g. SECRETARY, CHAIRMAN, COMMITTEE, GUARD, ADMIN)
          const roleMatchSql =
            rule.recipient_role === 'COMMITTEE'
              ? `role IN ('COMMITTEE', 'TREASURER')`
              : rule.recipient_role === 'ADMIN'
              ? `role IN ('ADMIN', 'SUPER_ADMIN')`
              : `role = $2`;

          const params =
            rule.recipient_role === 'COMMITTEE' || rule.recipient_role === 'ADMIN'
              ? [event.society_id]
              : [event.society_id, rule.recipient_role];

          const roleUsersRes = await qClient.query(
            `SELECT id, role, language FROM app_user
             WHERE society_id = $1 AND ${roleMatchSql} AND status = 'ACTIVE';`,
            params
          );
          for (const u of roleUsersRes.rows) {
            this.addCandidate(candidateMap, {
              userId: u.id,
              role: u.role,
              mode,
              language: u.language === 'hi' ? 'hi' : 'en',
            });
          }
        }
      }
    }

    // ==========================================
    // DYNAMIC SOCIETY ROUTING LAYER LOGIC
    // ==========================================
    if (event.type === GrievanceEventTypes.ESCALATED) {
      // Escalation events route by event's to_level and from_level:
      // when a complaint reaches Level 2, 3 or 4:
      // - holder of THAT level gets ACTION
      // - previous level gets ALERT
      // - levels above get FYI
      // - Governing Body at Level 4 is final
      const toLevel = Number(event.payload?.to_level ?? event.payload?.toLevel ?? event.payload?.current_level ?? 2);
      const fromLevel = Number(event.payload?.from_level ?? event.payload?.fromLevel ?? (toLevel > 1 ? toLevel - 1 : 1));

      // 1. Holder of THAT level gets ACTION
      const toUser = await this.resolveGovernanceResolver(event.society_id, toLevel, qClient);
      if (toUser) {
        this.addCandidate(candidateMap, {
          userId: toUser.id,
          role: toUser.role,
          governanceLevel: toLevel,
          mode: 'ACTION',
          language: toUser.language === 'hi' ? 'hi' : 'en',
        });
      }

      // 2. Previous level gets ALERT
      if (fromLevel && fromLevel !== toLevel) {
        const fromUser = await this.resolveGovernanceResolver(event.society_id, fromLevel, qClient);
        if (fromUser) {
          this.addCandidate(candidateMap, {
            userId: fromUser.id,
            role: fromUser.role,
            governanceLevel: fromLevel,
            mode: 'ALERT',
            language: fromUser.language === 'hi' ? 'hi' : 'en',
          });
        }
      }

      // 3. Levels above toLevel get FYI (Governing Body at Level 4 is final)
      for (let higherLvl = toLevel + 1; higherLvl <= 4; higherLvl++) {
        const higherUser = await this.resolveGovernanceResolver(event.society_id, higherLvl, qClient);
        if (higherUser) {
          this.addCandidate(candidateMap, {
            userId: higherUser.id,
            role: higherUser.role,
            governanceLevel: higherLvl,
            mode: 'FYI',
            language: higherUser.language === 'hi' ? 'hi' : 'en',
          });
        }
      }
    } else if (event.type === GrievanceEventTypes.OVERDUE) {
      // OVERDUE: ALERT to current level and next level up
      const currentLevel = Number(event.payload?.current_level ?? event.payload?.currentLevel ?? 1);
      const nextLevel = Math.min(4, currentLevel + 1);

      const currentResolver = await this.resolveGovernanceResolver(event.society_id, currentLevel, qClient);
      if (currentResolver) {
        this.addCandidate(candidateMap, {
          userId: currentResolver.id,
          role: currentResolver.role,
          governanceLevel: currentLevel,
          mode: 'ALERT',
          language: currentResolver.language === 'hi' ? 'hi' : 'en',
        });
      }

      if (nextLevel > currentLevel) {
        const nextResolver = await this.resolveGovernanceResolver(event.society_id, nextLevel, qClient);
        if (nextResolver) {
          this.addCandidate(candidateMap, {
            userId: nextResolver.id,
            role: nextResolver.role,
            governanceLevel: nextLevel,
            mode: 'ALERT',
            language: nextResolver.language === 'hi' ? 'hi' : 'en',
          });
        }
      }
    } else if (event.type === GrievanceEventTypes.EMERGENCY) {
      // GRIEVANCE_EMERGENCY and urgent: ALERT to Secretary (L1), Committee (L2), Chairman (L3), FYI to Governing Body (L4)
      for (const lvl of [1, 2, 3]) {
        const resolver = await this.resolveGovernanceResolver(event.society_id, lvl, qClient);
        if (resolver) {
          this.addCandidate(candidateMap, {
            userId: resolver.id,
            role: resolver.role,
            governanceLevel: lvl,
            mode: 'ALERT',
            language: resolver.language === 'hi' ? 'hi' : 'en',
          });
        }
      }
      const gbResolver = await this.resolveGovernanceResolver(event.society_id, 4, qClient);
      if (gbResolver) {
        this.addCandidate(candidateMap, {
          userId: gbResolver.id,
          role: gbResolver.role,
          governanceLevel: 4,
          mode: 'FYI',
          language: gbResolver.language === 'hi' ? 'hi' : 'en',
        });
      }
    }

    if (
      event.type === GrievanceEventTypes.SUBMITTED ||
      event.type === GrievanceEventTypes.RESOLVED ||
      event.type === GrievanceEventTypes.STATUS_CHANGED
    ) {
      // Add FYI feed rows for Committee (L2), Chairman (L3) and Governing Body (L4) (feed only, no pop-up)
      for (const lvl of [2, 3, 4]) {
        const resolver = await this.resolveGovernanceResolver(event.society_id, lvl, qClient);
        if (resolver) {
          this.addCandidate(candidateMap, {
            userId: resolver.id,
            role: resolver.role,
            governanceLevel: lvl,
            mode: 'FYI',
            language: resolver.language === 'hi' ? 'hi' : 'en',
          });
        }
      }
    }

    // 2. Exclude the actor (actor must NOT be notified of their own action)
    if (event.actor_user_id) {
      candidateMap.delete(event.actor_user_id);
    }

    if (candidateMap.size === 0) {
      return [];
    }

    // 3. Filter by User Notification Preferences (user_notification_pref)
    const userIds = Array.from(candidateMap.keys());
    const prefsRes = await qClient.query(
      `SELECT user_id, mute FROM user_notification_pref
       WHERE society_id = $1 AND event_type = $2 AND user_id = ANY($3::uuid[]);`,
      [event.society_id, event.type, userIds]
    );

    const mutedUserSet = new Set<string>();
    for (const p of prefsRes.rows) {
      if (p.mute === true) {
        mutedUserSet.add(p.user_id);
      }
    }

    const finalRecipients: ResolvedRecipient[] = [];
    for (const [userId, candidate] of candidateMap.entries()) {
      if (mutedUserSet.has(userId)) {
        // Mute rule: ONLY applies to FYI mode!
        // ALERT and ACTION CANNOT be muted!
        if (candidate.mode === 'FYI') {
          continue; // Muted
        }
      }
      finalRecipients.push(candidate);
    }

    return finalRecipients;
  }

  /**
   * Resolves an active, non-leave resolver for a governance level.
   * If assigned person is on leave or the level is vacant, falls back to level + 1,
   * and ultimately falls back to society Admin/Secretary if needed.
   */
  async resolveGovernanceResolver(
    societyId: string,
    level: number,
    client?: any
  ): Promise<{ id: string; role: string; language: string; full_name?: string } | null> {
    const qClient = client || pool;
    const maxLevel = 4;

    for (let currentLvl = level; currentLvl <= maxLevel; currentLvl++) {
      // Find assignments at current level, prioritizing primary
      const assignRes = await qClient.query(
        `SELECT ga.user_id, ga.is_primary, u.id, u.role, u.language, u.full_name
         FROM governance_assignment ga
         JOIN app_user u ON u.id = ga.user_id
         WHERE ga.society_id = $1
           AND ga.level = $2
           AND ga.active_from <= NOW()
           AND (ga.active_to IS NULL OR ga.active_to >= NOW())
           AND u.status = 'ACTIVE'
         ORDER BY ga.is_primary DESC, ga.created_at ASC;`,
        [societyId, currentLvl]
      );

      if (assignRes.rows.length > 0) {
        // Check leave status for candidates
        for (const row of assignRes.rows) {
          const leaveRes = await qClient.query(
            `SELECT id FROM resolver_leave
             WHERE society_id = $1 AND user_id = $2
               AND from_at <= NOW() AND to_at >= NOW();`,
            [societyId, row.user_id]
          );

          if (leaveRes.rows.length === 0) {
            // Resolver is present and not on leave!
            return {
              id: row.id,
              role: row.role,
              language: row.language,
              full_name: row.full_name,
            };
          }
        }
      } else {
        // Direct role lookup if no governance_assignment row exists
        const roleMatchSql =
          currentLvl === 1 ? `role = 'SECRETARY'` :
          currentLvl === 2 ? `role IN ('COMMITTEE', 'TREASURER')` :
          currentLvl === 3 ? `role = 'CHAIRMAN'` :
          `role = 'GOVERNING_BODY'`;

        const roleUserRes = await qClient.query(
          `SELECT id, role, language, full_name FROM app_user
           WHERE society_id = $1 AND ${roleMatchSql} AND status = 'ACTIVE'
           ORDER BY created_at ASC;`,
          [societyId]
        );

        for (const row of roleUserRes.rows) {
          const leaveRes = await qClient.query(
            `SELECT id FROM resolver_leave
             WHERE society_id = $1 AND user_id = $2
               AND from_at <= NOW() AND to_at >= NOW();`,
            [societyId, row.id]
          );
          if (leaveRes.rows.length === 0) {
            return {
              id: row.id,
              role: row.role,
              language: row.language,
              full_name: row.full_name,
            };
          }
        }
      }
      // If all candidates at currentLvl are on leave or none assigned, loop falls back to currentLvl + 1
    }

    // Ultimate fallback if all levels 1-4 are vacant or on leave: Society Secretary or Admin
    const fallbackRes = await qClient.query(
      `SELECT id, role, language, full_name FROM app_user
       WHERE society_id = $1 AND role IN ('SECRETARY', 'ADMIN') AND status = 'ACTIVE'
       ORDER BY role = 'SECRETARY' DESC, created_at ASC
       LIMIT 1;`,
      [societyId]
    );

    if (fallbackRes.rows.length > 0) {
      return fallbackRes.rows[0];
    }

    return null;
  }

  /**
   * Helper to merge candidate recipients with highest urgency mode:
   * ALERT > ACTION > FYI > SUMMARY
   */
  private addCandidate(
    map: Map<string, ResolvedRecipient>,
    candidate: ResolvedRecipient
  ) {
    const existing = map.get(candidate.userId);
    if (!existing) {
      map.set(candidate.userId, candidate);
      return;
    }

    const urgencyRank: Record<NotificationRoutingMode, number> = {
      ALERT: 4,
      ACTION: 3,
      FYI: 2,
      SUMMARY: 1,
      OFF: 0,
    };

    if (urgencyRank[candidate.mode] > urgencyRank[existing.mode]) {
      existing.mode = candidate.mode;
    }
  }

  /**
   * Bilingual message renderer for English and Hindi
   */
  renderMessage(
    eventType: string,
    params: Record<string, any>,
    lang: 'en' | 'hi'
  ): { title: string; message: string } {
    const ticket = params.ticket_number || params.public_id || 'TICKET';
    const title = params.title || 'Grievance';
    const status = params.status || '';

    const templates: Record<
      string,
      { en: { title: string; message: string }; hi: { title: string; message: string } }
    > = {
      [GrievanceEventTypes.SUBMITTED]: {
        en: {
          title: `New Grievance Submitted: ${ticket}`,
          message: `A new grievance "${title}" has been submitted and requires review.`,
        },
        hi: {
          title: `नई शिकायत दर्ज: ${ticket}`,
          message: `एक नई शिकायत "${title}" दर्ज की गई है और समीक्षा की आवश्यकता है।`,
        },
      },
      [GrievanceEventTypes.EMERGENCY]: {
        en: {
          title: `🚨 CRITICAL EMERGENCY: ${ticket}`,
          message: `URGENT attention required for emergency grievance "${title}".`,
        },
        hi: {
          title: `🚨 आपातकालीन सूचना: ${ticket}`,
          message: `आपातकालीन शिकायत "${title}" पर तत्काल कार्रवाई की आवश्यकता है।`,
        },
      },
      [GrievanceEventTypes.ACKNOWLEDGED]: {
        en: {
          title: `Grievance Acknowledged: ${ticket}`,
          message: `Resolver acknowledged "${title}" and began investigation.`,
        },
        hi: {
          title: `शिकायत स्वीकार की गई: ${ticket}`,
          message: `निवारक ने "${title}" स्वीकार कर जांच शुरू कर दी है।`,
        },
      },
      [GrievanceEventTypes.STATUS_CHANGED]: {
        en: {
          title: `Status Update: ${ticket}`,
          message: `Grievance "${title}" status changed to ${status}.`,
        },
        hi: {
          title: `स्थिति अपडेट: ${ticket}`,
          message: `शिकायत "${title}" की स्थिति बदलकर ${status} हो गई है।`,
        },
      },
      [GrievanceEventTypes.ESCALATED]: {
        en: {
          title: `⚠️ Escalation Alert: ${ticket}`,
          message: `Grievance "${title}" was escalated due to SLA breach or manual trigger.`,
        },
        hi: {
          title: `⚠️ शिकायत अग्रेषित (एस्केलेट): ${ticket}`,
          message: `शिकायत "${title}" एसएलए उल्लंघन या मैन्युअल ट्रिगर के कारण अग्रेषित की गई।`,
        },
      },
      [GrievanceEventTypes.OVERDUE]: {
        en: {
          title: `⏰ SLA Breached: ${ticket}`,
          message: `Grievance "${title}" is overdue and requires immediate intervention.`,
        },
        hi: {
          title: `⏰ एसएलए समय सीमा समाप्त: ${ticket}`,
          message: `शिकायत "${title}" समय सीमा से अधिक हो गई है और तत्काल हस्तक्षेप की आवश्यकता है।`,
        },
      },
      [GrievanceEventTypes.REOPENED]: {
        en: {
          title: `Grievance Reopened: ${ticket}`,
          message: `Resident has reopened resolved grievance "${title}".`,
        },
        hi: {
          title: `शिकायत पुनः खोली गई: ${ticket}`,
          message: `निवासी ने हल की गई शिकायत "${title}" को पुनः खोल दिया है।`,
        },
      },
      [GrievanceEventTypes.FLAGGED]: {
        en: {
          title: `Grievance Flagged: ${ticket}`,
          message: `Grievance "${title}" was flagged for committee review.`,
        },
        hi: {
          title: `शिकायत चिह्नित की गई: ${ticket}`,
          message: `शिकायत "${title}" समिति की समीक्षा के लिए चिह्नित की गई है।`,
        },
      },
      [GrievanceEventTypes.RATED_LOW]: {
        en: {
          title: `Low Satisfaction Rating: ${ticket}`,
          message: `Resident rated grievance "${title}" with ${params.stars || 1} star(s). Review required.`,
        },
        hi: {
          title: `असंतोषजनक रेटिंग: ${ticket}`,
          message: `निवासी ने शिकायत "${title}" को ${params.stars || 1} स्टार रेटिंग दी। समीक्षा आवश्यक है।`,
        },
      },
      [GrievanceEventTypes.RESOLVED]: {
        en: {
          title: `Grievance Resolved: ${ticket}`,
          message: `Grievance "${title}" has been marked resolved. Please verify and provide feedback.`,
        },
        hi: {
          title: `शिकायत का समाधान: ${ticket}`,
          message: `शिकायत "${title}" का समाधान कर दिया गया है। कृपया पुष्टि करें और रेटिंग दें।`,
        },
      },

      // ─── Visitors & Walk-Ins ──────────────────────────────────────────────
      [VisitorEventTypes.PASS_CREATED]: {
        en: {
          title: `Visitor Pass Created: ${params.pass_code || ''}`,
          message: `Visitor pass issued for Flat ${params.flat_number || ''}.`,
        },
        hi: {
          title: `आगंतुक पास बनाया गया: ${params.pass_code || ''}`,
          message: `फ्लैट ${params.flat_number || ''} के लिए आगंतुक पास जारी किया गया।`,
        },
      },
      [VisitorEventTypes.WALKIN_REQUESTED]: {
        en: {
          title: `Walk-in Approval Requested`,
          message: `Visitor waiting at gate for Flat ${params.flat_number || ''}. Please approve entry.`,
        },
        hi: {
          title: `प्रवेश अनुमति का अनुरोध`,
          message: `फ्लैट ${params.flat_number || ''} के लिए मुख्य द्वार पर आगंतुक प्रतीक्षा कर रहा है।`,
        },
      },
      [VisitorEventTypes.BLOCKLIST_ATTEMPT]: {
        en: {
          title: `🚨 SECURITY ALERT: Blocklist Attempt`,
          message: `Blocklisted visitor attempted entry for Flat ${params.flat_number || ''}. Gate denied entry.`,
        },
        hi: {
          title: `🚨 सुरक्षा चेतावनी: काली सूची में दर्ज व्यक्ति द्वारा प्रयास`,
          message: `काली सूची में दर्ज व्यक्ति ने प्रवेश का प्रयास किया। मुख्य द्वार पर रोक दिया गया।`,
        },
      },
      [VisitorEventTypes.OVERSTAY]: {
        en: {
          title: `⚠️ Visitor Overstay Alert`,
          message: `Visitor for Flat ${params.flat_number || ''} exceeded expected stay duration.`,
        },
        hi: {
          title: `⚠️ आगंतुक अधिक समय तक रुकने की चेतावनी`,
          message: `फ्लैट ${params.flat_number || ''} के आगंतुक का प्रवास समय सीमा से अधिक हो गया है।`,
        },
      },
      [VisitorEventTypes.GUARD_OVERRIDE]: {
        en: {
          title: `🚨 Guard Gate Override Triggered`,
          message: `Security guard manually overrode entry verification for Flat ${params.flat_number || ''}.`,
        },
        hi: {
          title: `🚨 सुरक्षा गार्ड द्वारा मैन्युअल अनुमति`,
          message: `गार्ड ने फ्लैट ${params.flat_number || ''} के लिए मैन्युअल रूप से प्रवेश की अनुमति दी।`,
        },
      },

      // ─── Deliveries ───────────────────────────────────────────────────────
      [DeliveryEventTypes.ARRIVED]: {
        en: {
          title: `Delivery Package Arrived`,
          message: `Parcel arrived at security desk for Flat ${params.flat_number || ''}.`,
        },
        hi: {
          title: `पार्सल प्राप्त हुआ`,
          message: `फ्लैट ${params.flat_number || ''} के लिए सुरक्षा डेस्क पर पार्सल आ गया है।`,
        },
      },
      [DeliveryEventTypes.UNCOLLECTED_OVERDUE]: {
        en: {
          title: `Uncollected Delivery Reminder`,
          message: `Parcel for Flat ${params.flat_number || ''} uncollected at gate for over 24 hours.`,
        },
        hi: {
          title: `पार्सल लेने का अनुस्मारक`,
          message: `फ्लैट ${params.flat_number || ''} का पार्सल 24 घंटे से अधिक समय से गेट पर लंबित है।`,
        },
      },

      // ─── Domestic Staff ───────────────────────────────────────────────────
      [StaffEventTypes.REGISTERED]: {
        en: {
          title: `Domestic Staff Registration Pending`,
          message: `New helper registered. Verification approval needed.`,
        },
        hi: {
          title: `घरेलू सहायक का नया पंजीकरण`,
          message: `नया सहायक पंजीकृत किया गया है। सत्यापन की आवश्यकता है।`,
        },
      },
      [StaffEventTypes.VERIFIED]: {
        en: {
          title: `Domestic Staff Verified`,
          message: `Helper verified and gate entry pass activated.`,
        },
        hi: {
          title: `घरेलू सहायक का सत्यापन पूर्ण`,
          message: `सहायक का सत्यापन हो गया है और गेट पास सक्रिय कर दिया गया है।`,
        },
      },
      [StaffEventTypes.BLOCKED]: {
        en: {
          title: `🚨 Domestic Staff Access Revoked / Blocked`,
          message: `Helper has been blocked from society premises.`,
        },
        hi: {
          title: `🚨 घरेलू सहायक का प्रवेश वर्जित / ब्लॉक`,
          message: `सहायक का सोसायटी परिसर में प्रवेश अवरुद्ध कर दिया गया है।`,
        },
      },

      // ─── Amenity Bookings ─────────────────────────────────────────────────
      [AmenityEventTypes.APPROVAL_NEEDED]: {
        en: {
          title: `Amenity Booking Approval Required`,
          message: `Booking for ${params.amenity_name || 'facility'} requires committee sign-off.`,
        },
        hi: {
          title: `सुविधा बुकिंग हेतु स्वीकृति आवश्यक`,
          message: `${params.amenity_name || 'सुविधा'} की बुकिंग के लिए समिति की स्वीकृति चाहिए।`,
        },
      },
      [AmenityEventTypes.CANCELLED_WITH_FEE]: {
        en: {
          title: `Amenity Booking Cancelled (Fee Applied)`,
          message: `Booking for ${params.amenity_name || 'facility'} cancelled within fee window.`,
        },
        hi: {
          title: `सुविधा बुकिंग रद्द (शुल्क लागू)`,
          message: `${params.amenity_name || 'सुविधा'} की बुकिंग रद्द की गई और शुल्क लागू हुआ।`,
        },
      },
      [AmenityEventTypes.NO_SHOW]: {
        en: {
          title: `Amenity Slot No-Show Recorded`,
          message: `Resident did not check in for reserved slot on ${params.amenity_name || 'facility'}.`,
        },
        hi: {
          title: `आरक्षित स्लॉट पर अनुपस्थिति दर्ज`,
          message: `${params.amenity_name || 'सुविधा'} के आरक्षित स्लॉट पर उपस्थिति दर्ज नहीं हुई।`,
        },
      },

      // ─── Billing ──────────────────────────────────────────────────────────
      [BillingEventTypes.CASH_RECORDED]: {
        en: {
          title: `Cash Payment Receipt: ${params.receipt_no || ''}`,
          message: `Cash collection recorded for Flat ${params.flat_number || ''}.`,
        },
        hi: {
          title: `नकद भुगतान रसीद: ${params.receipt_no || ''}`,
          message: `फ्लैट ${params.flat_number || ''} के लिए नकद भुगतान दर्ज किया गया।`,
        },
      },
      [BillingEventTypes.VOID_TRANSACTION]: {
        en: {
          title: `🚨 Transaction Voided Alert`,
          message: `Ledger entry / payment voided. Audit trail recorded.`,
        },
        hi: {
          title: `🚨 लेन-देन रद्द (शून्य) चेतावनी`,
          message: `बहीखाता प्रविष्टि रद्द कर दी गई है। ऑडिट ट्रेल दर्ज हुआ।`,
        },
      },
      [BillingEventTypes.ADJUSTMENT_REQUESTED]: {
        en: {
          title: `Billing Adjustment / Waiver Request`,
          message: `Fee waiver or adjustment request submitted for Flat ${params.flat_number || ''}.`,
        },
        hi: {
          title: `शुल्क छूट / समायोजन अनुरोध`,
          message: `फ्लैट ${params.flat_number || ''} के लिए शुल्क छूट का अनुरोध प्राप्त हुआ।`,
        },
      },
      [BillingEventTypes.DISPUTE_RAISED]: {
        en: {
          title: `Billing Dispute Raised`,
          message: `Resident raised dispute on invoice for Flat ${params.flat_number || ''}.`,
        },
        hi: {
          title: `बिलिंग विवाद दर्ज`,
          message: `फ्लैट ${params.flat_number || ''} के बिल पर निवासी ने आपत्ति दर्ज की है।`,
        },
      },
      [BillingEventTypes.DAY_CLOSE_VARIANCE]: {
        en: {
          title: `🚨 Cash Drawer Day-Close Variance`,
          message: `Cash reconciliation variance detected at session close.`,
        },
        hi: {
          title: `🚨 नकद समाधान में अंतर दर्ज`,
          message: `दैनिक सत्र समाप्ति पर नकद समाधान में अंतर पाया गया।`,
        },
      },

      // ─── SOS (All Tiers) ──────────────────────────────────────────────────
      [SosEventTypes.TIER1_MEDICAL]: {
        en: {
          title: `🚨 CRITICAL MEDICAL EMERGENCY: Flat ${params.flat_number || ''}`,
          message: `Immediate medical assistance required at Flat ${params.flat_number || ''}.`,
        },
        hi: {
          title: `🚨 आपातकालीन चिकित्सा सहायता: फ्लैट ${params.flat_number || ''}`,
          message: `फ्लैट ${params.flat_number || ''} पर तत्काल चिकित्सा सहायता की आवश्यकता है।`,
        },
      },
      [SosEventTypes.TIER2_FIRE]: {
        en: {
          title: `🚨 CRITICAL FIRE / EVACUATION ALERT`,
          message: `Fire emergency reported at ${params.location || 'Society Premises'}. Please follow safety protocol.`,
        },
        hi: {
          title: `🚨 आग / आपातकालीन चेतावनी`,
          message: `${params.location || 'सोसायटी'} में आग लगने की सूचना है। कृपया सुरक्षा नियमों का पालन करें।`,
        },
      },
      [SosEventTypes.TIER3_SECURITY]: {
        en: {
          title: `🚨 SECURITY & THREAT EMERGENCY`,
          message: `Security threat reported at ${params.location || 'Society Premises'}. Guards dispatch immediately.`,
        },
        hi: {
          title: `🚨 सुरक्षा संकट चेतावनी`,
          message: `${params.location || 'सोसायटी'} पर सुरक्षा संकट की सूचना है। गार्ड तुरंत पहुंचे।`,
        },
      },

      // ─── Guard Operations ─────────────────────────────────────────────────
      [GuardEventTypes.INCIDENT_LOGGED]: {
        en: {
          title: `Gatehouse Security Incident Logged`,
          message: `Security guard logged an incident: "${params.description || 'Incident'}".`,
        },
        hi: {
          title: `सुरक्षा घटना दर्ज`,
          message: `सुरक्षा गार्ड द्वारा घटना दर्ज की गई: "${params.description || 'घटना'}"।`,
        },
      },
      [GuardEventTypes.SHIFT_MISSED_HANDOVER]: {
        en: {
          title: `⚠️ Guard Missed Shift Handover`,
          message: `Guard did not submit end-of-shift handover report on schedule.`,
        },
        hi: {
          title: `⚠️ गार्ड शिफ्ट हैंडओवर में देरी`,
          message: `गार्ड ने निर्धारित समय पर शिफ्ट हैंडओवर रिपोर्ट जमा नहीं की।`,
        },
      },

      // ─── Vendor Tasks ─────────────────────────────────────────────────────
      [VendorEventTypes.TASK_ASSIGNED]: {
        en: {
          title: `New Maintenance Work Order Assigned`,
          message: `Task "${title}" assigned for Flat ${params.flat_number || ''}.`,
        },
        hi: {
          title: `नया मरम्मत कार्य सौंपा गया`,
          message: `फ्लैट ${params.flat_number || ''} के लिए कार्य "${title}" सौंपा गया।`,
        },
      },
      [VendorEventTypes.TASK_NOT_FIXED]: {
        en: {
          title: `⚠️ Vendor Work Order Not Resolved`,
          message: `Task "${title}" rejected or reported not fixed. Review needed.`,
        },
        hi: {
          title: `⚠️ कार्य पूर्ण नहीं हुआ`,
          message: `कार्य "${title}" ठीक नहीं हुआ अथवा अस्वीकृत कर दिया गया है।`,
        },
      },
      [VendorEventTypes.TASK_OVERDUE]: {
        en: {
          title: `⏰ Vendor Work Order Overdue`,
          message: `Task "${title}" breached scheduled deadline.`,
        },
        hi: {
          title: `⏰ कार्य समय सीमा से अधिक`,
          message: `कार्य "${title}" की निर्धारित समय सीमा समाप्त हो गई है।`,
        },
      },

      // ─── Support Messages ─────────────────────────────────────────────────
      [SupportEventTypes.TICKET_CREATED]: {
        en: {
          title: `New Support Ticket: ${params.subject || 'Inquiry'}`,
          message: `Resident submitted support request. Review in admin console.`,
        },
        hi: {
          title: `नया सहायता अनुरोध: ${params.subject || 'पूछताछ'}`,
          message: `निवासी द्वारा सहायता टिकट दर्ज किया गया।`,
        },
      },
      [SupportEventTypes.MESSAGE_RECEIVED]: {
        en: {
          title: `New Message in Support Conversation`,
          message: `New response received on ticket "${params.subject || 'Support'}".`,
        },
        hi: {
          title: `सहायता संदेश प्राप्त हुआ`,
          message: `टिकट "${params.subject || 'सहायता'}" पर नया संदेश आया है।`,
        },
      },

      // ─── Security Events ──────────────────────────────────────────────────
      [SecurityEventTypes.SUPER_ADMIN_NEW_DEVICE]: {
        en: {
          title: `🚨 SUPER ADMIN NEW-DEVICE LOGIN`,
          message: `Super Admin logged in from a new IP/device: ${params.summary || ''}.`,
        },
        hi: {
          title: `🚨 सुपर एडमिन नए उपकरण से लॉगिन`,
          message: `सुपर एडमिन ने नए आईपी/उपकरण से लॉगिन किया: ${params.summary || ''}।`,
        },
      },
      [SecurityEventTypes.BULK_IMPORT]: {
        en: {
          title: `Security Notice: Bulk Data Import`,
          message: `Bulk data import executed for society: ${params.summary || ''}.`,
        },
        hi: {
          title: `सुरक्षा सूचना: थोक डेटा आयात`,
          message: `सोसायटी के लिए थोक डेटा आयात संपन्न हुआ: ${params.summary || ''}।`,
        },
      },
      [SecurityEventTypes.ROLE_CHANGED]: {
        en: {
          title: `Security Notice: User Role Changed`,
          message: `Member permissions elevated or modified: ${params.summary || ''}.`,
        },
        hi: {
          title: `सुरक्षा सूचना: भूमिका में परिवर्तन`,
          message: `सदस्य की अनुमति में बदलाव किया गया: ${params.summary || ''}।`,
        },
      },
      [SecurityEventTypes.IDENTITY_REVEAL]: {
        en: {
          title: `🚨 AUDITED IDENTITY REVEAL EXECUTED`,
          message: `Anonymous identity reveal performed under audit protocol: ${params.summary || ''}.`,
        },
        hi: {
          title: `🚨 ऑडिटेड पहचान प्रकटीकरण संपन्न`,
          message: `ऑडिट प्रोटोकॉल के तहत गोपनीय पहचान का प्रकटीकरण किया गया: ${params.summary || ''}।`,
        },
      },
    };

    const entry = templates[eventType] || {
      en: { title: `Activity: ${ticket}`, message: `New activity on ${title}.` },
      hi: { title: `गतिविधि: ${ticket}`, message: `${title} पर नई गतिविधि दर्ज की गई।` },
    };

    return lang === 'hi' ? entry.hi : entry.en;
  }

  /**
   * Deliver event to resolved recipients idempotently,
   * batching database writes and emitting realtime socket pushes.
   */
  async deliver(event: DomainEvent): Promise<DeliveryResult> {
    let deliveredUsers: string[] = [];
    let skippedDuplicates = 0;
    let finalRecipients: ResolvedRecipient[] = [];

    await withTenantContext(event.society_id, null, true, async (_txDb, client) => {
      const recipients = await this.resolveRecipients(event, client);
      finalRecipients = recipients;

      if (recipients.length === 0) {
        return;
      }

      // 1. Idempotency Check: Insert into activity_notification_delivery
      // ON CONFLICT DO NOTHING ensures each recipient only receives each event once.
      const deliveryInsertPromises = recipients.map((r) =>
        client.query(
          `INSERT INTO activity_notification_delivery (society_id, event_id, recipient_user_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (event_id, recipient_user_id) DO NOTHING
           RETURNING recipient_user_id;`,
          [event.society_id, event.id, r.userId]
        )
      );

      const deliveryResults = await Promise.all(deliveryInsertPromises);
      const insertedRecipientIds = new Set<string>();

      deliveryResults.forEach((res) => {
        if (res.rows.length > 0) {
          insertedRecipientIds.add(res.rows[0].recipient_user_id);
        } else {
          skippedDuplicates++;
        }
      });

      const eligibleRecipients = recipients.filter((r) => insertedRecipientIds.has(r.userId));

      if (eligibleRecipients.length > 0) {
        // 2. Batch Insert into activity_feed_item
        const feedValues: any[] = [];
        const feedPlaceholders: string[] = [];

        eligibleRecipients.forEach((r, idx) => {
          const offset = idx * 8;
          feedPlaceholders.push(
            `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8})`
          );

          const { title, message } = this.renderMessage(event.type, event.payload, r.language);

          let recipientPayload = event.payload;
          if (event.module === 'VISITOR') {
            recipientPayload = filterVisitorPayloadByRole(event.payload, r.role, event.type);
          } else if (event.module === 'DELIVERY') {
            recipientPayload = filterDeliveryPayloadByRole(event.payload, r.role);
          } else if (event.module === 'STAFF') {
            recipientPayload = filterStaffPayloadByRole(event.payload, r.role);
          }

          feedValues.push(
            event.society_id,
            event.id,
            r.userId,
            event.severity,
            r.mode,
            title,
            message,
            JSON.stringify(recipientPayload)
          );
        });

        await client.query(
          `INSERT INTO activity_feed_item (
            society_id, event_id, recipient_user_id, level, mode, title, message, payload
          ) VALUES ${feedPlaceholders.join(', ')}`,
          feedValues
        );

        // 3. Batch Insert into in_app_notification
        // Feed-only check: Committee, Chairman, and Governing Body FYI feed rows for SUBMITTED, RESOLVED, STATUS_CHANGED do NOT generate pop-ups
        const notifEligible = eligibleRecipients.filter((r) => {
          const isFeedOnly = r.mode === 'FYI' && (
            event.type === GrievanceEventTypes.SUBMITTED ||
            event.type === GrievanceEventTypes.RESOLVED ||
            event.type === GrievanceEventTypes.STATUS_CHANGED
          );
          return !isFeedOnly;
        });

        if (notifEligible.length > 0) {
          const notifValues: any[] = [];
          const notifPlaceholders: string[] = [];

          notifEligible.forEach((r, idx) => {
            const offset = idx * 7;
            notifPlaceholders.push(
              `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7})`
            );

            const { title, message } = this.renderMessage(event.type, event.payload, r.language);
            const notifType =
              r.mode === 'ALERT' ? 'ALERT' : r.mode === 'ACTION' ? 'WARNING' : 'INFO';
            const link =
              event.module === 'GRIEVANCE'
                ? `/app/grievances/${event.entity_id}`
                : event.module === 'VISITOR'
                ? '/guard/entry'
                : event.module === 'DELIVERY'
                ? '/app/deliveries'
                : event.module === 'STAFF'
                ? '/admin/staff'
                : event.module === 'AMENITY'
                ? `/app/amenities/${event.entity_id || ''}`
                : event.module === 'BILLING'
                ? '/app/billing'
                : event.module === 'SOS'
                ? '/guard/sos'
                : event.module === 'VENDOR'
                ? `/vendor/tasks/${event.entity_id || ''}`
                : event.module === 'SUPPORT'
                ? `/support/tickets/${event.entity_id || ''}`
                : '/app';

            notifValues.push(
              event.society_id,
              r.userId,
              r.role || null,
              title,
              message,
              notifType,
              link
            );
          });

          await client.query(
            `INSERT INTO in_app_notification (
              society_id, user_id, target_role, title, message, type, link
            ) VALUES ${notifPlaceholders.join(', ')}`,
            notifValues
          );
        }
      }

      deliveredUsers = eligibleRecipients.map((r) => r.userId);
    });

    // 4. Socket.io Real-time Push & Badge Count updates (outside DB transaction)
    if (this.gateway && deliveredUsers.length > 0) {
      for (const r of finalRecipients.filter((rc) => deliveredUsers.includes(rc.userId))) {
        const { title, message } = this.renderMessage(event.type, event.payload, r.language);
        let recipientPayload = event.payload;
        if (event.module === 'VISITOR') {
          recipientPayload = filterVisitorPayloadByRole(event.payload, r.role, event.type);
        } else if (event.module === 'DELIVERY') {
          recipientPayload = filterDeliveryPayloadByRole(event.payload, r.role);
        } else if (event.module === 'STAFF') {
          recipientPayload = filterStaffPayloadByRole(event.payload, r.role);
        }

        const item = {
          eventId: event.id,
          title,
          message,
          mode: r.mode,
          severity: event.severity,
          entityId: event.entity_id,
          payload: recipientPayload,
          timestamp: new Date().toISOString(),
        };

        this.gateway.emitToUser(r.userId, item);

        // Update badge count
        this.getUnreadBadgeCount(r.userId)
          .then((badge) => {
            if (this.gateway?.server) {
              this.gateway.server.to(`user:${r.userId}`).emit('badge.count', { count: badge });
            }
          })
          .catch(() => {});
      }
    }

    return {
      eventId: event.id,
      deliveredCount: deliveredUsers.length,
      skippedDuplicateCount: skippedDuplicates,
      recipients: deliveredUsers,
    };
  }

  /**
   * Helper to compute total unread badge count (feed + in_app_notifications)
   */
  async getUnreadBadgeCount(userId: string): Promise<number> {
    try {
      const res = await pool.query(
        `SELECT (
          (SELECT COUNT(*) FROM activity_feed_item WHERE recipient_user_id = $1 AND read_at IS NULL) +
          (SELECT COUNT(*) FROM in_app_notification WHERE user_id = $1 AND read = false)
        ) as total;`,
        [userId]
      );
      return Number(res.rows[0]?.total || 0);
    } catch {
      return 0;
    }
  }
}
