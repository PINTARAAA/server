import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LocalStorageProvider } from './local-storage.provider.js';
import { S3StorageProvider } from './s3-storage.provider.js';
import { STORAGE, type StorageService } from './storage.interface.js';

@Module({
  providers: [
    {
      provide: STORAGE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): StorageService => {
        const driver = (config.get<string>('STORAGE_DRIVER') ?? 'local')
          .trim()
          .toLowerCase();

        if (driver === 's3') {
          const bucket = config.get<string>('S3_BUCKET');
          const accessKeyId = config.get<string>('S3_ACCESS_KEY_ID');
          const secretAccessKey = config.get<string>('S3_SECRET_ACCESS_KEY');
          if (!bucket || !accessKeyId || !secretAccessKey) {
            throw new Error(
              'S3 storage requires S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY',
            );
          }
          return new S3StorageProvider({
            bucket,
            region: config.get<string>('S3_REGION') ?? 'ap-southeast-1',
            endpoint: config.get<string>('S3_ENDPOINT'),
            accessKeyId,
            secretAccessKey,
            forcePathStyle:
              (config.get<string>('S3_FORCE_PATH_STYLE') ?? 'false')
                .trim()
                .toLowerCase() === 'true',
          });
        }

        if (driver !== 'local') {
          throw new Error(`Unsupported STORAGE_DRIVER: ${driver}`);
        }

        return new LocalStorageProvider(
          config.get<string>('STORAGE_DIR') ?? './storage',
        );
      },
    },
  ],
  exports: [STORAGE],
})
export class StorageModule {}
