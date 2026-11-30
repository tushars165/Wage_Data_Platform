import type { KpiBaseline, UsageEvent } from '../shared/impact/types';
import { suppliers } from './suppliers';
import { wageReports } from './wage-reports';

/**
 * SAMPLE / ILLUSTRATIVE usage history for the impact-metrics screen (BF-0), so the demo shows numbers before anyone
 * has used it. Every event carries `sample: true` and every KPI built from them is labelled as sample.
 */
const partnerOf = (supplierId: string) => suppliers.find((item) => item.id === supplierId)?.partnerId;

/** Editing minutes per submitted sample report (varied, to look like real use). */
const SAMPLE_MINUTES: Record<string, number> = {
  'report-001': 95, 'report-004': 140, 'report-006': 210, 'report-007': 185, 'report-008': 160, 'report-009': 230, 'report-010': 175,
  'report-013': 70, 'report-014': 55, 'report-015': 120, 'report-016': 90, 'report-018': 110,
};
/** Sample reports filled with the payroll import, and with "copy last cycle". */
const SAMPLE_IMPORTS: Record<string, 'xlsx' | 'csv'> = { 'report-013': 'xlsx', 'report-014': 'csv', 'report-016': 'xlsx' };
const SAMPLE_COPIES: Record<string, string> = { 'report-001': 'report-006', 'report-015': 'report-009' };

export const sampleEvents: UsageEvent[] = wageReports.flatMap((report) => {
  const minutes = SAMPLE_MINUTES[report.id];
  if (!report.submittedAt || minutes === undefined) return [];
  const partnerId = partnerOf(report.supplierId);
  const base = { partnerId, at: report.submittedAt };
  const list: UsageEvent[] = [{ ...base, id: `evt-sample-${report.id}-time`, event: 'report_time_spent', props: { reportId: report.id, minutes, sample: true } }];
  const format = SAMPLE_IMPORTS[report.id];
  if (format) list.push({ ...base, id: `evt-sample-${report.id}-import`, event: 'import_used', props: { reportId: report.id, format, categories: report.workerCategories.length, sample: true } });
  const from = SAMPLE_COPIES[report.id];
  if (from) list.push({ ...base, id: `evt-sample-${report.id}-copy`, event: 'copy_last_used', props: { reportId: report.id, fromReportId: from, sample: true } });
  return list;
});

export const sampleBaselines: KpiBaseline[] = [{
  kpiKey: 'avg-report-minutes', value: 360, sample: true, setBy: 'user-org-admin', setAt: '2025-01-05T09:00:00Z',
  source: 'Sample / illustrative: suppliers\' estimate of time per report with spreadsheets and email, before the platform',
}];
