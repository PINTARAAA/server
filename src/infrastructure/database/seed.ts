import * as argon2 from 'argon2';
import { eq, or } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { DrizzleDB } from './database.provider.js';
import { Pool } from 'pg';
import { seedMasterData } from './seeds/master-data.js';
import * as schema from './schema/index.js';
import { users } from './schema/index.js';

async function seedAdmin(db: DrizzleDB): Promise<void> {
  const name = process.env.ADMIN_NAME ?? 'Admin';
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase() || undefined;
  const phone = process.env.ADMIN_PHONE?.trim() || undefined;
  const password = process.env.ADMIN_PASSWORD;

  if (!email && !phone) {
    throw new Error('ADMIN_EMAIL atau ADMIN_PHONE harus diisi');
  }
  if (!password) {
    throw new Error('ADMIN_PASSWORD harus diisi');
  }

  const identifierFilter =
    email && phone
      ? or(eq(users.email, email), eq(users.phone, phone))
      : email
        ? eq(users.email, email)
        : eq(users.phone, phone!);

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(identifierFilter)
    .limit(1);

  if (existing.length > 0) {
    console.log('Admin sudah ada, seed admin dilewati.');
    return;
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  await db.insert(users).values({
    name,
    email,
    phone,
    passwordHash,
    role: 'ADMIN',
    status: 'ACTIVE',
  });

  console.log(`Admin "${name}" berhasil dibuat.`);
}

async function seed(): Promise<void> {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  try {
    await seedAdmin(db);
    await seedMasterData(db);
  } finally {
    await pool.end();
  }
}

await seed();
