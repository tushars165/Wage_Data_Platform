import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { MeasureTable } from '../../supplier-portal/components/MeasureTable';
import { emptyFormValues, type WageReportFormValues } from '../../supplier-portal/types/wage-report-form';
import { computeAll, facilityTotals, sectionHint, sectionMeasures, sectionTitle, type MeasureCatalogue } from '../../../shared/measures';
import '../../supplier-portal/i18n';
import '../../supplier-portal/supplier-portal.css';

/** What a supplier will see: one step per section, with the same table the wizard uses. Typed values here are not saved anywhere. */
export function TemplatePreview({ catalogue }: { catalogue: MeasureCatalogue }) {
  const { t, i18n } = useTranslation('supplier');
  const form = useForm<WageReportFormValues>({ defaultValues: emptyFormValues(catalogue) });
  const [index, setIndex] = useState(0);
  const section = catalogue.sections[index];
  const computed = computeAll(form.watch('values') ?? {}, catalogue);
  const totals = facilityTotals(computed, catalogue);
  if (!section) return null;
  return <div className="qe-preview">
    <div className="qe-preview-steps" role="tablist">{catalogue.sections.map((item, i) => <button key={item.id} type="button" role="tab" aria-selected={i === index} className={i === index ? 'active' : ''} onClick={() => setIndex(i)}>{i + 1}. {sectionTitle(item, i18n.language, t as never)}</button>)}</div>
    <h3>{sectionTitle(section, i18n.language, t as never)}</h3>
    <p className="field-hint">{sectionHint(section, i18n.language, t as never)}</p>
    <MeasureTable catalogue={catalogue} language={i18n.language} measures={sectionMeasures(catalogue, section.id)} computed={computed} totals={totals} currency="EUR" t={t} register={form.register} />
  </div>;
}
