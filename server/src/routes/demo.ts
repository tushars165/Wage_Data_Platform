import { eq } from 'drizzle-orm';
import { config } from '../config';
import type { Database } from '../db/client';
import { sessions } from '../db/schema';
import { seedDatabase } from '../db/seed';
import { ApiError } from '../errors';
import type { Route } from '../http';
import { hashToken, requireUser, sessionToken } from '../sessions';

/**
 * DEMO ONLY: `POST /demo/reset` puts every collection back to the sample records (the app's "Reset demo data").
 * Everyone else is signed out; the caller keeps their session. Off in production unless ALLOW_DEMO_RESET=true.
 */
export function demoRoutes(db: Database): Route[] {
  return [{
    method: 'POST', path: '/demo/reset',
    async handler(request) {
      if (!config.allowDemoReset) throw new ApiError('forbidden', 'Demo reset is turned off on this server.', { status: 403 });
      await requireUser(db, request);
      const [session] = await db.select().from(sessions).where(eq(sessions.tokenHash, hashToken(sessionToken(request) ?? ''))).limit(1);
      await seedDatabase(db, { keepSession: session });
    },
  }];
}
