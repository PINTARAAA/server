import type { Readable } from 'node:stream';

export const STORAGE = Symbol('STORAGE');

export interface StorageService {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
}
