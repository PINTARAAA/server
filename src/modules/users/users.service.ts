import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { Readable } from 'node:stream';
import * as argon2 from 'argon2';
import { and, eq, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { PaginatedResult } from '../../common/interfaces/paginated-result.interface.js';
import {
  buildAvatarKey,
  prepareAvatarUpload,
  removeAvatar,
  storeAvatar,
  type AvatarUploadFile,
} from '../../common/upload/avatar.util.js';
import { toPublicUser, type PublicUser } from '../../common/interfaces/public-user.interface.js';
import { executePaginatedList } from '../../common/query/list-query.js';
import {
  CACHE_SERVICE,
  authCacheNamespace,
  type CacheService,
} from '../../infrastructure/cache/index.js';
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
import type { UpdateUserDto } from './dto/update-user.dto.js';

@Injectable()
export class UsersService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(STORAGE) private readonly storage?: StorageService,
    @Optional() @Inject(CACHE_SERVICE) private readonly cache?: CacheService,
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

  async update(id: string, dto: UpdateUserDto): Promise<PublicUser> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      throw new NotFoundException('Akun tidak ditemukan');
    }

    const nextName = dto.name !== undefined ? dto.name : user.name;
    const nextEmail = dto.email !== undefined ? dto.email : user.email;
    const nextPhone = dto.phone !== undefined ? dto.phone : user.phone;
    if (!nextEmail && !nextPhone) {
      throw new BadRequestException('Email atau nomor telepon wajib diisi');
    }

    const identifierConditions: SQL[] = [];
    if (nextEmail) identifierConditions.push(eq(users.email, nextEmail));
    if (nextPhone) identifierConditions.push(eq(users.phone, nextPhone));
    if (identifierConditions.length > 0) {
      const [existing] = await this.db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            ne(users.id, id),
            identifierConditions.length === 1
              ? identifierConditions[0]
              : or(...identifierConditions),
          ),
        )
        .limit(1);
      if (existing) {
        throw new ConflictException('Email atau nomor telepon sudah terdaftar');
      }
    }

    const identityChanged =
      nextEmail !== user.email || nextPhone !== user.phone;
    const now = new Date();
    try {
      const [updated] = await this.db
        .update(users)
        .set({
          name: nextName,
          email: nextEmail,
          phone: nextPhone,
          updatedAt: now,
          ...(identityChanged
            ? { tokenVersion: sql`${users.tokenVersion} + 1` }
            : {}),
        })
        .where(eq(users.id, id))
        .returning();
      if (!updated) {
        throw new NotFoundException('Akun tidak ditemukan');
      }
      if (identityChanged) {
        await this.invalidateAuthCache(id);
      }
      return toPublicUser(updated);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('Email atau nomor telepon sudah terdaftar');
      }
      throw error;
    }
  }

  async uploadAvatar(
    id: string,
    file?: AvatarUploadFile,
  ): Promise<PublicUser> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      throw new NotFoundException('Akun tidak ditemukan');
    }

    const { mimeType, extension } = prepareAvatarUpload(file);
    const avatarKey = buildAvatarKey('avatars', id, extension);
    await storeAvatar(this.storage, avatarKey, file!.buffer, mimeType);

    let updated: typeof users.$inferSelect | undefined;
    try {
      [updated] = await this.db
        .update(users)
        .set({ avatarKey, avatarMimeType: mimeType, updatedAt: new Date() })
        .where(eq(users.id, id))
        .returning();
    } catch (error) {
      await removeAvatar(this.storage, avatarKey);
      throw error;
    }

    if (!updated) {
      await removeAvatar(this.storage, avatarKey);
      throw new NotFoundException('Akun tidak ditemukan');
    }

    if (user.avatarKey && user.avatarKey !== avatarKey) {
      await removeAvatar(this.storage, user.avatarKey);
    }

    return toPublicUser(updated);
  }

  async deleteAvatar(id: string): Promise<PublicUser> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      throw new NotFoundException('Akun tidak ditemukan');
    }

    if (!user.avatarKey) {
      return toPublicUser(user);
    }

    const [updated] = await this.db
      .update(users)
      .set({ avatarKey: null, avatarMimeType: null, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundException('Akun tidak ditemukan');
    }

    await removeAvatar(this.storage, user.avatarKey);
    return toPublicUser(updated);
  }

  async updateStatus(id: string, status: UserStatus): Promise<PublicUser> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      throw new NotFoundException('Akun tidak ditemukan');
    }

    const now = new Date();
    const updated = await this.db.transaction(async (tx) => {
      const [row] = await tx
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

      if (!row) {
        throw new NotFoundException('Akun tidak ditemukan');
      }
      return row;
    });

    await this.invalidateAuthCache(id);
    return toPublicUser(updated);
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

    await this.invalidateAuthCache(id);
    return { message: 'Password akun berhasil direset' };
  }

  private async invalidateAuthCache(userId: string): Promise<void> {
    await this.cache?.invalidateNamespace(authCacheNamespace(userId));
  }
}
