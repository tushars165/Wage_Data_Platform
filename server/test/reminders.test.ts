import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { SEEDS } from '../src/db/seed';
import { startApp } from './helpers';

/** The open sample cycle and the day before its due date reminders start. */
const cycle = SEEDS.reportingCycles.find((item) => item.status === 'open')!;
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const AUTH = { authorization: 'Bearer test-cron-secret' };

describe('deadline reminders', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  before(async () => { t = await startApp(); });
  after(async () => { await t.close(); });
  const run = (today: string, headers: Record<string, string> = AUTH) => t.call({ url: `/api/cron/reminders?today=${today}`, headers });

  it('only runs for the scheduler', async () => {
    assert.equal((await run(cycle.dueDate, {})).statusCode, 403);
    assert.equal((await run(cycle.dueDate, { authorization: 'Bearer wrong' })).statusCode, 403);
  });

  it('sends nothing while the due date is far away', async () => {
    const result = (await run(shift(cycle.dueDate, -30))).json();
    assert.equal(result.emails, 0);
  });

  it('emails each supplier user once, a few days before the due date, in English and Chinese', async () => {
    const result = (await run(shift(cycle.dueDate, -3))).json();
    assert.ok(result.emails > 0, 'someone has an unsubmitted report in the open cycle');
    const mail = t.mails.at(-1)!;
    assert.match(mail.subject, /Wage reports to complete/);
    assert.match(mail.text, /in 3 days/);
    assert.match(mail.text, /还有 3 天/);
    assert.match(mail.text, /\/supplier\/reports/);
    const recipients = new Set(t.mails.map((item) => item.to));
    assert.ok([...recipients].every((to) => SEEDS.users.some((user) => user.email === to && user.role.startsWith('supplier'))), 'only supplier users');
    const again = (await run(shift(cycle.dueDate, -2))).json();
    assert.equal(again.emails, 0, 'the same reminder is not sent twice');
  });

  it('reminds again weekly once the report is overdue', async () => {
    const first = (await run(shift(cycle.dueDate, 1))).json();
    assert.ok(first.emails > 0);
    assert.match(t.mails.at(-1)!.text, /overdue since/);
    assert.equal((await run(shift(cycle.dueDate, 3))).json().emails, 0, 'not again in the same week');
    assert.ok((await run(shift(cycle.dueDate, 8))).json().emails > 0, 'again the next week');
  });
});
