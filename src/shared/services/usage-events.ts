import { getApiClient } from '../api/client';
import type { ClientEventName, EventProps } from '../impact/types';
import { afterPendingSaves } from './records';

/**
 * Reports a usage event for impact metrics (BF-0): payroll import used, last cycle copied, editing time. Waits for
 * queued saves first, so the server already knows the report the event is about. Never throws: measuring use must
 * not get in the way of using the app.
 */
export function trackUsage(event: ClientEventName, props: EventProps): void {
  void afterPendingSaves()
    .then(() => getApiClient().trackEvent(event, props))
    .catch(() => undefined);
}
