import { expect } from 'chai';
import request from 'supertest';
import { app } from '../../src/app';
import { Note } from '../../src/models/Note';
import { MAX_VERSIONS_PER_NOTE } from '../../src/models/NoteVersion';
import { signupAndLogin } from '../helpers';

interface NoteBody {
  data: { note: { id: string; title: string; content: string; updatedAt: string } };
}
interface VersionsBody {
  data: { versions: Array<{ id: string; title: string; content: string; savedAt: string }> };
}

async function createNote(cookie: string, title: string, content: string): Promise<NoteBody> {
  try {
    const res = await request(app)
      .post('/api/notes')
      .set('Cookie', cookie)
      .send({ title, content });
    expect(res.status).to.equal(201);
    return res.body as NoteBody;
  } catch (error: unknown) {
    throw new Error(`Creating note "${title}" failed`, { cause: error });
  }
}

describe('E2E: note version history', () => {
  it('keeps the replaced text on every real change, newest first', async () => {
    try {
      const { cookie } = await signupAndLogin('ver_owner', 'ver_owner@scratch.test');
      const { note } = (await createNote(cookie, 'Plan', '<p>one</p>')).data;
      const url = `/api/notes/${note.id}`;
      const patch = (body: object): request.Test =>
        request(app).patch(url).set('Cookie', cookie).send(body);

      const second = await patch({ content: '<p>two</p>' });
      expect(second.status).to.equal(200);
      const saved = (second.body as NoteBody).data.note;
      expect(saved).to.include({ title: 'Plan', content: '<p>two</p>' });
      const fetched = await request(app).get(url).set('Cookie', cookie);
      expect((fetched.body as NoteBody).data.note).to.deep.equal(saved);

      await patch({ title: 'Plan B' });
      await patch({ title: 'Plan B', content: '<p>two</p>' }); // nothing changed

      const res = await request(app).get(`${url}/versions`).set('Cookie', cookie);
      expect(res.status).to.equal(200);
      expect(res.headers['cache-control']).to.equal('no-store');
      const { versions } = (res.body as VersionsBody).data;
      expect(versions.map(({ title, content }) => [title, content])).to.deep.equal([
        ['Plan', '<p>two</p>'],
        ['Plan', '<p>one</p>'],
      ]);
      expect(versions[1]?.savedAt).to.equal(note.updatedAt);
    } catch (error: unknown) {
      throw new Error('Version recording test failed', { cause: error });
    }
  });

  it('hides history from other users, normal note responses and deleted notes', async () => {
    try {
      const owner = await signupAndLogin('ver_a', 'ver_a@scratch.test');
      const other = await signupAndLogin('ver_b', 'ver_b@scratch.test');
      const { note } = (await createNote(owner.cookie, 'Private', '<p>secret</p>')).data;
      const url = `/api/notes/${note.id}`;
      await request(app).patch(url).set('Cookie', owner.cookie).send({ content: '<p>new</p>' });

      const asOther = await request(app).get(`${url}/versions`).set('Cookie', other.cookie);
      expect(asOther.status).to.equal(404);
      expect((await request(app).get(`${url}/versions`)).status).to.equal(401);
      const badId = await request(app).get('/api/notes/nope/versions').set('Cookie', owner.cookie);
      expect(badId.status).to.equal(400);

      const own = await request(app).get(url).set('Cookie', owner.cookie);
      expect((own.body as NoteBody).data.note).to.have.all.keys(
        'id',
        'title',
        'content',
        'createdAt',
        'updatedAt',
      );
      await request(app).delete(url).set('Cookie', owner.cookie);
      const gone = await request(app).get(`${url}/versions`).set('Cookie', owner.cookie);
      expect(gone.status).to.equal(404);
    } catch (error: unknown) {
      throw new Error('Version isolation test failed', { cause: error });
    }
  });

  it('keeps only the newest versions', async () => {
    try {
      const { cookie } = await signupAndLogin('ver_cap', 'ver_cap@scratch.test');
      const { note } = (await createNote(cookie, 'Cap', 'v0')).data;
      const url = `/api/notes/${note.id}`;
      for (let i = 1; i <= MAX_VERSIONS_PER_NOTE + 2; i += 1) {
        await request(app)
          .patch(url)
          .set('Cookie', cookie)
          .send({ content: `v${i}` });
      }
      const stored = await Note.findById(note.id).select('+history').lean();
      expect(stored?.history).to.have.length(MAX_VERSIONS_PER_NOTE);
      expect(stored?.history?.[0]?.content).to.equal(`v${MAX_VERSIONS_PER_NOTE + 1}`);
    } catch (error: unknown) {
      throw new Error('Version limit test failed', { cause: error });
    }
  });

  it('keeps every version when saves happen at the same time, and text with $ as typed', async () => {
    try {
      const { cookie } = await signupAndLogin('ver_race', 'ver_race@scratch.test');
      const { note } = (await createNote(cookie, 'Race', '$title')).data;
      const url = `/api/notes/${note.id}`;
      const texts = ['$content', '$$ROOT', 'c', 'd', 'e'];
      const saves = await Promise.all(
        texts.map((content) => request(app).patch(url).set('Cookie', cookie).send({ content })),
      );
      expect(saves.map((save) => save.status)).to.deep.equal(texts.map(() => 200));

      const now = (await request(app).get(url).set('Cookie', cookie)).body as NoteBody;
      const res = await request(app).get(`${url}/versions`).set('Cookie', cookie);
      const { versions } = (res.body as VersionsBody).data;
      expect([...versions.map((v) => v.content), now.data.note.content]).to.have.members([
        '$title',
        ...texts,
      ]);
      expect(versions.at(-1)?.content).to.equal('$title');
    } catch (error: unknown) {
      throw new Error('Simultaneous saves test failed', { cause: error });
    }
  });
});
