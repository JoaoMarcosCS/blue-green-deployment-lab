import { VersioningType } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { env } from './shared/environment/env.js';
import { CORS_ORIGINS } from './infra/http/security/cors-origins.js';

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({ origin: CORS_ORIGINS[env.ENVIRONMENT], credentials: true });
}
