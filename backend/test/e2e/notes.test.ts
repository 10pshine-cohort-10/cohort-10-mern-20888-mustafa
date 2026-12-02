import { expect } from 'chai';
import { Error as MongooseError } from 'mongoose';
import sinon from 'sinon';
import request from 'supertest';
import { app } from '../../src/app';
import { Note } from '../../src/models/Note';
import { signupAndLogin } from '../helpers';

interface NotePayload {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

describe('E2E: owner-scoped notes CRUD routes', () => {
  it('requires authentication for all /api/notes endpoints', async () => {
    try {
      const sampleId = '507f1f77bcf86cd799439011';
      const responses = await Promise.all([
        request(app).get('/api/notes'),
        request(app).post('/api/notes').send({ title: 'Blocked' }),
        request(app).get(`/api/notes/${sampleId}`),
        request(app).patch(`/api/notes/${sampleId}`).send({ title: 'Blocked' }),
        request(app).delete(`/api/notes/${sampleId}`),
      ]);

      for (const res of responses) {
        expect(res.status).to.equal(401);
        expect(res.body).to.deep.equal({ status: 'error', message: 'Please log in to continue' });
      }
    } catch (error: unknown) {
      throw new Error('Notes auth guard test failed', { cause: error });
    }
  });

  it('creates notes, trims titles, defaults content, sanitizes XSS, and rejects invalid input', async () => {
    try {
      const userA = await signupAndLogin('notes_create_a', 'notes_create_a@scratch.test');

      const createRes = await request(app)
        .post('/api/notes')
        .set('Cookie', userA.cookie)
        .send({
          title: '  Meeting Notes  ',
          content:
            '<p>Hello <strong>team</strong></p><script>alert(1)</script><img src=x onerror=alert(2)>' +
            '<a href="javascript:alert(3)" target="_blank">Bad</a>' +
            '<a href="https://example.com" target="_blank">Docs</a>',
        });

      expect(createRes.status).to.equal(201);
      const created = (createRes.body as { data: { note: NotePayload } }).data.note;
      expect(created.title).to.equal('Meeting Notes');
      expect(created.content).to.include('<p>Hello <strong>team</strong></p>');
      expect(created.content).to.not.include('<script');
      expect(created.content).to.not.include('onerror');
      expect(created.content).to.not.include('javascript:');
      expect(created.content).to.include('rel="noopener noreferrer"');

      const draftRes = await request(app)
        .post('/api/notes')
        .set('Cookie', userA.cookie)
        .send({ title: 'Title Only' });
      expect(draftRes.status).to.equal(201);
      expect((draftRes.body as { data: { note: NotePayload } }).data.note.content).to.equal('');

      const emptyTitle = await request(app)
        .post('/api/notes')
        .set('Cookie', userA.cookie)
        .send({ title: '   ' });
      expect(emptyTitle.status).to.equal(400);

      const massAssign = await request(app)
        .post('/api/notes')
        .set('Cookie', userA.cookie)
        .send({ title: 'Sneaky', userId: '507f1f77bcf86cd799439011' });
      expect(massAssign.status).to.equal(400);

      const nosqlTitle = await request(app)
        .post('/api/notes')
        .set('Cookie', userA.cookie)
        .send({ title: { $gt: '' } });
      expect(nosqlTitle.status).to.equal(400);

      const expandedRes = await request(app)
        .post('/api/notes')
        .set('Cookie', userA.cookie)
        .send({ title: 'Too Large After Sanitization', content: '&'.repeat(10_001) });
      expect(expandedRes.status).to.equal(400);
      expect((expandedRes.body as { status: string }).status).to.equal('error');
    } catch (error: unknown) {
      throw new Error('Notes create and validation test failed', { cause: error });
    }
  });

  it('lists owner notes with pagination and Cache-Control: no-store', async () => {
    try {
      const userA = await signupAndLogin('notes_list_a', 'notes_list_a@scratch.test');

      await request(app).post('/api/notes').set('Cookie', userA.cookie).send({ title: 'First' });
      await request(app).post('/api/notes').set('Cookie', userA.cookie).send({ title: 'Second' });
      await request(app).post('/api/notes').set('Cookie', userA.cookie).send({ title: 'Third' });

      const page1 = await request(app).get('/api/notes?page=1&limit=2').set('Cookie', userA.cookie);
      expect(page1.status).to.equal(200);
      expect(page1.headers['cache-control']).to.equal('no-store');
      const p1Body = page1.body as {
        data: {
          notes: NotePayload[];
          pagination: { page: number; limit: number; total: number; totalPages: number };
        };
      };
      expect(p1Body.data.notes).to.have.lengthOf(2);
      expect(p1Body.data.notes[0]?.title).to.equal('Third');
      expect(p1Body.data.pagination).to.deep.equal({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });

      const page2 = await request(app).get('/api/notes?page=2&limit=2').set('Cookie', userA.cookie);
      expect(page2.status).to.equal(200);
      expect((page2.body as { data: { notes: NotePayload[] } }).data.notes).to.have.lengthOf(1);
      expect((page2.body as { data: { notes: NotePayload[] } }).data.notes[0]?.title).to.equal(
        'First',
      );

      const badLimit = await request(app).get('/api/notes?limit=101').set('Cookie', userA.cookie);
      expect(badLimit.status).to.equal(400);
    } catch (error: unknown) {
      throw new Error('Notes list pagination test failed', { cause: error });
    }
  });

  it('enforces strict owner isolation, validation on update/delete, and sanitizes stored records on read', async () => {
    try {
      const userA = await signupAndLogin('notes_iso_a', 'notes_iso_a@scratch.test');
      const userB = await signupAndLogin('notes_iso_b', 'notes_iso_b@scratch.test');

      // Insert directly to verify output sanitization even if raw HTML existed in DB
      const seededNote = await Note.create({
        userId: userA.user.id,
        title: 'Private Note',
        content: '<p>Secret</p><script>alert(9)</script>',
      });
      const noteId = seededNote.id;

      const readOwn = await request(app).get(`/api/notes/${noteId}`).set('Cookie', userA.cookie);
      expect(readOwn.status).to.equal(200);
      expect(readOwn.headers['cache-control']).to.equal('no-store');
      expect((readOwn.body as { data: { note: NotePayload } }).data.note.content).to.equal(
        '<p>Secret</p>',
      );

      // User B cannot list, read, update, or delete User A's note
      const listB = await request(app).get('/api/notes').set('Cookie', userB.cookie);
      expect(listB.status).to.equal(200);
      expect((listB.body as { data: { notes: NotePayload[] } }).data.notes).to.have.lengthOf(0);

      const getB = await request(app).get(`/api/notes/${noteId}`).set('Cookie', userB.cookie);
      expect(getB.status).to.equal(404);

      const patchB = await request(app)
        .patch(`/api/notes/${noteId}`)
        .set('Cookie', userB.cookie)
        .send({ title: 'Hijacked' });
      expect(patchB.status).to.equal(404);

      const delB = await request(app).delete(`/api/notes/${noteId}`).set('Cookie', userB.cookie);
      expect(delB.status).to.equal(404);

      // Invalid IDs & invalid PATCH bodies
      expect(
        (await request(app).get('/api/notes/not-an-id').set('Cookie', userA.cookie)).status,
      ).to.equal(400);
      expect(
        (await request(app).patch(`/api/notes/${noteId}`).set('Cookie', userA.cookie).send({}))
          .status,
      ).to.equal(400);
      expect(
        (
          await request(app)
            .patch(`/api/notes/${noteId}`)
            .set('Cookie', userA.cookie)
            .send({ content: '&'.repeat(10_001) })
        ).status,
      ).to.equal(400);

      // Valid PATCH
      const patchA = await request(app)
        .patch(`/api/notes/${noteId}`)
        .set('Cookie', userA.cookie)
        .send({
          title: 'Updated Private Note',
          content: '<svg onload="alert(1)">x</svg><p>Clean</p>',
        });
      expect(patchA.status).to.equal(200);
      expect((patchA.body as { data: { note: NotePayload } }).data.note.title).to.equal(
        'Updated Private Note',
      );
      expect((patchA.body as { data: { note: NotePayload } }).data.note.content).to.equal(
        'x<p>Clean</p>',
      );

      // Valid DELETE followed by 404 on GET/DELETE
      const delA = await request(app).delete(`/api/notes/${noteId}`).set('Cookie', userA.cookie);
      expect(delA.status).to.equal(200);
      expect(delA.body).to.deep.equal({ status: 'success', message: 'Note deleted' });

      expect(
        (await request(app).get(`/api/notes/${noteId}`).set('Cookie', userA.cookie)).status,
      ).to.equal(404);
      expect(
        (await request(app).delete(`/api/notes/${noteId}`).set('Cookie', userA.cookie)).status,
      ).to.equal(404);
    } catch (error: unknown) {
      throw new Error('Notes isolation and update/delete test failed', { cause: error });
    }
  });

  it('maps Mongoose CastError to 400 and unexpected DB errors to 500', async () => {
    try {
      const userA = await signupAndLogin('notes_err_a', 'notes_err_a@scratch.test');
      const validId = '507f1f77bcf86cd799439011';

      sinon.stub(Note, 'findOne').returns({
        lean: sinon.stub().rejects(new MongooseError.CastError('ObjectId', validId, '_id')),
      } as never);
      const castRes = await request(app).get(`/api/notes/${validId}`).set('Cookie', userA.cookie);
      expect(castRes.status).to.equal(400);
      expect(castRes.body).to.deep.equal({ status: 'error', message: 'Invalid note id' });

      sinon.stub(Note, 'create').rejects(new Error('disk full'));
      const dbErrRes = await request(app)
        .post('/api/notes')
        .set('Cookie', userA.cookie)
        .send({ title: 'Will Fail' });
      expect(dbErrRes.status).to.equal(500);
      expect(dbErrRes.body).to.deep.equal({ status: 'error', message: 'Something went wrong' });
    } catch (error: unknown) {
      throw new Error('Notes DB error mapping test failed', { cause: error });
    }
  });
});
