import { useEffect, useState, type FormEvent } from 'react';
import { Gauge, RefreshCw, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { getApiClient, isApiError, useApiQuery } from '../../../shared/api';
import { FilterSelect } from '../../../shared/components/FilterSelect';
import { Skeleton } from '../../../shared/components/Loaders';
import { ADOPTION_WINDOW_DAYS } from '../../../shared/impact/kpis';
import type { KpiKey, KpiResult, KpiSnapshot } from '../../../shared/impact/types';
import { AdminEmptyState, AdminPageHeader } from '../components/AdminPrimitives';
import '../i18n';
import '../admin-portal.css';

/** KPIs on the "Value delivered" panel; the rest are platform KPIs. */
const VALUE_KEYS: KpiKey[] = ['hours-saved', 'reports-processed', 'workers-covered'];
/** KPIs shown in the monthly history table. */
const HISTORY_KEYS: KpiKey[] = ['on-time-pct', 'avg-report-minutes', 'reports-processed', 'hours-saved'];

/**
 * Impact metrics (BF-0). Organization admins see the whole organization or one partner; partner admins see their
 * own partner's "value delivered". Every number shows its formula and inputs; sample data is labelled.
 */
export function AdminImpactPage() {
  const { t, i18n } = useTranslation('admin');
  const { user } = useSession();
  const [scope, setScope] = useState<string | undefined>(undefined);
  const { data, error, loading, reload } = useApiQuery(() => getApiClient().getImpact(scope), [scope]);
  const number = (value: number) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(value);
  const format = (kpi: Pick<KpiResult, 'unit' | 'value'>) => kpi.value === null ? '—' : t(`impact.units.${kpi.unit}`, { value: number(kpi.value) });

  if (error) return <div className="admin-page"><AdminPageHeader title={t('impact.title')} subtitle={t('impact.subtitle')} />
    <AdminEmptyState title={t('impact.loadFailed')} description={error.message} action={<button type="button" className="admin-secondary-button" onClick={reload}><RefreshCw size={15} />{t('impact.retry')}</button>} /></div>;
  if (loading && !data) return <div className="admin-page"><AdminPageHeader title={t('impact.title')} subtitle={t('impact.subtitle')} /><Skeleton /></div>;
  if (!data) return null;

  const byKey = new Map(data.kpis.map((kpi) => [kpi.key, kpi]));
  const valueKpis = VALUE_KEYS.map((key) => byKey.get(key)!).filter(Boolean);
  const platformKpis = data.kpis.filter((kpi) => !VALUE_KEYS.includes(kpi.key));
  const anySample = data.kpis.some((kpi) => kpi.sample);
  const baseline = data.baselines.find((item) => item.kpiKey === 'avg-report-minutes' && (item.partnerId ?? 'all') === data.scope)
    ?? data.baselines.find((item) => item.kpiKey === 'avg-report-minutes' && !item.partnerId);

  return <div className="admin-page impact-page">
    <AdminPageHeader title={t('impact.title')} subtitle={t('impact.subtitle')} action={data.scopes.length > 1
      ? <FilterSelect label={t('impact.scope')} icon={Gauge} value={data.scope} onChange={(event) => setScope(event.target.value)}>
        {data.scopes.map((item) => <option key={item.id} value={item.id}>{item.id === 'all' ? t('impact.allPartners') : item.name}</option>)}
      </FilterSelect>
      : undefined} />
    {anySample && <p className="impact-sample-note" role="note"><span className="admin-sample-chip">{t('impact.sample')}</span>{t('impact.sampleNote')}</p>}

    <section className="admin-card" aria-labelledby="impact-value">
      <div className="admin-card-heading"><h2 id="impact-value">{t('impact.valueTitle')}</h2><p>{t('impact.valueSubtitle', { date: data.asOf })}</p></div>
      <div className="impact-grid">{valueKpis.map((kpi) => <KpiCard key={kpi.key} kpi={kpi} text={format(kpi)} />)}</div>
    </section>

    <section className="admin-card" aria-labelledby="impact-platform">
      <div className="admin-card-heading"><h2 id="impact-platform">{t('impact.platformTitle')}</h2><p>{t('impact.platformSubtitle')}</p></div>
      <div className="impact-grid">{platformKpis.map((kpi) => <KpiCard key={kpi.key} kpi={kpi} text={format(kpi)} />)}</div>
    </section>

    {user?.role === 'organization-admin' && <BaselineForm scope={data.scope} current={baseline} onSaved={reload} />}
    {user?.role !== 'organization-admin' && baseline && <section className="admin-card"><div className="admin-card-heading"><h2>{t('impact.baselineTitle')}</h2></div>
      <p>{t('impact.baselineReadOnly', { value: number(baseline.value), source: baseline.source })}</p></section>}

    <HistoryTable history={data.history} format={format} />
  </div>;
}

function KpiCard({ kpi, text }: { kpi: KpiResult; text: string }) {
  const { t } = useTranslation('admin');
  const inputs = Object.entries(kpi.inputs);
  return <article className={`impact-kpi${kpi.value === null ? ' is-empty' : ''}`}>
    <h3>{t(`impact.kpis.${kpi.key}`)}{kpi.sample && <span className="admin-sample-chip">{t('impact.sample')}</span>}</h3>
    <p className="impact-kpi-value">{text}</p>
    {kpi.unavailableReason === 'needs-feature' && <p className="impact-kpi-note">{t('impact.needsFeature', { feature: kpi.needsFeature })}</p>}
    {kpi.unavailableReason === 'no-data' && <p className="impact-kpi-note">{t(`impact.noData.${kpi.key}`, { defaultValue: t('impact.noData.default') })}</p>}
    <details className="impact-trace"><summary>{t('impact.howWorkedOut')}</summary>
      <p>{t(`impact.formulas.${kpi.key}`, { defaultValue: kpi.formula, days: ADOPTION_WINDOW_DAYS })}</p>
      {inputs.length > 0 && <dl>{inputs.map(([name, value]) => <div key={name}><dt>{t(`impact.inputs.${name}`, { defaultValue: name })}</dt><dd>{value === null ? '—' : String(value)}</dd></div>)}</dl>}
    </details>
  </article>;
}

function BaselineForm({ scope, current, onSaved }: { scope: string; current?: { value: number; source: string; sample: boolean; partnerId?: string }; onSaved: () => void }) {
  const { t } = useTranslation('admin');
  const [value, setValue] = useState('');
  const [source, setSource] = useState('');
  const [sample, setSample] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // Fill the form with the stored baseline when it changes (another scope, or after a save).
  useEffect(() => {
    setValue(current ? String(current.value) : '');
    setSource(current?.source ?? '');
    setSample(current?.sample ?? false);
  }, [scope, current?.value, current?.source, current?.sample]);
  useEffect(() => { setMessage(null); }, [scope]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const minutes = Number(value);
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 100_000) { setMessage({ kind: 'error', text: t('impact.baselineInvalid') }); return; }
    if (source.trim().length < 3) { setMessage({ kind: 'error', text: t('impact.baselineSourceRequired') }); return; }
    setSaving(true);
    try {
      await getApiClient().saveKpiBaseline('avg-report-minutes', { scope, value: minutes, source: source.trim(), sample });
      setMessage({ kind: 'ok', text: t('impact.baselineSaved') });
      onSaved();
    } catch (error) {
      setMessage({ kind: 'error', text: isApiError(error) ? error.message : t('impact.baselineFailed') });
    } finally { setSaving(false); }
  };

  const inherited = current && scope !== 'all' && !current.partnerId;
  return <section className="admin-card" aria-labelledby="impact-baseline">
    <div className="admin-card-heading"><h2 id="impact-baseline">{t('impact.baselineTitle')}</h2><p>{t('impact.baselineHint')}</p></div>
    {inherited && <p className="impact-kpi-note">{t('impact.baselineInherited')}</p>}
    <form className="impact-baseline-form" onSubmit={(event) => void submit(event)} noValidate>
      <label><span>{t('impact.baselineMinutes')}</span><input type="number" min={1} max={100000} inputMode="numeric" value={value} onChange={(event) => setValue(event.target.value)} /></label>
      <label className="impact-baseline-source"><span>{t('impact.baselineSource')}</span><input type="text" maxLength={200} value={source} onChange={(event) => setSource(event.target.value)} placeholder={t('impact.baselineSourcePlaceholder')} /></label>
      <label className="impact-baseline-check"><input type="checkbox" checked={sample} onChange={(event) => setSample(event.target.checked)} /><span>{t('impact.baselineSample')}</span></label>
      <button type="submit" className="admin-primary-button" disabled={saving}><Save size={15} />{t('save')}</button>
    </form>
    {message && <p className={message.kind === 'ok' ? 'admin-toast' : 'admin-form-error'} role={message.kind === 'ok' ? 'status' : 'alert'}>{message.text}</p>}
  </section>;
}

function HistoryTable({ history, format }: { history: KpiSnapshot[]; format: (kpi: Pick<KpiResult, 'unit' | 'value'>) => string }) {
  const { t } = useTranslation('admin');
  const periods = [...new Set(history.map((item) => item.period))].sort().reverse();
  return <section className="admin-card" aria-labelledby="impact-history">
    <div className="admin-card-heading"><h2 id="impact-history">{t('impact.historyTitle')}</h2><p>{t('impact.historySubtitle')}</p></div>
    {periods.length === 0 ? <AdminEmptyState variant="compact" text={t('impact.historyEmpty')} /> : <div className="admin-table-scroll"><table className="admin-table">
      <thead><tr><th scope="col">{t('impact.period')}</th>{HISTORY_KEYS.map((key) => <th scope="col" key={key}>{t(`impact.kpis.${key}`)}</th>)}</tr></thead>
      <tbody>{periods.map((period) => <tr key={period}><th scope="row">{period}</th>{HISTORY_KEYS.map((key) => {
        const item = history.find((entry) => entry.period === period && entry.kpiKey === key);
        return <td key={key}>{item ? format({ unit: item.trace.unit, value: item.value }) : '—'}</td>;
      })}</tr>)}</tbody>
    </table></div>}
  </section>;
}
