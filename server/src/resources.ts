import type { PgTable } from 'drizzle-orm/pg-core';
import { COLLECTIONS, RESOURCE_PATHS, type Collection, type EntityOf } from '../../src/shared/api/contract';
import * as schema from './db/schema';

/** The table behind each API collection. Same keys as the contract, so a missing table fails type-checking. */
export const TABLES = {
  organizations: schema.organizations,
  partners: schema.partners,
  suppliers: schema.suppliers,
  facilities: schema.facilities,
  users: schema.users,
  reportingCycles: schema.reportingCycles,
  reportingAssignments: schema.reportingAssignments,
  wageReports: schema.wageReports,
  wageAssessments: schema.wageAssessments,
  regionalBenchmarks: schema.regionalBenchmarks,
  supportingDocuments: schema.supportingDocuments,
  activityLogs: schema.activityLogs,
  methodologyVersions: schema.methodologyVersions,
  templateVersions: schema.templateVersions,
  actionPlans: schema.actionPlans,
} satisfies { [C in Collection]: PgTable };

/**
 * Insert order that respects foreign keys (parents first). Delete in reverse.
 * Compile-time check: each table accepts its contract entity, so the schema cannot drift from `src/shared/types`.
 */
export const SEED_ORDER = [
  'organizations', 'partners', 'suppliers', 'facilities', 'users', 'reportingCycles', 'reportingAssignments',
  'wageReports', 'wageAssessments', 'regionalBenchmarks', 'supportingDocuments', 'activityLogs', 'methodologyVersions', 'templateVersions', 'actionPlans',
] as const satisfies readonly Collection[];

/** Names of collections whose entity type does not fit its table. Must stay `never`. */
type SchemaDrift = { [C in Collection]: EntityOf<C> extends (typeof TABLES)[C]['$inferInsert'] ? never : C }[Collection];
const schemaMatchesContract: [SchemaDrift] extends [never] ? true : SchemaDrift = true;
void schemaMatchesContract;

/** Fields whose `null` is part of the contract. Every other null column is an absent optional field. */
const NULL_IS_VALUE: Partial<Record<Collection, ReadonlySet<string>>> = {
  regionalBenchmarks: new Set(['effectiveTo']),
};

/** Server-only columns. Never part of an API response or accepted in a request body. */
export const HIDDEN_FIELDS: Partial<Record<Collection, ReadonlySet<string>>> = {
  users: new Set(['passwordHash']),
};

/** Database row -> contract entity: drops server-only columns and absent optional fields, so responses match the shared entity types exactly. */
export function toEntity<C extends Collection>(collection: C, row: Record<string, unknown>): EntityOf<C> {
  const keep = NULL_IS_VALUE[collection];
  const hidden = HIDDEN_FIELDS[collection];
  const entity: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (hidden?.has(key)) continue;
    if (value === null && !keep?.has(key)) continue;
    entity[key] = value;
  }
  return entity as unknown as EntityOf<C>;
}

/** URL segment -> collection, for routing. */
export const COLLECTION_BY_PATH = new Map<string, Collection>(COLLECTIONS.map((collection) => [RESOURCE_PATHS[collection], collection]));
