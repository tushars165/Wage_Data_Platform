import type { TFunction } from 'i18next';
import i18n from '../../../shared/i18n';
import { getCatalogue } from '../../../shared/measures';
import type { MethodologyResult } from '../../../shared/methodology';
import { buildReportWorkbook, buildTableWorkbook, downloadBlob, reportWorkbookText, type AssessmentSheet } from '../../../shared/spreadsheet';
import type { Facility, ReportingCycle, Supplier, WageAssessment, WageReport } from '../../../shared/types';
import '../../supplier-portal/i18n'; // registers the `supplier` texts (question and category names) used inside the workbook

/** Workbook text uses the supplier-portal translations, in the language currently selected. */
const supplierT = () => i18n.getFixedT(i18n.language, 'supplier');

/**
 * Download one report as the same workbook suppliers use, filled with their answers (and calculated rows as formulas),
 * plus an Assessment sheet when a result exists. Only reports with detailed answers can be exported this way.
 */
export async function exportReportWorkbook(report: WageReport, facility: Facility, cycle: ReportingCycle, currency: string, t: TFunction, result?: MethodologyResult): Promise<void> {
  if (!report.measureValues) return;
  const catalogue = getCatalogue(report.catalogueVersion); // the template the report was filled in under
  const text = reportWorkbookText((key, options) => String(supplierT()(key, options as never)), catalogue, i18n.language);
  const f = result?.facility;
  const assessment: AssessmentSheet | undefined = result && f ? { title: t('excel.assessmentTitle'), rows: [
    [t('excel.methodology'), result.methodologyId], [t('excel.version'), result.version], [t('excel.benchmark'), `${result.benchmarkAmount} ${result.currency}`],
    [t('excel.counted'), f.countedWage], [t('excel.gapAmount'), f.gapAmount], [t('excel.gapPercent'), f.gapPercent], [t('excel.result'), t(`assessmentStates.${f.status}`)],
    [t('excel.inKindTotal'), f.inKindTotal], [t('excel.inKindCounted'), f.inKindCounted], [t('excel.inKindCap'), f.inKindCap],
  ] } : undefined;
  const blob = await buildReportWorkbook({ assignmentId: report.assignmentId, facilityId: facility.id, facilityName: facility.name, cycleId: cycle.id, cycleName: cycle.name, currency }, text, catalogue, report.measureValues, assessment);
  downloadBlob(blob, `wage-report-${facility.id}-${cycle.id}.xlsx`);
}

export interface SummaryRow { supplier: Supplier; facility: Facility; cycle: ReportingCycle; report?: WageReport; assessment?: WageAssessment; }

/** One line per assignment (the rows currently shown on the reports screen), for the partner's own analysis in Excel. */
export async function exportReportsSummary(rows: SummaryRow[], t: TFunction): Promise<void> {
  const c = (key: string) => t(`excel.cols.${key}`);
  const headers = ['supplier', 'facility', 'country', 'region', 'cycle', 'period', 'status', 'updated', 'headcount', 'currency', 'gross', 'net', 'counted', 'benchmark', 'gap', 'assessment', 'methodology'].map(c);
  const body = rows.map(({ supplier, facility, cycle, report, assessment }) => [
    supplier.name, facility.name, facility.country, facility.region, cycle.name, `${cycle.period} ${cycle.year}`, t(`statuses.${report?.status ?? 'not-started'}`), report ? report.updatedAt.slice(0, 10) : null,
    report ? report.workerCategories.reduce((sum, item) => sum + item.headcount, 0) : null, assessment?.benchmarkCurrency ?? report?.wageComponents[0]?.currency ?? null,
    assessment?.grossWage ?? null, assessment?.netWage ?? null, assessment?.countedWage ?? assessment?.grossWage ?? null, assessment?.benchmarkAmount ?? null, assessment?.gapPercent ?? null,
    assessment ? t(`assessmentStates.${assessment.status}`) : null, assessment ? `${assessment.methodologyVersion ?? '1.0.0'}` : null,
  ]);
  downloadBlob(await buildTableWorkbook(t('excel.summarySheet'), headers, body), 'wage-reports-summary.xlsx');
}
