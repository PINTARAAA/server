import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import type { StorageService } from '../../infrastructure/storage/storage.interface.js';
import {
  detectImageMimeType,
  extensionForImageMimeType,
} from './image-upload.util.js';

export interface AvatarUploadFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

export function avatarUrlFor(
  pathPrefix: string,
  id: string,
  avatarKey: string | null | undefined,
  updatedAt: Date | string,
): string | null {
  if (!avatarKey) {
    return null;
  }
  const version =
    updatedAt instanceof Date
      ? updatedAt.getTime()
      : new Date(updatedAt).getTime();
  return `${pathPrefix}/${id}/avatar?v=${version}`;
}

export function userAvatarUrl(
  id: string,
  avatarKey: string | null | undefined,
  updatedAt: Date | string,
): string | null {
  return avatarUrlFor('/users', id, avatarKey, updatedAt);
}

export function studentAvatarUrl(
  id: string,
  avatarKey: string | null | undefined,
  updatedAt: Date | string,
): string | null {
  return avatarUrlFor('/students', id, avatarKey, updatedAt);
}

export function prepareAvatarUpload(file?: AvatarUploadFile): {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: string;
} {
  if (!file) {
    throw new BadRequestException('Foto profil wajib diunggah');
  }

  const mimeType = detectImageMimeType(file.buffer);
  if (!mimeType) {
    throw new BadRequestException('Format foto harus JPEG, PNG, atau WebP');
  }

  return {
    mimeType,
    extension: extensionForImageMimeType(mimeType),
  };
}

export function buildAvatarKey(
  prefix: string,
  ownerId: string,
  extension: string,
): string {
  return `${prefix}/${ownerId}/${randomUUID()}.${extension}`;
}

export async function storeAvatar(
  storage: StorageService | undefined,
  key: string,
  buffer: Buffer,
  mimeType: string,
): Promise<void> {
  if (!storage) {
    throw new BadRequestException('Penyimpanan foto tidak tersedia');
  }
  await storage.put(key, buffer, mimeType);
}

export async function removeAvatar(
  storage: StorageService | undefined,
  key: string | null | undefined,
): Promise<void> {
  if (!storage || !key) {
    return;
  }
  await storage.delete(key).catch(() => undefined);
}

export async function readAvatar(
  storage: StorageService | undefined,
  avatarKey: string | null | undefined,
  avatarMimeType: string | null | undefined,
  notFoundMessage = 'Foto profil tidak ditemukan',
): Promise<{ stream: Readable; mimeType: string }> {
  if (!storage || !avatarKey || !avatarMimeType) {
    const { NotFoundException } = await import('@nestjs/common');
    throw new NotFoundException(notFoundMessage);
  }

  try {
    const stream = await storage.get(avatarKey);
    return { stream, mimeType: avatarMimeType };
  } catch {
    const { NotFoundException } = await import('@nestjs/common');
    throw new NotFoundException(notFoundMessage);
  }
}
