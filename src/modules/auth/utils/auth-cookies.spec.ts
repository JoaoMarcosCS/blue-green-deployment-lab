import type { HttpServer } from '@nestjs/common';

const tokens = { accessToken: 'access', refreshToken: 'refresh' };

const makeAdapter = () => ({ setCookie: vi.fn(), clearCookie: vi.fn() });

const loadModule = async (environment: string) => {
  vi.resetModules();
  vi.stubEnv('ENVIRONMENT', environment);
  return await import('./auth-cookies.js');
};

describe('auth cookies', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sets http only, same site strict cookies with ttl in seconds', async () => {
    const cookies = await loadModule('test');
    const { env } = await import('../../../shared/environment/env.js');
    const adapter = makeAdapter();

    cookies.setAuthCookies(adapter as unknown as HttpServer, {}, tokens);

    expect(adapter.setCookie).toHaveBeenCalledWith(
      {},
      'access_token',
      'access',
      {
        httpOnly: true,
        sameSite: 'strict',
        secure: false,
        path: '/',
        maxAge: env.JWT_ACCESS_TTL,
      },
    );
    expect(adapter.setCookie).toHaveBeenCalledWith(
      {},
      'refresh_token',
      'refresh',
      {
        httpOnly: true,
        sameSite: 'strict',
        secure: false,
        path: '/api/v1/auth',
        maxAge: env.JWT_REFRESH_TTL,
      },
    );
  });

  it('marks cookies as secure outside local and test', async () => {
    const cookies = await loadModule('production');
    const adapter = makeAdapter();

    cookies.setAuthCookies(adapter as unknown as HttpServer, {}, tokens);

    for (const [, , , options] of adapter.setCookie.mock.calls) {
      expect(options.secure).toBe(true);
    }
  });

  it('clears both cookies using the same path they were set with', async () => {
    const cookies = await loadModule('test');
    const adapter = makeAdapter();

    cookies.clearAuthCookies(adapter as unknown as HttpServer, {});

    expect(adapter.clearCookie).toHaveBeenCalledWith(
      {},
      'access_token',
      expect.objectContaining({ path: '/' }),
    );
    expect(adapter.clearCookie).toHaveBeenCalledWith(
      {},
      'refresh_token',
      expect.objectContaining({ path: '/api/v1/auth' }),
    );
  });
});
