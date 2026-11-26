import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { env } from '../../../shared/environment/env.js';
import { createTestApp } from './create-test-app.js';

describe('API behind a reverse proxy (e2e)', () => {
  let app: NestExpressApplication;
  let server: App;
  const previousTrustProxy = env.TRUST_PROXY;

  const login = (clientIp: string) =>
    request(server)
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', clientIp)
      .send({ email: 'maria@email.com', password: 'Wrong@123' });

  beforeAll(async () => {
    env.TRUST_PROXY = 1;
    app = await createTestApp();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
    env.TRUST_PROXY = previousTrustProxy;
  });

  it('rate limits each client ip forwarded by the proxy separately', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await login('198.51.100.1').expect(401);
    }

    await login('198.51.100.1').expect(429);
    await login('198.51.100.2').expect(401);
  });
});
