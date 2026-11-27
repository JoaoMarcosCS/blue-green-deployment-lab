import { Test } from '@nestjs/testing';
import type { TestingModuleBuilder } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../../../app.module.js';
import { configureApp } from '../../../app.setup.js';
import { ICacheProvider } from '../../../infra/cache/cache-interface.provider.js';
import type { RedisCacheProvider } from '../../../infra/cache/redis-cache.provider.js';
import { waitUntilReady } from '../cache.setup.js';

export async function createTestApp(
  customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (
    builder,
  ) => builder,
): Promise<NestExpressApplication> {
  const moduleRef = await customize(
    Test.createTestingModule({ imports: [AppModule] }),
  ).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  configureApp(app);
  await app.init();
  await waitUntilReady(app.get(ICacheProvider) as RedisCacheProvider);

  return app;
}
