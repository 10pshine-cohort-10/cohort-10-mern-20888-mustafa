import mongoose from 'mongoose';
import sinon from 'sinon';

const DEFAULT_TEST_MONGO_URI = 'mongodb://127.0.0.1:27018/cohort_notes_test';

// Configure test environment before any app/env module is dynamically imported.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.PORT = '0';
process.env.CLIENT_ORIGIN = 'http://localhost:5174';
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI ?? DEFAULT_TEST_MONGO_URI;
process.env.JWT_SECRET = 'test-only-jwt-secret-must-be-at-least-32-chars';
process.env.RATE_LIMIT_WINDOW_MINUTES = '15';
process.env.RATE_LIMIT_LOGIN_MAX = '100';
process.env.RATE_LIMIT_SIGNUP_MAX = '100';

let disconnectDbFn: (() => Promise<void>) | undefined;

function assertSafeTestDatabase(): void {
  const dbName = mongoose.connection.name;
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to wipe non-test database: "${dbName}"`);
  }
}

async function clearTestCollections(): Promise<void> {
  assertSafeTestDatabase();
  const collections = Object.values(mongoose.connection.collections);
  try {
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  } catch (error: unknown) {
    throw new Error('Failed to clear test collections', { cause: error });
  }
}

export const mochaHooks = {
  async beforeAll(): Promise<void> {
    try {
      const [{ connectDb, disconnectDb }, { Note }, { NoteVersion }, { User }] = await Promise.all([
        import('../src/config/db'),
        import('../src/models/Note'),
        import('../src/models/NoteVersion'),
        import('../src/models/User'),
      ]);
      disconnectDbFn = disconnectDb;
      await connectDb();
      assertSafeTestDatabase();
      await Promise.all([User.init(), Note.init(), NoteVersion.init()]);
    } catch (error: unknown) {
      throw new Error('Test database setup failed', { cause: error });
    }
  },

  async beforeEach(): Promise<void> {
    try {
      await clearTestCollections();
    } catch (error: unknown) {
      throw new Error('Failed to reset test collections', { cause: error });
    }
  },

  afterEach(): void {
    sinon.restore();
  },

  async afterAll(): Promise<void> {
    try {
      if (mongoose.connection.readyState === 1) {
        await clearTestCollections();
        if (disconnectDbFn) {
          await disconnectDbFn();
        } else {
          await mongoose.disconnect();
        }
      }
    } catch (error: unknown) {
      throw new Error('Test database teardown failed', { cause: error });
    }
  },
};
