import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { SHARED_ACTIONS, STAFF_ACTIONS, activityActionProblem } from './activity-actions';

/** Every source file under `dir` (screens and services), tests excluded. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/**
 * Action names the screens record: every quoted name passed to `logAdminActivity(actor, <action>, …)`, including
 * names picked by a condition (`id ? 'x-updated' : 'x-created'`), and every `action: '…'` in an activity-log record.
 */
function recordedActions(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of sourceFiles(join(process.cwd(), 'src'))) {
    const text = readFileSync(file, 'utf8');
    for (const call of text.matchAll(/logAdminActivity\(\s*[^,]+,\s*([^,]+),/g)) {
      for (const name of call[1]!.matchAll(/'([a-z-]+)'/g)) found.set(name[1]!, file);
    }
    for (const record of text.matchAll(/upsertRecord\('activityLogs',[^;]*?action:\s*([^,]+),/g)) {
      for (const name of record[1]!.matchAll(/'([a-z-]+)'/g)) found.set(name[1]!, file);
    }
  }
  return found;
}

describe('activity log actions', () => {
  it('allows every action the screens record (otherwise the server refuses the entry)', () => {
    const found = recordedActions();
    assert.ok(found.size >= 15, `expected to find the recorded actions, found ${found.size}`);
    const missing = [...found].filter(([action]) => activityActionProblem({ role: 'organization-admin' }, action) !== null);
    assert.deepEqual(missing, [], 'add these to STAFF_ACTIONS or SHARED_ACTIONS in activity-actions.ts');
  });

  it('keeps staff actions away from suppliers and workflow events away from everyone', () => {
    assert.equal(activityActionProblem({ role: 'supplier-admin' }, STAFF_ACTIONS[0]) !== null, true);
    assert.equal(activityActionProblem({ role: 'supplier-admin' }, SHARED_ACTIONS[0]), null);
    assert.notEqual(activityActionProblem({ role: 'organization-admin' }, 'report-approved'), null);
  });
});
