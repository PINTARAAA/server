import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import type { Pool } from 'pg';
import { DRIZZLE, PG_POOL } from './database.constants.js';
import { drizzleProvider, pgPoolProvider } from './database.provider.js';

@Global()
@Module({
  providers: [pgPoolProvider, drizzleProvider],
  exports: [DRIZZLE, PG_POOL],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
