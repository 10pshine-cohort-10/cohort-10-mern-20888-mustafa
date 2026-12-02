import { createRequire } from 'node:module';
import { expect } from 'chai';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import sinon from 'sinon';
import request from 'supertest';
import { env } from '../../src/config/env';
import { logger } from '../../src/config/logger';
import { errorHandler } from '../../src/middleware/errorHandler';
import { notFound } from '../../src/middleware/notFound';
import { requireAuth } from '../../src/middleware/requireAuth';
import { User } from '../../src/models/User';
import { AppError } from '../../src/utils/AppError';
import { COOKIE_NAME, signToken } from '../../src/utils/token';

interface MockResponse {
  headersSent: boolean;
  locals: Record<string, unknown>;
  statusCode: number;
  body: unknown;
  status: (code: number) => MockResponse;
  json: (payload: unknown) => MockResponse;
}

function createMockResponse(headersSent = false): MockResponse {
  const res: MockResponse = {
    headersSent,
    locals: {},
    statusCode: 200,
    body: undefined,
    status(code: number): MockResponse {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown): MockResponse {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('Unit: middleware (notFound, errorHandler, requireAuth, rateLimit)', () => {
  describe('notFound', () => {
    it('forwards a 404 AppError to next', () => {
      const next = sinon.spy() as sinon.SinonSpy & NextFunction;
      notFound({} as Request, {} as Response, next);

      expect(next.calledOnce).to.equal(true);
      const err = next.firstCall.args[0] as AppError;
      expect(err).to.be.an.instanceOf(AppError);
      expect(err.statusCode).to.equal(404);
      expect(err.message).to.equal('Route not found');
    });
  });

  describe('errorHandler', () => {
    it('delegates to next when headers have already been sent', () => {
      const err = new Error('late failure');
      const res = createMockResponse(true);
      const next = sinon.spy() as sinon.SinonSpy & NextFunction;

      errorHandler(
        err,
        { method: 'GET', originalUrl: '/api/notes' } as Request,
        res as unknown as Response,
        next,
      );

      expect(next.calledOnceWithExactly(err)).to.equal(true);
      expect(res.body).to.equal(undefined);
    });

    it('logs path without query string and handles AppError, client errors, and 500s', () => {
      const warnStub = sinon.stub(logger, 'warn');
      const errorStub = sinon.stub(logger, 'error');
      const next = sinon.spy() as sinon.SinonSpy & NextFunction;

      const appRes = createMockResponse();
      errorHandler(
        new AppError(400, 'Invalid note id'),
        { method: 'GET', originalUrl: '/api/notes/bad?access_token=secret-token' } as Request,
        appRes as unknown as Response,
        next,
      );
      expect(appRes.statusCode).to.equal(400);
      expect(appRes.body).to.deep.equal({ status: 'error', message: 'Invalid note id' });
      expect(warnStub.calledOnce).to.equal(true);
      expect(JSON.stringify(warnStub.firstCall.args[0])).to.not.include('secret-token');
      expect((warnStub.firstCall.args[0] as { url: string }).url).to.equal('/api/notes/bad');

      const jsonSyntaxRes = createMockResponse();
      errorHandler(
        { status: 400 },
        { method: 'POST', originalUrl: '/api/notes' } as Request,
        jsonSyntaxRes as unknown as Response,
        next,
      );
      expect(jsonSyntaxRes.statusCode).to.equal(400);
      expect(jsonSyntaxRes.body).to.deep.equal({ status: 'error', message: 'Bad Request' });

      const internalRes = createMockResponse();
      errorHandler(
        new Error('db password leak'),
        { method: 'POST', originalUrl: '/api/notes?token=leak123' } as Request,
        internalRes as unknown as Response,
        next,
      );
      expect(internalRes.statusCode).to.equal(500);
      expect(internalRes.body).to.deep.equal({ status: 'error', message: 'Something went wrong' });
      expect(errorStub.calledOnce).to.equal(true);
      expect(JSON.stringify(errorStub.firstCall.args[0])).to.not.include('leak123');
    });
  });

  describe('requireAuth', () => {
    const validId = '507f1f77bcf86cd799439011';

    async function expectUnauthorized(tokenValue: unknown): Promise<void> {
      const req = {
        cookies: tokenValue === undefined ? {} : { [COOKIE_NAME]: tokenValue },
      } as Request;
      const res = createMockResponse();
      const next = sinon.spy() as sinon.SinonSpy & NextFunction;
      try {
        await requireAuth(req, res as unknown as Response, next);
        expect.fail('Expected requireAuth to throw 401 AppError');
      } catch (error: unknown) {
        expect(error).to.be.an.instanceOf(AppError);
        expect((error as AppError).statusCode).to.equal(401);
        expect((error as AppError).message).to.equal('Please log in to continue');
        expect(next.called).to.equal(false);
      }
    }

    it('rejects missing, malformed, wrong-alg, expired, or non-ObjectId-sub tokens', async () => {
      try {
        await expectUnauthorized(undefined);
        await expectUnauthorized('');
        await expectUnauthorized('not-a-jwt');
        await expectUnauthorized(
          jwt.sign({}, 'wrong-secret-at-least-32-characters-long', {
            algorithm: 'HS256',
            subject: validId,
          }),
        );
        await expectUnauthorized(
          jwt.sign({}, env.JWT_SECRET, { algorithm: 'HS384', subject: validId }),
        );
        await expectUnauthorized(jwt.sign({}, '', { algorithm: 'none', subject: validId }));
        await expectUnauthorized(
          jwt.sign({}, env.JWT_SECRET, { algorithm: 'HS256', subject: validId, expiresIn: -10 }),
        );
        await expectUnauthorized(jwt.sign({}, env.JWT_SECRET, { algorithm: 'HS256' }));
        await expectUnauthorized(
          jwt.sign({}, env.JWT_SECRET, { algorithm: 'HS256', subject: 'not-24-hex' }),
        );
      } catch (error: unknown) {
        throw new Error('Invalid-token requireAuth test failed', { cause: error });
      }
    });

    it('rejects deleted users with 401 and propagates database failures', async () => {
      try {
        const token = signToken(validId);
        const findStub = sinon.stub(User, 'findById');
        findStub.onFirstCall().resolves(null);
        await expectUnauthorized(token);
        expect(findStub.firstCall.calledWithExactly(validId)).to.equal(true);

        findStub.onSecondCall().rejects(new Error('mongo connection lost'));
        const req = { cookies: { [COOKIE_NAME]: token } } as unknown as Request;
        const res = createMockResponse();
        const next = sinon.spy() as sinon.SinonSpy & NextFunction;

        let caughtError: unknown;
        try {
          await requireAuth(req, res as unknown as Response, next);
        } catch (error: unknown) {
          caughtError = error;
        }
        expect(caughtError).to.be.an.instanceOf(Error);
        expect(caughtError).to.not.be.an.instanceOf(AppError);
        expect((caughtError as Error).message).to.equal('mongo connection lost');
      } catch (error: unknown) {
        throw new Error('Deleted-user/DB-failure requireAuth test failed', { cause: error });
      }
    });

    it('attaches authenticated user to res.locals and calls next for valid tokens', async () => {
      try {
        const now = new Date();
        const findStub = sinon.stub(User, 'findById').resolves({
          id: validId,
          username: 'mustafa_10',
          email: 'mustafa@example.com',
          createdAt: now,
        } as never);

        const req = { cookies: { [COOKIE_NAME]: signToken(validId) } } as unknown as Request;
        const res = createMockResponse();
        const next = sinon.spy() as sinon.SinonSpy & NextFunction;

        await requireAuth(req, res as unknown as Response, next);

        expect(findStub.calledOnceWithExactly(validId)).to.equal(true);
        expect(next.calledOnce).to.equal(true);
        expect(res.locals.user).to.deep.equal({
          id: validId,
          username: 'mustafa_10',
          email: 'mustafa@example.com',
          createdAt: now,
        });
      } catch (error: unknown) {
        throw new Error('Valid-token requireAuth test failed', { cause: error });
      }
    });
  });

  describe('rateLimit middleware (isolated module reload)', () => {
    it('enforces login failure limits, ignores X-Forwarded-For, and throttles signup', async () => {
      const localRequire = createRequire(__filename);
      const envPath = localRequire.resolve('../../src/config/env');
      const rateLimitPath = localRequire.resolve('../../src/middleware/rateLimit');
      const prevLoginMax = process.env.RATE_LIMIT_LOGIN_MAX;
      const prevSignupMax = process.env.RATE_LIMIT_SIGNUP_MAX;
      const prevEnvCache = localRequire.cache[envPath];
      const prevRateLimitCache = localRequire.cache[rateLimitPath];

      try {
        process.env.RATE_LIMIT_LOGIN_MAX = '2';
        process.env.RATE_LIMIT_SIGNUP_MAX = '2';
        delete localRequire.cache[envPath];
        delete localRequire.cache[rateLimitPath];

        const { loginLimiter, signupLimiter } = localRequire('../../src/middleware/rateLimit') as {
          loginLimiter: express.RequestHandler;
          signupLimiter: express.RequestHandler;
        };

        const miniApp = express();
        miniApp.post('/login', loginLimiter, (req: Request, res: Response) => {
          const ok = (req.query.ok as string) === '1';
          res.status(ok ? 200 : 401).json({ ok });
        });
        miniApp.post('/signup', signupLimiter, (_req: Request, res: Response) => {
          res.status(201).json({ created: true });
        });
        miniApp.use(errorHandler);

        // Successful logins do not consume failed-login budget
        for (let i = 0; i < 4; i += 1) {
          const okRes = await request(miniApp).post('/login?ok=1');
          expect(okRes.status).to.equal(200);
        }

        // Two failures allowed, third blocked with 429 even with spoofed X-Forwarded-For
        expect((await request(miniApp).post('/login')).status).to.equal(401);
        expect((await request(miniApp).post('/login')).status).to.equal(401);
        const blockedLogin = await request(miniApp)
          .post('/login')
          .set('X-Forwarded-For', '203.0.113.99');
        expect(blockedLogin.status).to.equal(429);
        expect(blockedLogin.body).to.deep.equal({
          status: 'error',
          message: 'Too many attempts. Please wait a while and try again.',
        });
        expect(blockedLogin.headers['retry-after']).to.match(/^\d+$/);
        expect(blockedLogin.headers['ratelimit-limit']).to.equal('2');

        // Signup counts every attempt
        expect((await request(miniApp).post('/signup')).status).to.equal(201);
        expect((await request(miniApp).post('/signup')).status).to.equal(201);
        const blockedSignup = await request(miniApp).post('/signup');
        expect(blockedSignup.status).to.equal(429);
      } catch (error: unknown) {
        throw new Error('Rate-limit middleware test failed', { cause: error });
      } finally {
        if (prevLoginMax === undefined) delete process.env.RATE_LIMIT_LOGIN_MAX;
        else process.env.RATE_LIMIT_LOGIN_MAX = prevLoginMax;

        if (prevSignupMax === undefined) delete process.env.RATE_LIMIT_SIGNUP_MAX;
        else process.env.RATE_LIMIT_SIGNUP_MAX = prevSignupMax;

        if (prevEnvCache) localRequire.cache[envPath] = prevEnvCache;
        else delete localRequire.cache[envPath];

        if (prevRateLimitCache) localRequire.cache[rateLimitPath] = prevRateLimitCache;
        else delete localRequire.cache[rateLimitPath];
      }
    });
  });
});
