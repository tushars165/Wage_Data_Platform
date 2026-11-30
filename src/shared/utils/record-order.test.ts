import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newestFirst } from './record-order';

const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id);

describe('newest first', () => {
  it('puts records with a creation time first, newest at the top', () => {
    const rows = [{ id: 'sup-001' }, { id: 'sup-008', createdAt: '2026-11-19T10:00:00Z' }, { id: 'sup-007', createdAt: '2026-11-20T09:00:00Z' }, { id: 'sup-003' }];
    assert.deepEqual(ids(newestFirst(rows)), ['sup-007', 'sup-008', 'sup-003', 'sup-001']);
  });

  it('falls back to the number in the ID, which counts up as records are added', () => {
    assert.deepEqual(ids(newestFirst([{ id: 'sup-002' }, { id: 'sup-010' }, { id: 'sup-009' }])), ['sup-010', 'sup-009', 'sup-002']);
    assert.deepEqual(ids(newestFirst([{ id: 'cycle-2025-02' }, { id: 'cycle-2026-01' }, { id: 'cycle-2025-01' }])), ['cycle-2026-01', 'cycle-2025-02', 'cycle-2025-01']);
  });

  it('keeps the original order for IDs that cannot be compared', () => {
    assert.deepEqual(ids(newestFirst([{ id: 'user-org-admin' }, { id: 'user-partner-admin' }, { id: 'user-supplier-user' }])), ['user-org-admin', 'user-partner-admin', 'user-supplier-user']);
  });

  it('uses assignedAt and addedAt as creation times, and a picker for wrapped rows', () => {
    const rows = [{ assignment: { id: 'assign-001', assignedAt: '2025-01-10T09:00:00Z' } }, { assignment: { id: 'assign-020', assignedAt: '2026-01-12T09:00:00Z' } }];
    assert.deepEqual(newestFirst(rows, (row) => row.assignment).map((row) => row.assignment.id), ['assign-020', 'assign-001']);
    assert.deepEqual(ids(newestFirst([{ id: 'doc-1', addedAt: '2026-01-01T00:00:00Z' }, { id: 'doc-2', addedAt: '2026-03-01T00:00:00Z' }])), ['doc-2', 'doc-1']);
  });
});
