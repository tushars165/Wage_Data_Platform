import { asc, eq } from 'drizzle-orm';
import { computeKpis } from '../../src/shared/impact/kpis';
import type { KpiBaseline, KpiKey, KpiResult, KpiSnapshot, UsageEvent } from '../../src/shared/impact/types';
import { loadSnapshot, type Snapshot } from './access';
import type { Database } from './db/client';
import { events, kpiBaselines, kpiSnapshots } from './db/schema';

/** `all` is the whole organization; any other scope is a partner ID. */
export const ALL_SCOPE = 'all';
const partnerOf = (scope: string) => (scope === ALL_SCOPE ? undefined : scope);

export async function loadEvents(db: Database): Promise<UsageEvent[]> {
  const rows = await db.select().from(events);
  return rows.map((row) => ({
    id: row.id, event: row.event as UsageEvent['event'], props: row.props, at: row.at,
    ...(row.partnerId ? { partnerId: row.partnerId } : {}), ...(row.userId ? { userId: row.userId } : {}),
  }));
}

export async function loadBaselines(db: Database): Promise<KpiBaseline[]> {
  const rows = await db.select().from(kpiBaselines);
  return rows.map((row) => ({
    kpiKey: row.kpiKey as KpiKey, value: row.value, source: row.source, sample: row.sample, setBy: row.setBy, setAt: row.setAt,
    ...(partnerOf(row.scope) ? { partnerId: row.scope } : {}),
  }));
}

export async function loadHistory(db: Database, scope: string): Promise<KpiSnapshot[]> {
  const rows = await db.select().from(kpiSnapshots).where(eq(kpiSnapshots.scope, scope)).orderBy(asc(kpiSnapshots.period), asc(kpiSnapshots.kpiKey));
  return rows.map((row) => ({
    kpiKey: row.kpiKey as KpiKey, period: row.period, value: row.value, trace: row.trace as KpiResult, calculatedAt: row.calculatedAt,
    ...(partnerOf(row.scope) ? { partnerId: row.scope } : {}),
  }));
}

/** The KPIs for one scope on one date, from the database. */
export function kpisFor(snapshot: Snapshot, usage: UsageEvent[], baselines: KpiBaseline[], scope: string, asOf: string): KpiResult[] {
  return computeKpis({ records: snapshot, events: usage, baselines, partnerId: partnerOf(scope) ?? null, asOf });
}

/**
 * The nightly KPI job (GET /api/cron/kpi-snapshots): one row per scope, KPI and month, recalculated each night
 * until the month ends. The trace stores the formula and inputs, so every stored value can be checked later.
 */
export async function writeKpiSnapshots(db: Database, asOf: string): Promise<{ scopes: number; rows: number }> {
  const [snapshot, usage, baselines] = await Promise.all([loadSnapshot(db), loadEvents(db), loadBaselines(db)]);
  const scopes = [ALL_SCOPE, ...snapshot.partners.map((partner) => partner.id)];
  const period = asOf.slice(0, 7);
  const calculatedAt = new Date().toISOString();
  let rows = 0;
  for (const scope of scopes) {
    for (const kpi of kpisFor(snapshot, usage, baselines, scope, asOf)) {
      const values = { scope, kpiKey: kpi.key, period, value: kpi.value, trace: { ...kpi, asOf }, calculatedAt };
      await db.insert(kpiSnapshots).values(values)
        .onConflictDoUpdate({ target: [kpiSnapshots.scope, kpiSnapshots.kpiKey, kpiSnapshots.period], set: { value: kpi.value, trace: values.trace, calculatedAt } });
      rows += 1;
    }
  }
  return { scopes: scopes.length, rows };
}
