import { expect } from 'chai';
import request from 'supertest';
import { app } from '../src/app';

export interface AuthSession {
  cookie: string;
  user: {
    id: string;
    username: string;
    email: string;
    createdAt: string;
  };
}

export const VALID_TEST_PASSWORD = 'Str0ng!TestPassword9';

export function extractAuthCookie(setCookieHeader: string | string[] | undefined): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const raw = cookies.find((c) => c.startsWith('cohort_token='));
  expect(raw, 'Expected cohort_token Set-Cookie header').to.be.a('string');
  return (raw as string).split(';')[0] ?? '';
}

export async function signupAndLogin(
  username: string,
  email: string,
  password: string = VALID_TEST_PASSWORD,
): Promise<AuthSession> {
  try {
    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({ username, email, password });
    expect(signupRes.status).to.equal(201);

    const loginRes = await request(app).post('/api/auth/login').send({ email, password });
    expect(loginRes.status).to.equal(200);

    const cookie = extractAuthCookie(loginRes.headers['set-cookie']);
    const body = loginRes.body as {
      status: string;
      data: { user: AuthSession['user'] };
    };

    return { cookie, user: body.data.user };
  } catch (error: unknown) {
    throw new Error(`signupAndLogin failed for ${email}`, { cause: error });
  }
}
