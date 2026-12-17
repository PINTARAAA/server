import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DRIZZLE } from '../../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../../infrastructure/database/database.provider.js';

@Injectable()
export class MasterDataReferencesService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async isTariffReferenced(tariffId: string): Promise<boolean> {
    if (!(await this.tableExists('lesson_sessions'))) {
      return false;
    }

    const rows = await this.executeRows(
      sql`select 1 from lesson_sessions where tariff_id = ${tariffId}::uuid limit 1`,
    );
    return rows.length > 0;
  }

  async isSubjectLevelReferenced(subjectId: string, levelIds: string[]): Promise<boolean> {
    if (levelIds.length === 0) {
      return false;
    }

    const levelList = sql.join(
      levelIds.map((levelId) => sql`${levelId}::uuid`),
      sql`, `,
    );

    if (await this.tableExists('tutor_subjects')) {
      const rows = await this.executeRows(sql`
        select 1
        from tutor_subjects
        where subject_id = ${subjectId}::uuid
          and level_id in (${levelList})
        limit 1
      `);
      if (rows.length > 0) return true;
    }

    if (await this.tableExists('registration_subjects')) {
      const rows = await this.executeRows(sql`
        select 1
        from registration_subjects rs
        join student_registrations sr on sr.id = rs.registration_id
        join students s on s.id = sr.student_id
        join grades g on g.id = s.grade_id
        where rs.subject_id = ${subjectId}::uuid
          and g.level_id in (${levelList})
        limit 1
      `);
      if (rows.length > 0) return true;
    }

    return false;
  }

  private async tableExists(tableName: string): Promise<boolean> {
    const rows = await this.executeRows(
      sql`select to_regclass(${`public.${tableName}`}) as table_name`,
    );
    if (rows.length === 0) return false;

    const row = rows[0] as { table_name?: unknown };
    return row?.table_name !== null && row?.table_name !== undefined;
  }

  private async executeRows(query: ReturnType<typeof sql>): Promise<unknown[]> {
    const result: unknown = await this.db.execute(query);
    if (Array.isArray(result)) {
      return result;
    }
    if (typeof result === 'object' && result !== null && 'rows' in result) {
      const rows = (result as { rows?: unknown }).rows;
      return Array.isArray(rows) ? rows : [];
    }
    return [];
  }
}
