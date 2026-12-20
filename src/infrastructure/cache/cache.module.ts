import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CACHE_CONFIG, CACHE_SERVICE } from './cache.constants.js';
import { loadCacheConfig } from './cache.config.js';
import { RedisCacheService } from './redis-cache.service.js';

@Global()
@Module({
  providers: [
    {
      provide: CACHE_CONFIG,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => loadCacheConfig(configService),
    },
    RedisCacheService,
    {
      provide: CACHE_SERVICE,
      useExisting: RedisCacheService,
    },
  ],
  exports: [CACHE_SERVICE, RedisCacheService],
})
export class RedisCacheModule {}
