import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useTranslation } from 'react-i18next';
import type { ChartSpec, MethodologyResult } from '../methodology';
import './methodology-charts.css';

const SERIES_COLORS: Record<string, string> = {
  countedWage: 'var(--primary)', baseWage: 'var(--primary)', overtimePay: 'var(--info)', allowances: 'var(--success)', bonuses: 'var(--violet)',
  inKindCounted: 'var(--warning)', inKindExcess: 'var(--destructive)', netPay: 'var(--success)', deductions: 'var(--muted-foreground)',
};

function money(value: number, currency: string): string {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); }
  catch { return `${value.toLocaleString()} ${currency}`; }
}

/** Draws the charts a methodology returned. The charts are plain data, so a new methodology can add one without any change here. */
export function MethodologyCharts({ result, scopeLabel }: { result: MethodologyResult; /** Names for worker categories that carry their own wording; others use the built-in short names. */ scopeLabel?: (scopeId: string) => string | undefined }) {
  const { t } = useTranslation('common');
  const { currency } = result;
  const draw = (chart: ChartSpec) => {
    const data = chart.data.map((item) => ({ ...item, name: scopeLabel?.(String(item.scope)) ?? t(`methodology.scopes.${String(item.scope)}`, { defaultValue: String(item.scope) }) }));
    return <figure className="methodology-chart-card" key={chart.id}>
      <figcaption><h3>{t(chart.titleKey)}</h3><p>{t(chart.hintKey)}</p></figcaption>
      <div className="methodology-chart-plot" role="img" aria-label={`${t(chart.titleKey)}. ${t(chart.hintKey)}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} axisLine={{ stroke: 'var(--border)' }} tickLine={false} interval={0} />
            <YAxis tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} axisLine={false} tickLine={false} width={52} />
            <Tooltip formatter={(value) => money(Number(value), currency)} contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--foreground)' }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {chart.reference && <ReferenceLine y={chart.reference.value} ifOverflow="extendDomain" stroke="var(--destructive)" strokeDasharray="5 4" label={{ value: t(chart.reference.labelKey), fill: 'var(--muted-foreground)', fontSize: 10, position: 'insideTopRight' }} />}
            {chart.series.map((series) => <Bar key={series.key} dataKey={series.key} name={t(series.labelKey)} fill={SERIES_COLORS[series.key] ?? 'var(--primary)'} stackId={chart.type === 'stacked' ? 'stack' : undefined} maxBarSize={56} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>;
  };
  return <div className="methodology-charts">{result.charts.map(draw)}</div>;
}
