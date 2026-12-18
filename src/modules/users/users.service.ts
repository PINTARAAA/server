import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Readable } from 'node:stream';
import * as argon2 from 'argon2';
import { and, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { PaginatedResult } from '../../common/interfaces/paginated-result.interface.js';
import { toPublicUser, type PublicUser } from '../../common/interfaces/public-user.interface.js';
import { executePaginatedList } from '../../common/query/list-query.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  sessions,
  tutorProfiles,
  users,
  type UserStatus,
} from '../../infrastructure/database/schema/index.js';
import { STORAGE, type StorageService } from '../../infrastructure/storage/storage.interface.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { ListUsersQueryDto } from './dto/list-users-query.dto.js';

@Injectable()
export class UsersService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(STORAGE) private readonly storage?: StorageService,
  ) {}

  async create(dto: CreateUserDto): Promise<PublicUser> {
    const email = dto.email?.trim().toLowerCase() || undefined;
    const phone = dto.phone?.trim() || undefined;
    if (!email && !phone) {
      throw new BadRequestException('Email atau nomor telepon wajib diisi');
    }

    const conditions: SQL[] = [];
    if (email) conditions.push(eq(users.email, email));
    if (phone) conditions.push(eq(users.phone, phone));
    const identifierFilter = conditions.length === 1 ? conditions[0] : or(...conditions);

    const [existing] = await this.db.select({ id: users.id }).from(users).where(identifierFilter).limit(1);
    if (existing) {
      throw new ConflictException('Email atau nomor telepon sudah terdaftar');
    }

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });

    try {
      const created = await this.db.transaction(async (tx) => {
        const [account] = await tx
          .insert(users)
          .values({
            name: dto.name.trim(),
            email,
            phone,
            passwordHash,
            role: dto.role,
            status: 'ACTIVE',
          })
          .returning();

        if (!account) {
          throw new BadRequestException('Gagal membuat akun');
        }

        if (dto.role === 'TUTOR') {
          await tx.insert(tutorProfiles).values({ userId: account.id });
        }

        return account;
      });
      return toPublicUser(created);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('Email atau nomor telepon sudah terdaftar');
      }
      throw error;
    }
  }

  async findAll(query: ListUsersQueryDto): Promise<PaginatedResult<PublicUser>> {
    const conditions: SQL[] = [];
    if (query.role) conditions.push(eq(users.role, query.role));
    if (query.status) conditions.push(eq(users.status, query.status));
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const result = await executePaginatedList<typeof users.$inferSelect>({
      db: this.db,
      table: users,
      where,
      query,
      options: {
        search: { term: query.search, columns: [users.name, users.email, users.phone] },
        sort: {
          allowed: {
            name: users.name,
            email: users.email,
            phone: users.phone,
            role: users.role,
            status: users.status,
            createdAt: users.createdAt,
            updatedAt: users.updatedAt,
          },
          default: { column: users.createdAt, direction: 'desc' },
        },
      },
    });

    return {
      ...result,
      data: result.data.map(toPublicUser),
    };
  }

  async findOne(id: string): Promise<PublicUser> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      throw new NotFoundException('Akun tidak ditemukan');
    }
    return toPublicUser(user);
  }

  async getAvatar(id: string): Promise<{ stream: Readable; mimeType: string }> {
    const [row] = await this.db
      .select({
        avatarKey: users.avatarKey,
        avatarMimeType: users.avatarMimeType,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!row) {
      throw new NotFoundException('Akun tidak ditemukan');
    }
    if (!row.avatarKey || !row.avatarMimeType) {
      throw new NotFoundException('Foto profil tidak ditemukan');
    }
    if (!this.storage) {
      throw new NotFoundException('Foto profil tidak ditemukan');
    }

    try {
      const stream = await this.storage.get(row.avatarKey);
      return { stream, mimeType: row.avatarMimeType };
    } catch {
      throw new NotFoundException('Foto profil tidak ditemukan');
    }
  }

  async updateStatus(id: string, status: UserStatus): Promise<PublicUser> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      throw new NotFoundException('Akun tidak ditemukan');
    }

    const now = new Date();
    return this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(users)
        .set({
          status,
          updatedAt: now,
          ...(status === 'SUSPENDED' ? { tokenVersion: sql`${users.tokenVersion} + 1` } : {}),
        })
        .where(eq(users.id, id))
        .returning();

      if (status === 'SUSPENDED') {
        await tx
          .update(sessions)
          .set({ revokedAt: now })
          .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
      }

      if (!updated) {
        throw new NotFoundException('Akun tidak ditemukan');
      }
      return toPublicUser(updated);
    });
  }

  async resetPassword(id: string, newPassword: string): Promise<{ message: string }> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      throw new NotFoundException('Akun tidak ditemukan');
    }

    const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
    const now = new Date();

    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          passwordHash,
          tokenVersion: sql`${users.tokenVersion} + 1`,
          updatedAt: now,
        })
        .where(eq(users.id, id));

      await tx
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)));
    });

    return { message: 'Password akun berhasil direset' };
  }
}
