import { and, inArray, isNull } from 'drizzle-orm';
import { config } from '../config';
import { hashPassword } from '../passwords';
import type { DatabaseHandle } from './client';
import { users } from './schema';
import { SEEDS, seedDatabase } from './seed';

/**
 * Applies pending migrations from server/drizzle. A database with no users gets the sample records. Databases
 * created before passwords were stored give the sample accounts the demo password (when SEED_DEMO_PASSWORDS is on).
 */
export async function prepareDatabase(database: DatabaseHandle): Promise<'seeded' | 'ready'> {
  await database.migrate();
  const [anyUser] = await database.db.select({ id: users.id }).from(users).limit(1);
  if (!anyUser) { await seedDatabase(database.db); return 'seeded'; }
  if (config.seedDemoPasswords) {
    await database.db.update(users).set({ passwordHash: await hashPassword(config.demoPassword) })
      .where(and(isNull(users.passwordHash), inArray(users.id, SEEDS.users.map((user) => user.id))));
  }
  return 'ready';
}
