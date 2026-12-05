import { expect } from 'chai';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { app } from '../../src/app';
import { env } from '../../src/config/env';
import { User } from '../../src/models/User';
import { COOKIE_NAME } from '../../src/utils/token';
import { VALID_TEST_PASSWORD, extractAuthCookie, signupAndLogin } from '../helpers';

describe('E2E: health, error handling, and auth routes', () => {
  describe('GET /api/health and central error handling', () => {
    it('returns 200 ok on /api/health', async () => {
      try {
        const res = await request(app).get('/api/health');
        expect(res.status).to.equal(200);
        expect(res.body).to.deep.equal({ status: 'ok' });
      } catch (error: unknown) {
        throw new Error('Health route test failed', { cause: error });
      }
    });

    it('returns 404 JSON error on unknown route and 400 on malformed JSON', async () => {
      try {
        const notFoundRes = await request(app).get('/api/unknown?access_token=secret');
        expect(notFoundRes.status).to.equal(404);
        expect(notFoundRes.body).to.deep.equal({ status: 'error', message: 'Route not found' });

        const badJsonRes = await request(app)
          .post('/api/auth/login')
          .set('Content-Type', 'application/json')
          .send('{bad-json');
        expect(badJsonRes.status).to.equal(400);
        expect(badJsonRes.body).to.deep.equal({ status: 'error', message: 'Bad Request' });
      } catch (error: unknown) {
        throw new Error('Central error handling test failed', { cause: error });
      }
    });
  });

  describe('POST /api/auth/signup', () => {
    it('creates a user without exposing passwordHash and rejects duplicates', async () => {
      try {
        const res = await request(app).post('/api/auth/signup').send({
          username: 'Mustafa_10',
          email: 'Mustafa@Scratch.Test',
          password: VALID_TEST_PASSWORD,
        });

        expect(res.status).to.equal(201);
        const body = res.body as { status: string; data: { user: Record<string, unknown> } };
        expect(body.status).to.equal('success');
        expect(body.data.user.username).to.equal('Mustafa_10');
        expect(body.data.user.email).to.equal('mustafa@scratch.test');
        expect(body.data.user).to.not.have.property('passwordHash');

        const dupEmail = await request(app).post('/api/auth/signup').send({
          username: 'Another_User',
          email: 'mustafa@scratch.test',
          password: VALID_TEST_PASSWORD,
        });
        expect(dupEmail.status).to.equal(409);

        const dupUsernameCase = await request(app).post('/api/auth/signup').send({
          username: 'mustafa_10',
          email: 'other@scratch.test',
          password: VALID_TEST_PASSWORD,
        });
        expect(dupUsernameCase.status).to.equal(409);
      } catch (error: unknown) {
        throw new Error('Signup duplicate test failed', { cause: error });
      }
    });

    it('rejects weak passwords and extra fields with 400', async () => {
      try {
        const weak = await request(app).post('/api/auth/signup').send({
          username: 'valid_user',
          email: 'weak@scratch.test',
          password: 'weak',
        });
        expect(weak.status).to.equal(400);
        expect((weak.body as { status: string }).status).to.equal('error');

        const extraField = await request(app).post('/api/auth/signup').send({
          username: 'valid_user',
          email: 'extra@scratch.test',
          password: VALID_TEST_PASSWORD,
          isAdmin: true,
        });
        expect(extraField.status).to.equal(400);
      } catch (error: unknown) {
        throw new Error('Signup validation test failed', { cause: error });
      }
    });
  });

  describe('POST /api/auth/login, GET /api/auth/me, and POST /api/auth/logout', () => {
    it('issues HttpOnly SameSite=Lax cookie on login and returns identical 401s for invalid credentials', async () => {
      try {
        await request(app).post('/api/auth/signup').send({
          username: 'login_user',
          email: 'login@scratch.test',
          password: VALID_TEST_PASSWORD,
        });

        const missingBody = await request(app).post('/api/auth/login').send({});
        expect(missingBody.status).to.equal(400);
        expect(missingBody.body).to.deep.equal({
          status: 'error',
          message: 'Enter your email and password',
        });

        const wrongPass = await request(app).post('/api/auth/login').send({
          email: 'login@scratch.test',
          password: 'WrongPassword!123',
        });
        const unknownEmail = await request(app).post('/api/auth/login').send({
          email: 'nobody@scratch.test',
          password: VALID_TEST_PASSWORD,
        });
        expect(wrongPass.status).to.equal(401);
        expect(unknownEmail.status).to.equal(401);
        expect(wrongPass.body).to.deep.equal(unknownEmail.body);

        const nosqlInject = await request(app)
          .post('/api/auth/login')
          .send({
            email: { $ne: null },
            password: { $ne: null },
          });
        expect(nosqlInject.status).to.equal(400);

        const validLogin = await request(app).post('/api/auth/login').send({
          email: 'LOGIN@SCRATCH.TEST',
          password: VALID_TEST_PASSWORD,
        });
        expect(validLogin.status).to.equal(200);
        const setCookies = validLogin.headers['set-cookie'] as unknown as string[];
        const rawCookie = setCookies.find((c) => c.startsWith(`${COOKIE_NAME}=`)) ?? '';
        expect(rawCookie).to.include('HttpOnly');
        expect(rawCookie).to.include('SameSite=Lax');
        expect(rawCookie).to.include('Max-Age=3600');
        expect(rawCookie).to.not.include('Secure');

        const tokenValue = extractAuthCookie(setCookies).split('=')[1] ?? '';
        const decoded = jwt.verify(tokenValue, env.JWT_SECRET, {
          algorithms: ['HS256'],
        }) as jwt.JwtPayload;
        expect(decoded.sub).to.equal(
          (validLogin.body as { data: { user: { id: string } } }).data.user.id,
        );
      } catch (error: unknown) {
        throw new Error('Login route test failed', { cause: error });
      }
    });

    it('handles a damaged stored password hash cleanly with 401', async () => {
      try {
        await User.create({
          username: 'damaged_hash',
          email: 'damaged@scratch.test',
          passwordHash: 'not-a-valid-argon2-hash',
        });

        const res = await request(app).post('/api/auth/login').send({
          email: 'damaged@scratch.test',
          password: VALID_TEST_PASSWORD,
        });
        expect(res.status).to.equal(401);
        expect(res.body).to.deep.equal({ status: 'error', message: 'Invalid email or password' });
      } catch (error: unknown) {
        throw new Error('Damaged hash login test failed', { cause: error });
      }
    });

    it('protects /api/auth/me, rejects deleted users and wrong cookie/header names, and clears cookie on logout', async () => {
      try {
        const session = await signupAndLogin('me_user', 'me@scratch.test');

        const meRes = await request(app).get('/api/auth/me').set('Cookie', session.cookie);
        expect(meRes.status).to.equal(200);
        expect(meRes.headers['cache-control']).to.equal('no-store');
        expect((meRes.body as { data: { user: { email: string } } }).data.user.email).to.equal(
          'me@scratch.test',
        );

        const tokenValue = session.cookie.split('=')[1] ?? '';
        const unauthNoCookie = await request(app).get('/api/auth/me');
        const unauthWrongCookie = await request(app)
          .get('/api/auth/me')
          .set('Cookie', `session=${tokenValue}`);
        const unauthBearer = await request(app)
          .get('/api/auth/me')
          .set('Authorization', `Bearer ${tokenValue}`);
        const unauthTampered = await request(app)
          .get('/api/auth/me')
          .set('Cookie', `${COOKIE_NAME}=${tokenValue}tamper`);

        for (const badRes of [unauthNoCookie, unauthWrongCookie, unauthBearer, unauthTampered]) {
          expect(badRes.status).to.equal(401);
          expect(badRes.body).to.deep.equal({
            status: 'error',
            message: 'Please log in to continue',
          });
        }

        // Deleted user's token must be rejected too
        await User.deleteOne({ _id: session.user.id });
        const deletedUserRes = await request(app).get('/api/auth/me').set('Cookie', session.cookie);
        expect(deletedUserRes.status).to.equal(401);

        // Logout works even without an active session cookie
        const logoutRes = await request(app).post('/api/auth/logout');
        expect(logoutRes.status).to.equal(200);
        expect(logoutRes.body).to.deep.equal({ status: 'success', message: 'Logged out' });
        const clearedCookie = (logoutRes.headers['set-cookie'] as unknown as string[]).join(';');
        expect(clearedCookie).to.include(`${COOKIE_NAME}=;`);
      } catch (error: unknown) {
        throw new Error('Auth /me and /logout test failed', { cause: error });
      }
    });
  });
});
