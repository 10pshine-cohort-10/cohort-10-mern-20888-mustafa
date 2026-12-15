import { expect } from 'chai';
import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env';
import { loginSchema, signupSchema } from '../../src/schemas/auth';
import {
  MAX_NOTE_CONTENT_LENGTH,
  createNoteSchema,
  listNotesQuerySchema,
  objectIdSchema,
  updateNoteSchema,
} from '../../src/schemas/notes';
import { AppError } from '../../src/utils/AppError';
import { sanitizeRichText, toNoteResponse } from '../../src/utils/sanitize';
import { signToken } from '../../src/utils/token';

describe('Unit: sanitization, schemas, AppError, and token utils', () => {
  describe('sanitizeRichText and toNoteResponse', () => {
    it('preserves allowlisted rich text tags and enforces safe link attributes', () => {
      const input =
        '<h2>Plan</h2><p><strong>Bold</strong> and <em>italic</em></p><ul><li>Item</li></ul>' +
        '<a href="https://example.com" target="_blank">External</a>' +
        '<a href="mailto:test@example.com" target="_self">Mail</a>';

      const output = sanitizeRichText(input);

      expect(output).to.include('<h2>Plan</h2>');
      expect(output).to.include('<strong>Bold</strong>');
      expect(output).to.include(
        '<a href="https://example.com" target="_blank" rel="noopener noreferrer">External</a>',
      );
      expect(output).to.include('<a href="mailto:test@example.com">Mail</a>');
    });

    it('strips scripts, event handlers, dangerous tags, and unsafe link schemes', () => {
      const input =
        '<p onclick="alert(1)">Hello</p><script>alert(2)</script><iframe src="https://evil.test"></iframe>' +
        '<img src="x" onerror="alert(3)" /><a href="javascript:alert(4)">JS</a>' +
        '<a href="//evil.test/steal">ProtoRel</a>';

      const output = sanitizeRichText(input);

      expect(output).to.not.include('<script');
      expect(output).to.not.include('<iframe');
      expect(output).to.not.include('<img');
      expect(output).to.not.include('onclick');
      expect(output).to.not.include('onerror');
      expect(output).to.not.include('javascript:');
      expect(output).to.not.include('//evil.test');
      expect(output).to.include('<p>Hello</p>');
    });

    it('formats note DTOs from lean records and sanitizes content on output', () => {
      const now = new Date('2026-12-01T10:00:00.000Z');
      const dto = toNoteResponse({
        _id: { toString: () => '507f1f77bcf86cd799439011' },
        title: 'My Note',
        content: '<p>Safe</p><script>bad()</script>',
        createdAt: now,
        updatedAt: now,
      });

      expect(dto).to.deep.equal({
        id: '507f1f77bcf86cd799439011',
        title: 'My Note',
        content: '<p>Safe</p>',
        createdAt: now,
        updatedAt: now,
      });
    });
  });

  describe('note validation schemas', () => {
    it('trims title, defaults omitted content, and sanitizes valid input', () => {
      const parsed = createNoteSchema.safeParse({ title: '  Sprint Notes  ' });
      expect(parsed.success).to.equal(true);
      if (parsed.success) {
        expect(parsed.data).to.deep.equal({ title: 'Sprint Notes', content: '' });
      }
    });

    it('rejects empty titles, unknown fields, and overly long sanitized content', () => {
      expect(createNoteSchema.safeParse({ title: '   ' }).success).to.equal(false);
      expect(createNoteSchema.safeParse({ title: 'A'.repeat(201) }).success).to.equal(false);
      expect(
        createNoteSchema.safeParse({ title: 'Ok', userId: '507f1f77bcf86cd799439011' }).success,
      ).to.equal(false);

      const expanded = '&'.repeat(10_001);
      expect(expanded.length).to.be.lessThan(MAX_NOTE_CONTENT_LENGTH);
      const tooLong = createNoteSchema.safeParse({ title: 'Expanded', content: expanded });
      expect(tooLong.success).to.equal(false);
    });

    it('requires at least one valid field on updateNoteSchema and checks sanitized length', () => {
      expect(updateNoteSchema.safeParse({}).success).to.equal(false);
      expect(updateNoteSchema.safeParse({ title: '   ' }).success).to.equal(false);
      expect(updateNoteSchema.safeParse({ content: '&'.repeat(10_001) }).success).to.equal(false);

      const valid = updateNoteSchema.safeParse({ content: '<p>Updated</p><script>x()</script>' });
      expect(valid.success).to.equal(true);
      if (valid.success) {
        expect(valid.data.content).to.equal('<p>Updated</p>');
      }
    });

    it('validates 24-hex ObjectIds and list pagination query params', () => {
      expect(objectIdSchema.safeParse('507f1f77bcf86cd799439011').success).to.equal(true);
      expect(objectIdSchema.safeParse('bad-id').success).to.equal(false);

      const defaults = listNotesQuerySchema.safeParse({});
      expect(defaults.success).to.equal(true);
      if (defaults.success) {
        expect(defaults.data).to.deep.equal({ page: 1, limit: 20 });
      }

      expect(listNotesQuerySchema.safeParse({ page: '0' }).success).to.equal(false);
      expect(listNotesQuerySchema.safeParse({ limit: '101' }).success).to.equal(false);
    });
  });

  describe('auth validation schemas', () => {
    it('accepts valid signup input and rejects weak or leaked passwords', () => {
      const valid = signupSchema.safeParse({
        username: 'mustafa_10',
        email: '  Mustafa@Example.COM ',
        password: 'Str0ng!Password#9',
      });
      expect(valid.success).to.equal(true);
      if (valid.success) {
        expect(valid.data.email).to.equal('mustafa@example.com');
      }

      const containsUser = signupSchema.safeParse({
        username: 'mustafa_10',
        email: 'test@example.com',
        password: 'MyMustafa_10!Password',
      });
      expect(containsUser.success).to.equal(false);

      const containsEmailName = signupSchema.safeParse({
        username: 'otheruser',
        email: 'alpha@example.com',
        password: 'MyAlpha!Password1',
      });
      expect(containsEmailName.success).to.equal(false);

      expect(
        signupSchema.safeParse({
          username: 'bad-char',
          email: 'a@b.com',
          password: 'Str0ng!Password#9',
        }).success,
      ).to.equal(false);
    });

    it('rejects non-string or extra fields in loginSchema (NoSQL injection guard)', () => {
      expect(loginSchema.safeParse({ email: { $ne: null }, password: 'x' }).success).to.equal(
        false,
      );
      expect(
        loginSchema.safeParse({ email: 'a@b.com', password: 'x', role: 'admin' }).success,
      ).to.equal(false);
    });
  });

  describe('AppError and signToken', () => {
    it('constructs AppError with statusCode and Error inheritance', () => {
      const err = new AppError(422, 'Unprocessable');
      expect(err).to.be.an.instanceOf(Error);
      expect(err.name).to.equal('AppError');
      expect(err.statusCode).to.equal(422);
      expect(err.message).to.equal('Unprocessable');
    });

    it('signs HS256 tokens with subject and 1-hour expiry', () => {
      const token = signToken('507f1f77bcf86cd799439011');
      const decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ['HS256'],
      }) as jwt.JwtPayload;
      expect(decoded.sub).to.equal('507f1f77bcf86cd799439011');
      expect(decoded.exp).to.be.a('number');
      expect(decoded.iat).to.be.a('number');
      expect((decoded.exp as number) - (decoded.iat as number)).to.equal(3600);
    });

    it('gives two tokens for the same user in the same second different ids', () => {
      const first = signToken('507f1f77bcf86cd799439011');
      const second = signToken('507f1f77bcf86cd799439011');
      expect(first).to.not.equal(second);
      const decoded = jwt.decode(first) as jwt.JwtPayload;
      expect(decoded.jti).to.be.a('string');
    });
  });
});
