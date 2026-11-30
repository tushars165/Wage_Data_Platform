import { getApiClient } from '../shared/api';

/** Restores the sample data on the server (demo deployments only, ALLOW_DEMO_RESET). The caller stays signed in. */
export async function resetDemoData(): Promise<void> {
  await getApiClient().resetDemo();
}
