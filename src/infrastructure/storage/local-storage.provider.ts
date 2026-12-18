import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import type { StorageService } from './storage.interface.js';

export class LocalStorageProvider implements StorageService {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = resolve(rootDir);
  }

  async put(key: string, data: Buffer): Promise<void> {
    const target = this.resolvePath(key);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
  }

  async get(key: string): Promise<Readable> {
    return createReadStream(this.resolvePath(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolvePath(key), { force: true });
  }

  private resolvePath(key: string): string {
    const normalized = key.replaceAll('\\', '/').replace(/^\/+/, '');
    const target = resolve(this.rootDir, normalized);
    if (target !== this.rootDir && !target.startsWith(`${this.rootDir}${sep}`)) {
      throw new Error('Invalid storage key');
    }
    return target;
  }
}
