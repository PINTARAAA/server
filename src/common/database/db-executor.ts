import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';

export type DbExecutor = Pick<
  DrizzleDB,
  'select' | 'insert' | 'update' | 'delete' | 'execute'
>;
