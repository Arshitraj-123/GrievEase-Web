import { Injectable, NotFoundException, Logger, Inject } from '@nestjs/common';
import { pool } from '../../database/db';
import { AuditService } from '../audit/audit.service';
import {
  CategoryDto,
  AreaTagDto,
  GovernanceAssignmentDto,
  SlaConfigDto,
  ResolverLeaveDto,
  WorkingHoursDayDto,
} from '@grievease/contracts';

export const DEFAULT_SOCIETY_CATEGORIES = [
  { name_en: 'Electricity', name_hi: 'बिजली और आपूर्ति', icon: 'Zap', requires_photo: false, sort: 1 },
  { name_en: 'Water Supply', name_hi: 'पानी की आपूर्ति', icon: 'Droplets', requires_photo: false, sort: 2 },
  { name_en: 'Plumbing and Drainage', name_hi: 'नलसाजी और जल निकासी', icon: 'Wrench', requires_photo: false, sort: 3 },
  { name_en: 'Lift', name_hi: 'लिफ्ट और एलिवेटर', icon: 'ArrowUpDown', requires_photo: false, sort: 4 },
  { name_en: 'Cleanliness and Garbage', name_hi: 'सफाई और कचरा प्रबंधन', icon: 'Trash2', requires_photo: true, sort: 5 },
  { name_en: 'Security and Gate', name_hi: 'सुरक्षा और मुख्य द्वार', icon: 'Shield', requires_photo: false, sort: 6 },
  { name_en: 'Parking', name_hi: 'पार्किंग और वाहन', icon: 'Car', requires_photo: false, sort: 7 },
  { name_en: 'Noise and Nuisance', name_hi: 'शोर और उपद्रव', icon: 'Volume2', requires_photo: false, sort: 8 },
  { name_en: 'Swimming Pool', name_hi: 'स्विमिंग पूल', icon: 'Droplets', requires_photo: false, sort: 9 },
  { name_en: 'Gym', name_hi: 'जिम और फिटनेस', icon: 'Activity', requires_photo: false, sort: 10 },
  { name_en: 'Clubhouse and Party Hall', name_hi: 'क्लबहाउस और पार्टी हॉल', icon: 'Building', requires_photo: false, sort: 11 },
  { name_en: 'Garden and Play Area', name_hi: 'बगीचा और खेल क्षेत्र', icon: 'Sparkles', requires_photo: false, sort: 12 },
  { name_en: 'Pest Control', name_hi: 'कीट नियंत्रण', icon: 'AlertTriangle', requires_photo: true, sort: 13 },
  { name_en: 'Maintenance and Repairs', name_hi: 'रखरखाव और मरम्मत', icon: 'Wrench', requires_photo: true, sort: 14 },
  { name_en: 'Billing and Charges', name_hi: 'बिलिंग और शुल्क', icon: 'FileText', requires_photo: false, sort: 15 },
  { name_en: 'Others', name_hi: 'अन्य समस्याएं', icon: 'HelpCircle', requires_photo: false, sort: 16 },
];

@Injectable()
export class GovernanceService {
  private readonly logger = new Logger(GovernanceService.name);

  constructor(@Inject(AuditService) private auditService: AuditService) {}

  // ==========================================
  // 1. CATEGORIES CRUD
  // ==========================================
  async getCategories(societyId: string, onlyActive: boolean = true) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_society', $1, true)", [societyId]);
      await client.query("SELECT set_config('app.is_super_admin', 'true', true)");

      // Check if society has categories; if missing or less than 16, seed defaults
      const checkRes = await client.query(
        `SELECT COUNT(*) as count FROM category WHERE society_id = $1;`,
        [societyId]
      );
      if (Number(checkRes.rows[0].count) < DEFAULT_SOCIETY_CATEGORIES.length) {
        for (const def of DEFAULT_SOCIETY_CATEGORIES) {
          const exists = await client.query(
            `SELECT id FROM category WHERE society_id = $1 AND name_en = $2;`,
            [societyId, def.name_en]
          );
          if (exists.rows.length === 0) {
            await client.query(
              `INSERT INTO category (society_id, name_en, name_hi, icon, requires_photo, sort, active)
               VALUES ($1, $2, $3, $4, $5, $6, TRUE);`,
              [societyId, def.name_en, def.name_hi, def.icon, def.requires_photo, def.sort]
            );
          }
        }
      }

      const res = await client.query(
        `SELECT * FROM category
         WHERE society_id = $1 ${onlyActive ? 'AND active = true' : ''}
         ORDER BY sort ASC, created_at ASC;`,
        [societyId]
      );
      await client.query('COMMIT');
      return res.rows.map((r) => ({
        ...r,
        nameEn: r.name_en,
        nameHi: r.name_hi,
        requiresPhoto: r.requires_photo,
      }));
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async ensureDefaultCategoriesForSociety(societyId: string) {
    return this.getCategories(societyId, false);
  }

  async saveCategory(societyId: string, dto: CategoryDto, actorId: string, actorRole: string) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_society', $1, true)", [societyId]);
      await client.query("SELECT set_config('app.is_super_admin', 'true', true)");

      const nameEn = dto.nameEn || (dto as any).name_en;
      const nameHi = dto.nameHi || (dto as any).name_hi;
      const requiresPhoto = dto.requiresPhoto ?? (dto as any).requires_photo ?? false;
      const sort = dto.sort ?? 0;
      const active = dto.active ?? true;
      const icon = dto.icon || 'HelpCircle';

      let result: any;
      if (dto.id) {
        const res = await client.query(
          `UPDATE category
           SET name_en = $1, name_hi = $2, icon = $3,
               requires_photo = $4, sort = $5, active = $6
           WHERE id = $7 AND society_id = $8
           RETURNING *;`,
          [nameEn, nameHi, icon, requiresPhoto, sort, active, dto.id, societyId]
        );
        if (res.rows.length === 0) throw new NotFoundException('Category not found');
        result = res.rows[0];
      } else {
        const res = await client.query(
          `INSERT INTO category (society_id, name_en, name_hi, icon, requires_photo, sort, active)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *;`,
          [societyId, nameEn, nameHi, icon, requiresPhoto, sort, active]
        );
        result = res.rows[0];
      }

      await client.query('COMMIT');

      await this.auditService.append({
        societyId,
        actorId,
        actorRole,
        action: dto.id ? 'CATEGORY_UPDATED' : 'CATEGORY_CREATED',
        entityType: 'category',
        entityId: result.id,
        after: result,
      });

      return {
        ...result,
        nameEn: result.name_en,
        nameHi: result.name_hi,
        requiresPhoto: result.requires_photo,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteCategory(societyId: string, id: string, actorId: string, actorRole: string) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_society', $1, true)", [societyId]);
      await client.query("SELECT set_config('app.is_super_admin', 'true', true)");

      const res = await client.query(
        `UPDATE category SET active = FALSE WHERE id = $1 AND society_id = $2 RETURNING *;`,
        [id, societyId]
      );
      if (res.rows.length === 0) throw new NotFoundException('Category not found');

      await client.query('COMMIT');
      await this.auditService.append({
        societyId,
        actorId,
        actorRole,
        action: 'CATEGORY_DELETED',
        entityType: 'category',
        entityId: id,
      });
      return { success: true };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // ==========================================
  // 2. AREA TAGS CRUD
  // ==========================================
  async getAreaTags(societyId: string) {
    const res = await pool.query(
      `SELECT * FROM area_tag WHERE society_id = $1 ORDER BY name ASC;`,
      [societyId]
    );
    return res.rows;
  }

  async saveAreaTag(societyId: string, dto: AreaTagDto, actorId: string, actorRole: string) {
    let result: any;
    if (dto.id) {
      const res = await pool.query(
        `UPDATE area_tag SET name = $1, qr_slug = $2 WHERE id = $3 AND society_id = $4 RETURNING *;`,
        [dto.name, dto.qrSlug.toLowerCase().trim(), dto.id, societyId]
      );
      if (res.rows.length === 0) throw new NotFoundException('Area tag not found');
      result = res.rows[0];
    } else {
      const res = await pool.query(
        `INSERT INTO area_tag (society_id, name, qr_slug)
         VALUES ($1, $2, $3)
         ON CONFLICT (society_id, qr_slug) DO UPDATE SET name = EXCLUDED.name
         RETURNING *;`,
        [societyId, dto.name, dto.qrSlug.toLowerCase().trim()]
      );
      result = res.rows[0];
    }

    await this.auditService.append({
      societyId,
      actorId,
      actorRole,
      action: dto.id ? 'AREA_TAG_UPDATED' : 'AREA_TAG_CREATED',
      entityType: 'area_tag',
      entityId: result.id,
      after: result,
    });

    return result;
  }

  // ==========================================
  // 3. GOVERNANCE CHAIN & ASSIGNMENTS
  // ==========================================
  async getGovernanceChain(societyId: string) {
    // 1. Get 4 levels
    const levelsRes = await pool.query(
      `SELECT * FROM governance_level WHERE society_id = $1 ORDER BY level ASC;`,
      [societyId]
    );

    // 2. Get active assignments
    const assignmentsRes = await pool.query(
      `SELECT ga.*, u.full_name, u.username, u.member_id, u.role
       FROM governance_assignment ga
       JOIN app_user u ON ga.user_id = u.id
       WHERE ga.society_id = $1 AND (ga.active_to IS NULL OR ga.active_to > NOW())
       ORDER BY ga.level ASC, ga.is_primary DESC;`,
      [societyId]
    );

    // Detect vacancies: any level with 0 active assignments
    const activeLevelSet = new Set(assignmentsRes.rows.map((r: any) => r.level));
    const levelsWithVacancy = levelsRes.rows.map((lvl: any) => ({
      ...lvl,
      isVacant: !activeLevelSet.has(lvl.level),
      assignments: assignmentsRes.rows.filter((a: any) => a.level === lvl.level),
    }));

    return {
      levels: levelsWithVacancy,
      hasVacancies: levelsWithVacancy.some((l: any) => l.isVacant),
    };
  }

  async setGovernanceAssignment(
    societyId: string,
    dto: GovernanceAssignmentDto,
    actorId: string,
    actorRole: string
  ) {
    if (dto.isPrimary) {
      // Clear previous primary for this level
      await pool.query(
        `UPDATE governance_assignment
         SET is_primary = false
         WHERE society_id = $1 AND level = $2;`,
        [societyId, dto.level]
      );
    }

    const res = await pool.query(
      `INSERT INTO governance_assignment (society_id, level, user_id, is_primary)
       VALUES ($1, $2, $3, $4)
       RETURNING *;`,
      [societyId, dto.level, dto.userId, dto.isPrimary]
    );

    await this.auditService.append({
      societyId,
      actorId,
      actorRole,
      action: 'GOVERNANCE_ASSIGNMENT_CREATED',
      entityType: 'governance_assignment',
      entityId: res.rows[0].id,
      after: res.rows[0],
    });

    return res.rows[0];
  }

  // ==========================================
  // 4. SLA MATRIX CONFIG
  // ==========================================
  async getSlaConfig(societyId: string) {
    const res = await pool.query(
      `SELECT s.*, c.name_en as category_name
       FROM sla_config s
       LEFT JOIN category c ON s.category_id = c.id
       WHERE s.society_id = $1
       ORDER BY s.priority ASC, s.level ASC;`,
      [societyId]
    );
    return res.rows;
  }

  async updateSlaConfig(societyId: string, dtos: SlaConfigDto[], actorId: string, actorRole: string) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of dtos) {
        await client.query(
          `INSERT INTO sla_config (society_id, category_id, priority, level, hours)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (society_id, category_id, priority, level)
           DO UPDATE SET hours = EXCLUDED.hours, updated_at = NOW();`,
          [societyId, item.categoryId || null, item.priority, item.level, item.hours]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await this.auditService.append({
      societyId,
      actorId,
      actorRole,
      action: 'SLA_CONFIG_UPDATED',
      entityType: 'sla_config',
      entityId: societyId,
      after: { updatedCount: dtos.length },
    });

    return { success: true };
  }

  // ==========================================
  // 5. RESOLVER LEAVE MANAGEMENT
  // ==========================================
  async getResolverLeaves(societyId: string) {
    const res = await pool.query(
      `SELECT rl.*, u.full_name, u.username, u.role
       FROM resolver_leave rl
       JOIN app_user u ON rl.user_id = u.id
       WHERE rl.society_id = $1
       ORDER BY rl.from_at DESC;`,
      [societyId]
    );
    return res.rows;
  }

  async createResolverLeave(
    societyId: string,
    dto: ResolverLeaveDto,
    actorId: string,
    actorRole: string,
    escalationTrigger?: (userId: string, societyId: string) => Promise<void>
  ) {
    const res = await pool.query(
      `INSERT INTO resolver_leave (society_id, user_id, from_at, to_at, reason)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *;`,
      [societyId, dto.userId, dto.fromAt, dto.toAt, dto.reason]
    );

    await this.auditService.append({
      societyId,
      actorId,
      actorRole,
      action: 'RESOLVER_LEAVE_CREATED',
      entityType: 'resolver_leave',
      entityId: res.rows[0].id,
      after: res.rows[0],
    });

    // If leave starts immediately or is active now, trigger immediate escalation of assigned items
    const fromTime = new Date(dto.fromAt).getTime();
    const now = Date.now();
    if (fromTime <= now && escalationTrigger) {
      this.logger.log(`Leave started for resolver ${dto.userId}. Cascading active open grievances.`);
      await escalationTrigger(dto.userId, societyId);
    }

    return res.rows[0];
  }

  async cancelResolverLeave(societyId: string, leaveId: string, actorId: string, actorRole: string) {
    const res = await pool.query(
      `DELETE FROM resolver_leave WHERE id = $1 AND society_id = $2 RETURNING *`,
      [leaveId, societyId]
    );
    if ((res.rowCount ?? 0) === 0) {
      throw new NotFoundException('Resolver leave not found');
    }
    await this.auditService.append({
      societyId,
      actorId,
      actorRole,
      action: 'RESOLVER_LEAVE_CANCELLED',
      entityType: 'resolver_leave',
      entityId: leaveId,
      before: res.rows[0],
    });
    return { success: true };
  }

  // ==========================================
  // 6. WORKING HOURS CONFIG
  // ==========================================
  async getWorkingHours(societyId: string) {
    const res = await pool.query(
      `SELECT * FROM working_hours WHERE society_id = $1 ORDER BY weekday ASC;`,
      [societyId]
    );
    return res.rows;
  }

  async updateWorkingHours(societyId: string, days: WorkingHoursDayDto[], actorId: string, actorRole: string) {
    for (const d of days) {
      await pool.query(
        `INSERT INTO working_hours (society_id, weekday, start_time, end_time, enabled)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (society_id, weekday)
         DO UPDATE SET start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time, enabled = EXCLUDED.enabled;`,
        [societyId, d.weekday, d.startTime, d.endTime, d.enabled]
      );
    }

    await this.auditService.append({
      societyId,
      actorId,
      actorRole,
      action: 'WORKING_HOURS_UPDATED',
      entityType: 'working_hours',
      entityId: societyId,
      after: { days },
    });

    return { success: true };
  }

  // ==========================================
  // 7. SOCIETY SETTINGS (KEY/VALUE)
  // ==========================================
  async getSocietySettings(societyId: string): Promise<Record<string, string>> {
    const res = await pool.query(
      `SELECT key, value FROM society_setting WHERE society_id = $1;`,
      [societyId]
    );
    const map: Record<string, string> = {
      rate_limit_per_24h: '5',
      duplicate_window_days: '7',
      auto_close_hours: '48',
      remind_after_hours: '24',
      warn_before_hours: '12',
      emergency_bypass_to_level: '2',
      chairman_alert_minutes: '30',
      rating_required_before_autoclose: 'false',
      max_evidence: '10',
    };
    for (const r of res.rows) {
      map[r.key] = r.value;
    }
    return map;
  }

  async updateSocietySettings(
    societyId: string,
    settings: Record<string, string | number | boolean>,
    actorId: string,
    actorRole: string
  ) {
    for (const [k, v] of Object.entries(settings)) {
      await pool.query(
        `INSERT INTO society_setting (society_id, key, value)
         VALUES ($1, $2, $3)
         ON CONFLICT (society_id, key)
         DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();`,
        [societyId, k, String(v)]
      );
    }

    await this.auditService.append({
      societyId,
      actorId,
      actorRole,
      action: 'SOCIETY_SETTINGS_UPDATED',
      entityType: 'society_setting',
      entityId: societyId,
      after: settings,
    });

    return { success: true };
  }
}
