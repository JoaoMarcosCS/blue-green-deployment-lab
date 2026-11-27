import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { env } from './shared/environment/env.js';
import { CORS_ORIGINS } from './infra/http/security/cors-origins.js';

export function configureApp(app: NestExpressApplication): void {
  app.set('trust proxy', env.TRUST_PROXY);
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({ origin: CORS_ORIGINS[env.ENVIRONMENT], credentials: true });
}
