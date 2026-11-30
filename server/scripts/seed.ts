import { openDatabase } from '../src/db/client';
import { seedDatabase } from '../src/db/seed';

/** `npm run db:seed`: replaces every record with the sample records. Demo databases only. */
const handle = await openDatabase();
try {
  await handle.migrate();
  const counts = await seedDatabase(handle.db);
  console.log(`Seeded ${handle.kind} database:`);
  for (const [collection, count] of Object.entries(counts)) console.log(`  ${collection.padEnd(22)} ${count}`);
} finally {
  await handle.close();
}
