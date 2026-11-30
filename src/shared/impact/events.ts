import { CLIENT_EVENTS, type ClientEventName, type EventName, type EventProps } from './types';

type PropKind = 'id' | 'code' | 'count' | 'minutes' | 'flag';

/**
 * The only properties each event may carry, and their kind. Personal data (names, emails, phone numbers, comments)
 * has no slot here, so it cannot be stored: an unknown property is refused, and an `id` or `code` value cannot hold
 * spaces or an `@`.
 */
const EVENT_PROPS: Record<EventName, Record<string, PropKind>> = {
  report_started: { reportId: 'id', facilityId: 'id', cycleId: 'id' },
  report_submitted: { reportId: 'id', facilityId: 'id', cycleId: 'id', onTime: 'flag', resubmission: 'flag' },
  report_returned: { reportId: 'id', cycleId: 'id' },
  report_approved: { reportId: 'id', cycleId: 'id' },
  reminder_sent: { reminders: 'count', channel: 'code' },
  action_plan_created: { planId: 'id', facilityId: 'id' },
  assessments_completed: { benchmarkId: 'id', count: 'count' },
  import_used: { reportId: 'id', format: 'code', categories: 'count' },
  copy_last_used: { reportId: 'id', fromReportId: 'id' },
  report_time_spent: { reportId: 'id', minutes: 'minutes' },
};

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;
const CODE = /^[a-z0-9][a-z0-9-]{0,31}$/;

const valid: Record<PropKind, (value: unknown) => boolean> = {
  id: (value) => typeof value === 'string' && ID.test(value),
  code: (value) => typeof value === 'string' && CODE.test(value),
  count: (value) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 1_000_000,
  // One editing session is at most a day; longer values are a clock or tab left open, not effort.
  minutes: (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1440,
  flag: (value) => typeof value === 'boolean',
};

export const isClientEvent = (name: unknown): name is ClientEventName => typeof name === 'string' && (CLIENT_EVENTS as readonly string[]).includes(name);

/**
 * Checks an event's properties against its allowed list. `sample: true` marks seeded demo events and is allowed on
 * every event. Returns the properties to store, or the problems found.
 */
export function checkEventProps(event: EventName, props: unknown): { ok: true; props: EventProps } | { ok: false; problems: string[] } {
  const allowed = EVENT_PROPS[event];
  if (!allowed) return { ok: false, problems: [`Unknown event "${String(event)}".`] };
  if (props === undefined || props === null) return { ok: true, props: {} };
  if (typeof props !== 'object' || Array.isArray(props)) return { ok: false, problems: ['props must be an object.'] };
  const problems: string[] = [];
  const clean: EventProps = {};
  for (const [key, value] of Object.entries(props as Record<string, unknown>)) {
    if (key === 'sample' && value === true) { clean.sample = true; continue; }
    const kind = allowed[key];
    if (!kind) { problems.push(`"${key}" is not allowed on ${event}.`); continue; }
    if (!valid[kind](value)) { problems.push(`"${key}" must be a ${kind}.`); continue; }
    clean[key] = value as string | number | boolean;
  }
  return problems.length ? { ok: false, problems } : { ok: true, props: clean };
}
