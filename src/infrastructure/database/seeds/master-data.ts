import { and, eq, isNull } from 'drizzle-orm';
import type { DrizzleDB } from '../database.provider.js';
import {
  educationLevels,
  educationLevelTariffs,
  grades,
  subjectLevels,
  subjects,
} from '../schema/index.js';

const DEFAULT_TARIFF_EFFECTIVE_FROM = '2026-01-01';

const EDUCATION_LEVEL_SEEDS = [
  {
    code: 'TK',
    name: 'Taman Kanak-kanak',
    description:
      'Menumbuhkan rasa ingin tahu dan kesiapan belajar melalui pendampingan yang hangat dan menyenangkan.',
    sortOrder: 1,
  },
  {
    code: 'SD',
    name: 'Sekolah Dasar',
    description:
      'Memperkuat kemampuan membaca, menulis, berhitung, dan kebiasaan belajar yang konsisten.',
    sortOrder: 2,
  },
  {
    code: 'SMP',
    name: 'Sekolah Menengah Pertama',
    description:
      'Membantu anak memahami konsep kunci dan membangun strategi belajar untuk jenjang berikutnya.',
    sortOrder: 3,
  },
  {
    code: 'SMA',
    name: 'Sekolah Menengah Atas',
    description:
      'Memperdalam materi lintas peminatan dengan pendampingan intensif untuk menghadapi ujian.',
    sortOrder: 4,
  },
] as const;

const GRADE_SEEDS: Record<string, string[]> = {
  TK: ['TK A', 'TK B'],
  SD: ['Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6'],
  SMP: ['Kelas 7', 'Kelas 8', 'Kelas 9'],
  SMA: ['Kelas 10', 'Kelas 11', 'Kelas 12'],
};

const SUBJECT_SEEDS = [
  // ==========================================
  // TK - Bidang Pembelajaran Anak Usia Dini
  // ==========================================
  {
    code: 'BAHASA_PRA_LITERASI',
    name: 'Bahasa dan Pra-Literasi',
    levels: ['TK'],
  },
  {
    code: 'NUMERASI_LOGIKA',
    name: 'Numerasi dan Logika',
    levels: ['TK'],
  },
  {
    code: 'SAINS_LINGKUNGAN',
    name: 'Sains dan Lingkungan',
    levels: ['TK'],
  },
  {
    code: 'SENI_KREATIVITAS',
    name: 'Seni dan Kreativitas',
    levels: ['TK'],
  },
  {
    code: 'MOTORIK',
    name: 'Perkembangan Motorik',
    levels: ['TK'],
  },
  {
    code: 'SOSIAL_EMOSIONAL',
    name: 'Sosial Emosional dan Kemandirian',
    levels: ['TK'],
  },
  {
    code: 'NILAI_AGAMA_BUDI_PEKERTI',
    name: 'Nilai Agama dan Budi Pekerti',
    levels: ['TK'],
  },

  // ==========================================
  // SD - Sekolah Dasar
  // ==========================================
  {
    code: 'MATEMATIKA',
    name: 'Matematika',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'BAHASA_INDONESIA',
    name: 'Bahasa Indonesia',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'BAHASA_INGGRIS',
    name: 'Bahasa Inggris',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'IPAS',
    name: 'Ilmu Pengetahuan Alam dan Sosial',
    levels: ['SD'],
  },

  // ==========================================
  // SMP - Sekolah Menengah Pertama
  // ==========================================
  {
    code: 'IPA',
    name: 'Ilmu Pengetahuan Alam',
    levels: ['SMP'],
  },
  {
    code: 'IPS',
    name: 'Ilmu Pengetahuan Sosial',
    levels: ['SMP'],
  },
  {
    code: 'FISIKA',
    name: 'Fisika',
    levels: ['SMA'],
  },
  {
    code: 'KIMIA',
    name: 'Kimia',
    levels: ['SMA'],
  },
  {
    code: 'BIOLOGI',
    name: 'Biologi',
    levels: ['SMA'],
  },

  // ==========================================
  // SMA - Sekolah Menengah Atas
  // ==========================================
  {
    code: 'SEJARAH',
    name: 'Sejarah',
    levels: ['SMA'],
  },
  {
    code: 'GEOGRAFI',
    name: 'Geografi',
    levels: ['SMA'],
  },
  {
    code: 'EKONOMI',
    name: 'Ekonomi',
    levels: ['SMA'],
  },
  {
    code: 'SOSIOLOGI',
    name: 'Sosiologi',
    levels: ['SMA'],
  },

  // ==========================================
  // Mata Pelajaran Umum
  // ==========================================
  {
    code: 'PENDIDIKAN_PANCASILA',
    name: 'Pendidikan Pancasila',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'INFORMATIKA',
    name: 'Informatika',
    levels: ['SMP', 'SMA'],
  },
  {
    code: 'KODING_AI',
    name: 'Koding dan Kecerdasan Artifisial',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'SENI_BUDAYA',
    name: 'Seni Budaya',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'PJOK',
    name: 'Pendidikan Jasmani, Olahraga, dan Kesehatan',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'AGAMA',
    name: 'Pendidikan Agama dan Budi Pekerti',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'PRAKARYA',
    name: 'Prakarya',
    levels: ['SMP', 'SMA'],
  },
  {
    code: 'MUATAN_LOKAL',
    name: 'Muatan Lokal',
    levels: ['SD', 'SMP', 'SMA'],
  },
  {
    code: 'BAHASA_DAERAH',
    name: 'Bahasa Daerah',
    levels: ['SD', 'SMP', 'SMA'],
  },
] as const;

const TARIFF_SEEDS: Record<
  string,
  { pricePerSession: number; tutorFee: number }
> = {
  TK: { pricePerSession: 35000, tutorFee: 25000 },
  SD: { pricePerSession: 35000, tutorFee: 25000 },
  SMP: { pricePerSession: 40000, tutorFee: 30000 },
  SMA: { pricePerSession: 50000, tutorFee: 40000 },
};

const SESSION_DURATION_MINUTES = 90;

function resolveEffectiveFrom(): string {
  const value =
    process.env.SEED_TARIFF_EFFECTIVE_FROM?.trim() ||
    DEFAULT_TARIFF_EFFECTIVE_FROM;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('SEED_TARIFF_EFFECTIVE_FROM harus berformat YYYY-MM-DD');
  }
  return value;
}

export async function seedMasterData(db: DrizzleDB): Promise<void> {
  const effectiveFrom = resolveEffectiveFrom();

  const result = await db.transaction(async (tx) => {
    const inserted = {
      levels: 0,
      grades: 0,
      subjects: 0,
      subjectLevels: 0,
      tariffs: 0,
    };

    for (const level of EDUCATION_LEVEL_SEEDS) {
      const rows = await tx
        .insert(educationLevels)
        .values({
          code: level.code,
          name: level.name,
          description: level.description,
          sortOrder: level.sortOrder,
        })
        .onConflictDoNothing({ target: educationLevels.code })
        .returning({ id: educationLevels.id });
      inserted.levels += rows.length;

      await tx
        .update(educationLevels)
        .set({ description: level.description, updatedAt: new Date() })
        .where(
          and(
            eq(educationLevels.code, level.code),
            isNull(educationLevels.description),
          ),
        );
    }

    const levelRows = await tx
      .select({ id: educationLevels.id, code: educationLevels.code })
      .from(educationLevels);
    const levelIdByCode = new Map(levelRows.map((row) => [row.code, row.id]));

    for (const level of EDUCATION_LEVEL_SEEDS) {
      const levelId = levelIdByCode.get(level.code);
      if (!levelId) {
        throw new Error(
          `Jenjang ${level.code} gagal dibuat atau tidak ditemukan`,
        );
      }

      const gradeNames = GRADE_SEEDS[level.code] ?? [];
      const existingGrades = await tx
        .select({ name: grades.name })
        .from(grades)
        .where(eq(grades.levelId, levelId));
      const existingGradeNames = new Set(existingGrades.map((row) => row.name));

      const newGrades = gradeNames
        .map((name, index) => ({ levelId, name, sortOrder: index + 1 }))
        .filter((grade) => !existingGradeNames.has(grade.name));

      if (newGrades.length > 0) {
        const rows = await tx
          .insert(grades)
          .values(newGrades)
          .returning({ id: grades.id });
        inserted.grades += rows.length;
      }
    }

    for (const subject of SUBJECT_SEEDS) {
      const rows = await tx
        .insert(subjects)
        .values({ code: subject.code, name: subject.name })
        .onConflictDoNothing({ target: subjects.code })
        .returning({ id: subjects.id });
      inserted.subjects += rows.length;
    }

    const subjectRows = await tx
      .select({ id: subjects.id, code: subjects.code })
      .from(subjects);
    const subjectIdByCode = new Map(
      subjectRows.map((row) => [row.code, row.id]),
    );

    for (const subject of SUBJECT_SEEDS) {
      const subjectId = subjectIdByCode.get(subject.code);
      if (!subjectId) {
        throw new Error(
          `Mata pelajaran ${subject.code} gagal dibuat atau tidak ditemukan`,
        );
      }

      for (const levelCode of subject.levels) {
        const levelId = levelIdByCode.get(levelCode);
        if (!levelId) {
          throw new Error(
            `Jenjang ${levelCode} untuk mapel ${subject.code} tidak ditemukan`,
          );
        }

        const rows = await tx
          .insert(subjectLevels)
          .values({ subjectId, levelId })
          .onConflictDoNothing({
            target: [subjectLevels.subjectId, subjectLevels.levelId],
          })
          .returning({ subjectId: subjectLevels.subjectId });
        inserted.subjectLevels += rows.length;
      }
    }

    for (const level of EDUCATION_LEVEL_SEEDS) {
      const levelId = levelIdByCode.get(level.code)!;
      const tariff = TARIFF_SEEDS[level.code];
      if (!tariff) continue;

      const rows = await tx
        .insert(educationLevelTariffs)
        .values({
          levelId,
          pricePerSession: tariff.pricePerSession,
          tutorFee: tariff.tutorFee,
          sessionDurationMinutes: SESSION_DURATION_MINUTES,
          effectiveFrom,
        })
        .onConflictDoNothing({
          target: [
            educationLevelTariffs.levelId,
            educationLevelTariffs.effectiveFrom,
          ],
        })
        .returning({ id: educationLevelTariffs.id });
      inserted.tariffs += rows.length;
    }

    return inserted;
  });

  console.log(
    `Master data selesai: ${result.levels} jenjang, ${result.grades} kelas, ${result.subjects} mapel, ${result.subjectLevels} relasi mapel-jenjang, ${result.tariffs} tarif baru.`,
  );
}
