import { inArray } from 'drizzle-orm';
import type { Facility, ReportingCycle, User, WageReport } from '../../src/shared/types';
import { getSupplierFacilityIds } from '../../src/shared/utils/supplier-scope';
import { loadSnapshot } from './access';
import { config } from './config';
import type { Database } from './db/client';
import { reminderLog } from './db/schema';
import { track } from './events';
import type { Mailer } from './mailer';

/** Reminders start this many days before a cycle's due date. */
export const DUE_SOON_DAYS = 7;

type Reason = 'due-soon' | 'overdue' | 'returned';
interface Item { key: string; reason: Reason; facility: Facility; cycle: ReportingCycle; report?: WageReport; days: number }

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/**
 * What each supplier user should be reminded of today, for open cycles:
 * - a report not yet submitted, from DUE_SOON_DAYS before the due date (once);
 * - a report still not submitted after the due date (once a week);
 * - a report a reviewer returned for corrections (once per return).
 * Each item has a key; an item whose key is in the reminder log was already sent.
 */
function remindersFor(user: User, facilities: Facility[], cycles: ReportingCycle[], assignments: Array<{ id: string; facilityId: string; cycleId: string }>, reports: WageReport[], today: string): Item[] {
  const inScope = getSupplierFacilityIds(user, facilities);
  const items: Item[] = [];
  for (const assignment of assignments) {
    const cycle = cycles.find((item) => item.id === assignment.cycleId);
    const facility = facilities.find((item) => item.id === assignment.facilityId);
    if (!cycle || cycle.status !== 'open' || !facility || !inScope.has(facility.id)) continue;
    const report = reports.find((item) => item.assignmentId === assignment.id);
    if (report?.status === 'submitted' || report?.status === 'approved') continue;
    const days = daysBetween(today, cycle.dueDate);
    if (report?.status === 'returned') items.push({ key: `${assignment.id}:returned:${report.reviewedAt ?? report.updatedAt}:${user.id}`, reason: 'returned', facility, cycle, report, days });
    else if (days < 0) items.push({ key: `${assignment.id}:overdue:week-${Math.floor(-days / 7)}:${user.id}`, reason: 'overdue', facility, cycle, report, days });
    else if (days <= DUE_SOON_DAYS) items.push({ key: `${assignment.id}:due-soon:${user.id}`, reason: 'due-soon', facility, cycle, report, days });
  }
  return items;
}

/** One email per user listing everything to do, in English and Chinese (the app's two languages). */
function emailFor(user: User, items: Item[]): { subject: string; text: string } {
  const line = (item: Item) => {
    const place = `${item.facility.name} · ${item.cycle.name}`;
    if (item.reason === 'returned') return { en: `- ${place}: returned for corrections${item.report?.reviewComment ? ` ("${item.report.reviewComment}")` : ''}`, zh: `- ${place}：已退回修改${item.report?.reviewComment ? `（“${item.report.reviewComment}”）` : ''}` };
    if (item.reason === 'overdue') return { en: `- ${place}: overdue since ${item.cycle.dueDate}`, zh: `- ${place}：已于 ${item.cycle.dueDate} 逾期` };
    return { en: `- ${place}: due ${item.cycle.dueDate} (${item.days === 0 ? 'today' : `in ${item.days} day${item.days === 1 ? '' : 's'}`})`, zh: `- ${place}：截止日期 ${item.cycle.dueDate}（${item.days === 0 ? '今天' : `还有 ${item.days} 天`}）` };
  };
  const lines = items.map(line);
  const link = `${config.appUrl}/supplier/reports`;
  return {
    subject: `Wage reports to complete (${items.length}) / 待完成的工资报告（${items.length}）`,
    text: [`Hello ${user.name},`, '', 'These wage reports need your attention:', ...lines.map((item) => item.en), '', `Open your reports: ${link}`, '', '---', '',
      `${user.name}，您好：`, '', '以下工资报告需要您处理：', ...lines.map((item) => item.zh), '', `打开报告：${link}`].join('\n'),
  };
}

/**
 * The daily reminder job (GET /api/cron/reminders, run by Vercel Cron). Sends each supplier user at most one email,
 * with only reminders not sent before, and records what was sent. Returns how many emails went out.
 */
export async function sendDueReminders(db: Database, mailer: Mailer, today: string): Promise<{ emails: number; reminders: number }> {
  const snapshot = await loadSnapshot(db);
  const suppliers = snapshot.users.filter((user) => user.active !== false && user.role.startsWith('supplier'));
  const planned = suppliers.map((user) => ({ user, items: remindersFor(user, snapshot.facilities, snapshot.reportingCycles, snapshot.reportingAssignments, snapshot.wageReports, today) }));
  const keys = planned.flatMap((entry) => entry.items.map((item) => item.key));
  const sent = new Set(keys.length ? (await db.select({ key: reminderLog.key }).from(reminderLog).where(inArray(reminderLog.key, keys))).map((row) => row.key) : []);
  let emails = 0; let reminders = 0;
  for (const { user, items } of planned) {
    const fresh = items.filter((item) => !sent.has(item.key));
    if (fresh.length === 0) continue;
    try {
      await mailer.send({ to: user.email, ...emailFor(user, fresh) });
    } catch (error) {
      console.error(JSON.stringify({ msg: 'Reminder email failed', userId: user.id, error: String(error) }));
      continue; // not logged, so tomorrow's run tries again
    }
    const now = new Date().toISOString();
    await db.insert(reminderLog).values(fresh.map((item) => ({ key: item.key, userId: user.id, sentAt: now }))).onConflictDoNothing();
    emails += 1; reminders += fresh.length;
    const partnerId = snapshot.suppliers.find((item) => item.id === user.supplierId)?.partnerId;
    await track(db, 'reminder_sent', { userId: user.id, partnerId, props: { reminders: fresh.length, channel: 'email' } });
  }
  return { emails, reminders };
}
