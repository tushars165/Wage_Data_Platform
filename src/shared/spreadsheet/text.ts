import { categoryLabelById, measureLabel, sectionTitle, type MeasureCatalogue } from '../measures';
import type { ReportWorkbookText } from './report-workbook';

/** Translation function for the `supplier` namespace, where the workbook strings live. */
type T = (key: string, options?: Record<string, unknown>) => string;

/** All workbook text in the active language. Question, section and category names come from the template (own wording, or the built-in translations). */
export function reportWorkbookText(t: T, catalogue: MeasureCatalogue, language: string): ReportWorkbookText {
  return {
    reportSheet: t('excel.reportSheet'), infoSheet: t('excel.infoSheet'), assessmentSheet: t('excel.assessmentSheet'),
    banner: t('excel.banner'), measureHeader: t('excel.measureHeader'), calculated: t('excel.calculatedWord'), facilityAverage: t('excel.facilityAverage'), invalidNumber: t('excel.invalidNumber'),
    info: { facility: t('excel.infoFacility'), cycle: t('excel.infoCycle'), currency: t('excel.infoCurrency'), generatedAt: t('excel.infoGenerated'), instructionsTitle: t('excel.instructionsTitle'),
      instructions: [t('excel.instruction1'), t('excel.instruction2'), t('excel.instruction3'), t('excel.instruction4')] },
    measure: (id) => { const def = catalogue.measures.find((item) => item.id === id); return def ? measureLabel(def, language, t) : id; },
    category: (id) => categoryLabelById(catalogue, id, language, t),
    section: (id) => { const section = catalogue.sections.find((item) => item.id === id); return section ? sectionTitle(section, language, t) : id; },
  };
}
