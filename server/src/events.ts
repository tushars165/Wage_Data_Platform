import { randomUUID } from 'node:crypto';
import { checkEventProps } from '../../src/shared/impact/events';
import type { EventName } from '../../src/shared/impact/types';
import type { Database } from './db/client';
import { events } from './db/schema';

export interface TrackOptions { userId?: string; partnerId?: string; props?: Record<string, unknown>; at?: string }

/**
 * Records a usage event for impact metrics (BF-0). Properties are checked against the event's allowed list first,
 * so personal data cannot be stored. Tracking never breaks the request that triggered it: a failure is logged and
 * dropped.
 */
export async function track(db: Database, event: EventName, options: TrackOptions = {}): Promise<void> {
  const checked = checkEventProps(event, options.props ?? {});
  if (!checked.ok) {
    console.error(JSON.stringify({ msg: 'Event refused', event, problems: checked.problems }));
    return;
  }
  try {
    await db.insert(events).values({
      id: `evt-${randomUUID()}`, event, props: checked.props, at: options.at ?? new Date().toISOString(),
      partnerId: options.partnerId ?? null, userId: options.userId ?? null,
    });
  } catch (error) {
    console.error(JSON.stringify({ msg: 'Event not recorded', event, error: String(error) }));
  }
}
