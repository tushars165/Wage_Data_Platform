import { activityLogs } from '../../../src/mock-data/activity-logs';
import { regionalBenchmarks } from '../../../src/mock-data/benchmarks';
import { supportingDocuments } from '../../../src/mock-data/documents';
import { facilities } from '../../../src/mock-data/facilities';
import { methodologyVersions } from '../../../src/mock-data/methodologies';
import { organizations } from '../../../src/mock-data/organizations';
import { partners } from '../../../src/mock-data/partners';
import { reportingAssignments, reportingCycles } from '../../../src/mock-data/reporting-cycles';
import { suppliers } from '../../../src/mock-data/suppliers';
import { templateVersions } from '../../../src/mock-data/templates';
import { actionPlans } from '../../../src/mock-data/action-plans';
import { sampleBaselines, sampleEvents } from '../../../src/mock-data/impact';
import { users } from '../../../src/mock-data/users';
import { wageAssessments, wageReports } from '../../../src/mock-data/wage-reports';
import type { CollectionTypes } from '../../../src/shared/types';
import { SEED_ORDER, TABLES } from '../resources';
import type { Database } from './client';
import { config } from '../config';
import { hashPassword } from '../passwords';
import { documentFiles, events, kpiBaselines, kpiSnapshots, rolePermissions, sessions, users as userTable } from './schema';

/** The sample records (`src/mock-data`), with the IDs the docs and tests use. */
export const SEEDS: { [C in keyof CollectionTypes]: CollectionTypes[C][] } = {
  organizations, partners, suppliers, facilities, users, reportingCycles, reportingAssignments,
  wageReports, wageAssessments, regionalBenchmarks, supportingDocuments, activityLogs, methodologyVersions, templateVersions, actionPlans,
};

/**
 * Replaces every collection with the seed records and restores default role permissions, in one transaction.
 * Signs everyone out, except `keepSession` when its user still exists.
 */
export async function seedDatabase(db: Database, options: { keepSession?: typeof sessions.$inferSelect } = {}): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  // Sample accounts share the published demo password (development and demos only; see SEED_DEMO_PASSWORDS).
  const demoHash = config.seedDemoPasswords ? await hashPassword(config.demoPassword) : null;
  await db.transaction(async (tx) => {
    await tx.delete(sessions);
    await tx.delete(rolePermissions);
    await tx.delete(documentFiles);
    await tx.delete(events);
    await tx.delete(kpiSnapshots);
    await tx.delete(kpiBaselines);
    for (const collection of [...SEED_ORDER].reverse()) await tx.delete(TABLES[collection]);
    for (const collection of SEED_ORDER) {
      const records = SEEDS[collection];
      counts[collection] = records.length;
      // Each table's insert type accepts its entity (checked in resources.ts); the union here is too wide for TS to see that.
      if (records.length > 0) await tx.insert(TABLES[collection]).values(records as never[]);
    }
    // Sample usage history and baseline for the impact-metrics screen (marked sample).
    await tx.insert(events).values(sampleEvents.map((item) => ({ id: item.id, partnerId: item.partnerId ?? null, userId: item.userId ?? null, event: item.event, props: item.props, at: item.at })));
    await tx.insert(kpiBaselines).values(sampleBaselines.map((item) => ({ scope: item.partnerId ?? 'all', kpiKey: item.kpiKey, value: item.value, source: item.source, sample: item.sample, setBy: item.setBy, setAt: item.setAt })));
    if (demoHash) await tx.update(userTable).set({ passwordHash: demoHash });
    const keep = options.keepSession;
    if (keep && SEEDS.users.some((user) => user.id === keep.userId)) await tx.insert(sessions).values(keep);
  });
  return counts;
}
