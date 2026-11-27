import { JwtService } from '@nestjs/jwt';
import { TokenService } from './token.service.js';
import { env } from '../../../shared/environment/env.js';
import { USER_ID } from '../../../tests/mocks/index.js';

const session = {
  userId: USER_ID,
  sessionId: 'session-1',
  refreshTokenId: 'jti-1',
};

const base64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

describe('TokenService', () => {
  let jwtService: JwtService;
  let service: TokenService;

  beforeEach(() => {
    jwtService = new JwtService({});
    service = new TokenService(jwtService);
  });

  it('issues an access and a refresh token that verify back to the session', async () => {
    const { accessToken, refreshToken } = await service.createTokens(session);

    await expect(service.verifyAccessToken(accessToken)).resolves.toEqual({
      sub: USER_ID,
      sid: 'session-1',
    });
    await expect(service.verifyRefreshToken(refreshToken)).resolves.toEqual({
      sub: USER_ID,
      sid: 'session-1',
      jti: 'jti-1',
    });
  });

  it('applies the configured ttl to each token', async () => {
    const { accessToken, refreshToken } = await service.createTokens(session);

    const access = jwtService.decode<{ iat: number; exp: number }>(accessToken);
    const refresh = jwtService.decode<{ iat: number; exp: number }>(
      refreshToken,
    );

    expect(access.exp - access.iat).toBe(env.JWT_ACCESS_TTL);
    expect(refresh.exp - refresh.iat).toBe(env.JWT_REFRESH_TTL);
  });

  it('does not accept an access token as a refresh token and vice versa', async () => {
    const { accessToken, refreshToken } = await service.createTokens(session);

    await expect(service.verifyRefreshToken(accessToken)).resolves.toBeNull();
    await expect(service.verifyAccessToken(refreshToken)).resolves.toBeNull();
  });

  it('rejects a token whose payload was tampered with', async () => {
    const { accessToken } = await service.createTokens(session);
    const [header, , signature] = accessToken.split('.');
    const forged = `${header}.${base64url({ sub: 'attacker', sid: 'session-1' })}.${signature}`;

    await expect(service.verifyAccessToken(forged)).resolves.toBeNull();
  });

  it('rejects an expired token', async () => {
    const expired = await jwtService.signAsync(
      { sid: 'session-1', exp: Math.floor(Date.now() / 1000) - 60 },
      { subject: USER_ID, secret: env.JWT_ACCESS_SECRET },
    );

    await expect(service.verifyAccessToken(expired)).resolves.toBeNull();
  });

  it('rejects a token signed with an algorithm other than HS256', async () => {
    const token = await jwtService.signAsync(
      { sid: 'session-1' },
      {
        subject: USER_ID,
        secret: env.JWT_ACCESS_SECRET,
        algorithm: 'HS512',
      },
    );

    await expect(service.verifyAccessToken(token)).resolves.toBeNull();
  });

  it('rejects an unsigned token', async () => {
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: USER_ID, sid: 'session-1' })}.`;

    await expect(service.verifyAccessToken(unsigned)).resolves.toBeNull();
  });

  it('rejects tokens without the required claims', async () => {
    const withoutSession = await jwtService.signAsync(
      {},
      { subject: USER_ID, secret: env.JWT_ACCESS_SECRET },
    );
    const withoutJti = await jwtService.signAsync(
      { sid: 'session-1' },
      { subject: USER_ID, secret: env.JWT_REFRESH_SECRET },
    );

    await expect(service.verifyAccessToken(withoutSession)).resolves.toBeNull();
    await expect(service.verifyRefreshToken(withoutJti)).resolves.toBeNull();
  });

  it('returns null for garbage input instead of throwing', async () => {
    await expect(service.verifyAccessToken('not-a-jwt')).resolves.toBeNull();
    await expect(service.verifyRefreshToken('')).resolves.toBeNull();
  });
});
