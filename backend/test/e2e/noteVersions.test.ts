import { expect } from 'chai';
import sinon from 'sinon';
import request from 'supertest';
import { app } from '../../src/app';
import { MAX_VERSIONS_PER_NOTE, NoteVersion } from '../../src/models/NoteVersion';
import { signupAndLogin } from '../helpers';

interface NoteBody {
  data: { note: { id: string; title: string; content: string; updatedAt: string } };
}
interface VersionsBody {
  data: { versions: Array<{ id: string; title: string; content: string; savedAt: string }> };
}

async function createNote(cookie: string, title: string, content: string): Promise<NoteBody> {
  const res = await request(app).post('/api/notes').set('Cookie', cookie).send({ title, content });
  expect(res.status).to.equal(201);
  return res.body as NoteBody;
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

  it('hides history from other users and deletes it with the note', async () => {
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

      expect(await NoteVersion.countDocuments({ noteId: note.id })).to.equal(1);
      await request(app).delete(url).set('Cookie', owner.cookie);
      expect(await NoteVersion.countDocuments({ noteId: note.id })).to.equal(0);
    } catch (error: unknown) {
      throw new Error('Version isolation test failed', { cause: error });
    }
  });

  it('keeps only the newest versions and never fails a save over history', async () => {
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
      const res = await request(app).get(`${url}/versions`).set('Cookie', cookie);
      const { versions } = (res.body as VersionsBody).data;
      expect(versions).to.have.length(MAX_VERSIONS_PER_NOTE);
      expect(versions[0]?.content).to.equal(`v${MAX_VERSIONS_PER_NOTE + 1}`);
      expect(await NoteVersion.countDocuments({ noteId: note.id })).to.equal(MAX_VERSIONS_PER_NOTE);

      sinon.stub(NoteVersion, 'create').rejects(new Error('history is down'));
      const save = await request(app).patch(url).set('Cookie', cookie).send({ content: 'still' });
      expect(save.status).to.equal(200);
    } catch (error: unknown) {
      throw new Error('Version limit test failed', { cause: error });
    }
  });
});
