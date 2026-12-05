import { argon2id, hash } from 'argon2';
import { connectDb, disconnectDb } from '../config/db';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { Note } from '../models/Note';
import { User } from '../models/User';
import { sanitizeRichText } from '../utils/sanitize';

interface SeedNoteTemplate {
  title: string;
  content: string;
}

const DEMO_USER = {
  username: 'demo_intern',
  email: 'demo@notes.local',
};

const SAMPLE_NOTES: SeedNoteTemplate[] = [
  {
    title: 'Welcome to Cohort Notes',
    content:
      '<h2>Getting Started</h2><p>This workspace stores your private notes with <strong>rich text</strong> formatting.</p><ul><li>Create and edit notes safely</li><li>Organize ideas with headings and lists</li></ul>',
  },
  {
    title: 'Sprint Checklist',
    content:
      '<p>Tasks for this week:</p><ol><li>Verify owner-scoped CRUD endpoints</li><li>Add backend unit and integration tests</li><li>Connect the React frontend</li></ol>',
  },
  {
    title: 'Architecture Reminders',
    content:
      '<blockquote>Always scope database queries by the authenticated user id and sanitize HTML on output.</blockquote><p>Check <code>GET /api/health</code> before running smoke scripts.</p>',
  },
];

const DEFAULT_SEED_PASSWORD = 'DemoPass123!';
const MAX_PASSWORD_LENGTH = 128;

function resolveSeedPassword(): string {
  const fromEnv = process.env.SEED_USER_PASSWORD;
  // Empty or whitespace-only counts as unset, so the default applies.
  return fromEnv && fromEnv.trim().length > 0 ? fromEnv : DEFAULT_SEED_PASSWORD;
}

async function seedNotes(): Promise<void> {
  if (env.NODE_ENV === 'production') {
    logger.error('Refusing to run seed script in production');
    process.exitCode = 1;
    return;
  }

  let connected = false;
  try {
    await connectDb();
    connected = true;
    await Promise.all([User.init(), Note.init()]);

    let demoUser = await User.findOne({ email: DEMO_USER.email });
    if (!demoUser) {
      const seedPassword = resolveSeedPassword();
      if (seedPassword.length > MAX_PASSWORD_LENGTH) {
        logger.error(`SEED_USER_PASSWORD must be at most ${MAX_PASSWORD_LENGTH} characters`);
        process.exitCode = 1;
        return;
      }
      const passwordHash = await hash(seedPassword, { type: argon2id });
      demoUser = await User.create({
        username: DEMO_USER.username,
        email: DEMO_USER.email,
        passwordHash,
      });
      logger.info({ userId: demoUser.id, email: demoUser.email }, 'Created demo seed user');
    }

    let insertedCount = 0;
    for (const item of SAMPLE_NOTES) {
      const result = await Note.updateOne(
        { userId: demoUser._id, title: item.title },
        {
          $setOnInsert: {
            userId: demoUser._id,
            title: item.title,
            content: sanitizeRichText(item.content),
          },
        },
        { upsert: true },
      );
      if (result.upsertedCount > 0) {
        insertedCount += 1;
      }
    }

    logger.info(
      {
        userId: demoUser.id,
        inserted: insertedCount,
        existing: SAMPLE_NOTES.length - insertedCount,
      },
      'Notes seed complete',
    );
  } catch (error: unknown) {
    logger.error({ err: error }, 'Failed to seed notes');
    process.exitCode = 1;
  } finally {
    if (connected) {
      try {
        await disconnectDb();
      } catch (closeError: unknown) {
        logger.error({ err: closeError }, 'Failed to close database connection after seed');
        process.exitCode = 1;
      }
    }
  }
}

void seedNotes();
