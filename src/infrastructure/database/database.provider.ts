import type { Provider } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { DRIZZLE, PG_POOL } from './database.constants.js';
import * as schema from './schema/index.js';

export function createDrizzle(pool: Pool) {
  return drizzle(pool, { schema });
}

export type DrizzleDB = ReturnType<typeof createDrizzle>;

export const pgPoolProvider: Provider = {
  provide: PG_POOL,
  useFactory: () => new Pool({ connectionString: process.env.DATABASE_URL }),
};

export const drizzleProvider: Provider = {
  provide: DRIZZLE,
  inject: [PG_POOL],
  useFactory: (pool: Pool): DrizzleDB => createDrizzle(pool),
};
