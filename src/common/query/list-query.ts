import { BadRequestException } from '@nestjs/common';
import { and, asc, count, desc, ilike, or, type AnyColumn, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import type { PaginatedResult } from '../interfaces/paginated-result.interface.js';

export type SortOrder = 'asc' | 'desc';

export interface ListQueryParams {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: SortOrder;
}

export interface SearchOptions {
  term?: string;
  columns: AnyColumn[];
}

export interface SortOptions {
  allowed: Record<string, AnyColumn>;
  default: { column: AnyColumn; direction: SortOrder };
}

export interface ListQueryOptions {
  search?: SearchOptions;
  sort?: SortOptions;
}

export interface ExecutePaginatedListParams {
  db: DrizzleDB;
  table: PgTable;
  where?: SQL;
  query: ListQueryParams;
  options?: ListQueryOptions;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export function buildSearchCondition(
  term: string | undefined,
  columns: AnyColumn[],
): SQL | undefined {
  const keyword = term?.trim();
  if (!keyword || columns.length === 0) {
    return undefined;
  }

  const pattern = `%${escapeLikePattern(keyword)}%`;
  const conditions = columns.map((column) => ilike(column, pattern));
  return conditions.length === 1 ? conditions[0] : or(...conditions);
}

export function resolveOrderBy(
  sortBy: string | undefined,
  sortOrder: SortOrder | undefined,
  options: SortOptions,
): SQL {
  if (!sortBy) {
    return options.default.direction === 'asc'
      ? asc(options.default.column)
      : desc(options.default.column);
  }

  const column = options.allowed[sortBy];
  if (!column) {
    throw new BadRequestException(
      `sortBy tidak valid. Gunakan salah satu: ${Object.keys(options.allowed).join(', ')}`,
    );
  }

  const direction = sortOrder ?? 'asc';
  return direction === 'asc' ? asc(column) : desc(column);
}

export async function executePaginatedList<TRow>(
  params: ExecutePaginatedListParams,
): Promise<PaginatedResult<TRow>> {
  const { db, table, where, query, options } = params;
  const page = query.page ?? DEFAULT_PAGE;
  const limit = query.limit ?? DEFAULT_LIMIT;

  const searchCondition = options?.search
    ? buildSearchCondition(options.search.term ?? query.search, options.search.columns)
    : undefined;

  const conditions = [where, searchCondition].filter((condition): condition is SQL => condition !== undefined);
  const finalWhere = conditions.length > 0 ? and(...conditions) : undefined;
  const orderBy = options?.sort
    ? resolveOrderBy(query.sortBy, query.sortOrder, options.sort)
    : undefined;

  const baseQuery = db.select().from(table).where(finalWhere);
  const rowsQuery = (orderBy ? baseQuery.orderBy(orderBy) : baseQuery)
    .limit(limit)
    .offset((page - 1) * limit);
  const countQuery = db.select({ total: count() }).from(table).where(finalWhere);

  const [rows, [totalRow]] = await Promise.all([rowsQuery, countQuery]);
  const total = Number(totalRow?.total ?? 0);
  const totalPages = Math.ceil(total / limit);

  return {
    data: rows as TRow[],
    total,
    page,
    limit,
    totalPages,
  };
}
