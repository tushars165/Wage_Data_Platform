import { defineConfig } from 'drizzle-kit';

/** `npm run db:generate` writes SQL migrations to server/drizzle from server/src/db/schema.ts. Commit them. */
export default defineConfig({
  dialect: 'postgresql',
  schema: './server/src/db/schema.ts',
  out: './server/drizzle',
  casing: 'snake_case',
  schemaFilter: ['wage'],
  migrations: { schema: 'wage', table: '__drizzle_migrations' },
});
