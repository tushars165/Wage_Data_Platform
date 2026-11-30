import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

export function Spinner({ size = 16, className = '' }: { size?: number; className?: string }) {
  return <span className={`spinner ${className}`.trim()} style={{ width: size, height: size }} aria-hidden="true" />;
}

export function Skeleton({ width, height = 14, radius, className = '', style }: { width?: number | string; height?: number | string; radius?: number | string; className?: string; style?: CSSProperties }) {
  return <span className={`skeleton ${className}`.trim()} style={{ width, height, borderRadius: radius, ...style }} aria-hidden="true" />;
}

export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return <div className="skeleton-table" aria-hidden="true">
    <div className="skeleton-table-head">{Array.from({ length: columns }, (_, index) => <Skeleton key={index} height={11} width={`${55 + ((index * 13) % 30)}%`} />)}</div>
    {Array.from({ length: rows }, (_, row) => <div className="skeleton-table-row" key={row} style={{ gridTemplateColumns: `1.6fr repeat(${columns - 1}, 1fr)` }}>
      {Array.from({ length: columns }, (_, column) => column === 0
        ? <div className="skeleton-cell-main" key={column}><Skeleton width={34} height={34} radius="50%" /><div><Skeleton width="70%" height={12} /><Skeleton width="40%" height={10} style={{ marginTop: 6 }} /></div></div>
        : <Skeleton key={column} height={12} width={`${50 + ((row * 7 + column * 11) % 35)}%`} />)}
    </div>)}
  </div>;
}

/** Full-page route fallback: header, KPI tiles and a table skeleton. */
export function PageLoader() {
  const { t } = useTranslation();
  return <div className="page-loader" role="status" aria-live="polite" aria-busy="true">
    <span className="sr-only">{t('loading')}</span>
    <div className="page-loader-head"><div><Skeleton width={240} height={24} radius={6} /><Skeleton width={360} height={13} style={{ marginTop: 10 }} /></div><Skeleton width={120} height={38} radius={8} /></div>
    <div className="page-loader-kpis">{Array.from({ length: 4 }, (_, index) => <div className="skeleton-card" key={index}><Skeleton width={46} height={46} radius={14} /><Skeleton width="55%" height={11} style={{ marginTop: 16 }} /><Skeleton width="35%" height={26} style={{ marginTop: 10 }} /><Skeleton height={6} radius={99} style={{ marginTop: 14 }} /></div>)}</div>
    <div className="skeleton-card"><TableSkeleton rows={5} columns={5} /></div>
  </div>;
}
