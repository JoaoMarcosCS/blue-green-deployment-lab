import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getStorageToken, ThrottlerStorageService } from '@nestjs/throttler';
import type { ThrottlerStorage } from '@nestjs/throttler';
import request from 'supertest';
import type { Response } from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../../app.module.js';
import { configureApp } from '../../../app.setup.js';
import { ICacheProvider } from '../../../infra/cache/cache-interface.provider.js';
import type { RedisCacheProvider } from '../../../infra/cache/redis-cache.provider.js';
import { env } from '../../../shared/environment/env.js';
import { EPriorityTask } from '../../../shared/enums/tasks/task-priority.enum.js';
import { waitUntilReady } from '../cache.setup.js';

const PASSWORD = 'Secret@123';

const getCookie = (response: Response, name: string): string | undefined =>
  (response.headers['set-cookie'] as unknown as string[] | undefined)?.find(
    (cookie) => cookie.startsWith(`${name}=`),
  );

const cookiePair = (cookie: string | undefined): string =>
  (cookie ?? '').split(';')[0];

describe('API (e2e)', () => {
  let app: INestApplication;
  let server: App;
  let throttlerStorage = new ThrottlerStorageService();

  const resettableThrottlerStorage: ThrottlerStorage = {
    increment: (...args) => throttlerStorage.increment(...args),
  };

  const signUp = (email: string, password = PASSWORD) =>
    request(server)
      .post('/api/v1/users')
      .send({ name: 'Maria Silva', email, password });

  const login = (email: string, password = PASSWORD) =>
    request(server).post('/api/v1/auth/login').send({ email, password });

  const signUpAndLogin = async (email: string) => {
    await signUp(email).expect(201);
    const agent = request.agent(server);
    const response = await agent
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(204);
    return { agent, response };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getStorageToken())
      .useValue(resettableThrottlerStorage)
      .compile();

    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    await waitUntilReady(app.get(ICacheProvider) as RedisCacheProvider);

    server = app.getHttpServer();
  });

  beforeEach(() => {
    throttlerStorage.onApplicationShutdown();
    throttlerStorage = new ThrottlerStorageService();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('exposes an unversioned public health check under the api prefix', async () => {
    await request(server)
      .get('/api/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('rejects protected routes without a session', async () => {
    await request(server).get('/api/v1/users/me').expect(401);
    await request(server).get('/api/v1/boards').expect(401);
  });

  it('only serves routes under the versioned prefix', async () => {
    await request(server).post('/users').send({}).expect(404);
    await request(server).post('/api/users').send({}).expect(404);
  });

  describe('sign up', () => {
    it('creates the user without exposing the password', async () => {
      const response = await signUp('Maria@Email.com').expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        name: 'Maria Silva',
        email: 'maria@email.com',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it('rejects a duplicated email regardless of case', async () => {
      await signUp('maria@email.com').expect(201);

      await signUp('MARIA@email.com').expect(409);
    });

    it('rejects a weak password before touching the database', async () => {
      await signUp('maria@email.com', 'password').expect(400);

      await login('maria@email.com', 'password').expect(401);
    });
  });

  describe('authentication', () => {
    it('sets http only session cookies on login', async () => {
      const { response } = await signUpAndLogin('maria@email.com');

      const access = getCookie(response, 'access_token');
      const refresh = getCookie(response, 'refresh_token');

      expect(access).toMatch(/HttpOnly/);
      expect(access).toMatch(/SameSite=Strict/);
      expect(access).toMatch(/Path=\/;/);
      expect(access).toMatch(new RegExp(`Max-Age=${env.JWT_ACCESS_TTL}`));
      expect(refresh).toMatch(/HttpOnly/);
      expect(refresh).toMatch(/Path=\/api\/v1\/auth/);
      expect(refresh).toMatch(new RegExp(`Max-Age=${env.JWT_REFRESH_TTL}`));
    });

    it('answers the same way for a wrong password and an unknown email', async () => {
      await signUp('maria@email.com').expect(201);

      const wrongPassword = await login('maria@email.com', 'Wrong@123');
      const unknownEmail = await login('ghost@email.com');

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body).toEqual(unknownEmail.body);
    });

    it('blocks brute force after five login attempts per minute', async () => {
      for (let attempt = 0; attempt < 5; attempt++) {
        await login('maria@email.com', 'Wrong@123').expect(401);
      }

      await login('maria@email.com', 'Wrong@123').expect(429);
    });

    it('identifies the logged user through the cookie', async () => {
      const { agent } = await signUpAndLogin('maria@email.com');

      const response = await agent.get('/api/v1/users/me').expect(200);

      expect(response.body.email).toBe('maria@email.com');
      expect(response.body).not.toHaveProperty('password');
    });

    it('rotates the refresh token and kills the session when an old one is reused', async () => {
      const { agent, response } = await signUpAndLogin('maria@email.com');
      const stolenRefresh = cookiePair(getCookie(response, 'refresh_token'));

      const rotated = await agent.post('/api/v1/auth/refresh').expect(204);
      expect(cookiePair(getCookie(rotated, 'refresh_token'))).not.toBe(
        stolenRefresh,
      );
      await agent.get('/api/v1/users/me').expect(200);

      await request(server)
        .post('/api/v1/auth/refresh')
        .set('Cookie', stolenRefresh)
        .expect(401);

      await agent.get('/api/v1/users/me').expect(401);
    });

    it('invalidates the session on logout even if the cookie is kept', async () => {
      const { agent, response } = await signUpAndLogin('maria@email.com');
      const accessCookie = cookiePair(getCookie(response, 'access_token'));

      await agent.post('/api/v1/auth/logout').expect(204);

      await request(server)
        .get('/api/v1/users/me')
        .set('Cookie', accessCookie)
        .expect(401);
    });
  });

  describe('boards and tasks', () => {
    it('lets the owner manage a board and its tasks', async () => {
      const { agent } = await signUpAndLogin('maria@email.com');

      const board = await agent
        .post('/api/v1/boards')
        .send({ title: 'Estudos' })
        .expect(201);
      const task = await agent
        .post(`/api/v1/boards/${board.body.id}/tasks`)
        .send({ title: 'Ler sobre blue green', priority: EPriorityTask.HIGH })
        .expect(201);

      const tasks = await agent
        .get(`/api/v1/boards/${board.body.id}/tasks`)
        .expect(200);
      expect(tasks.body.data.map((item: { id: string }) => item.id)).toEqual([
        task.body.id,
      ]);

      await agent.delete(`/api/v1/boards/${board.body.id}`).expect(204);
      await agent.get(`/api/v1/boards/${board.body.id}`).expect(404);
    });

    it('hides boards and tasks from users that do not own them', async () => {
      const owner = await signUpAndLogin('maria@email.com');
      const intruder = await signUpAndLogin('joao@email.com');

      const board = await owner.agent
        .post('/api/v1/boards')
        .send({ title: 'Privado' })
        .expect(201);
      const boardUrl = `/api/v1/boards/${board.body.id}`;

      await intruder.agent.get(boardUrl).expect(404);
      await intruder.agent.get(`${boardUrl}/tasks`).expect(404);
      await intruder.agent
        .post(`${boardUrl}/tasks`)
        .send({ title: 'Invasão', priority: EPriorityTask.LOW })
        .expect(404);
      await intruder.agent.delete(boardUrl).expect(404);

      await owner.agent.get(boardUrl).expect(200);
    });

    it('validates path params and bodies', async () => {
      const { agent } = await signUpAndLogin('maria@email.com');

      await agent.get('/api/v1/boards/not-a-uuid').expect(400);
      await agent.post('/api/v1/boards').send({ title: '' }).expect(400);
    });
  });
});
