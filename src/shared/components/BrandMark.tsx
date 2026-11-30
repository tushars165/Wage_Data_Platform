/**
 * The platform's mark: pay bars measured against a living-wage benchmark line (below, near, above).
 * Same drawing as `app/icon.svg` (the browser icon). `tone="light"` is for blue backgrounds, such as the sign-in panel.
 */
export function BrandMark({ size = 32, tone = 'solid' }: { size?: number; tone?: 'solid' | 'light' }) {
  return <svg className={`brand-logo brand-logo-${tone}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
    <rect className="brand-logo-tile" width="64" height="64" rx="14" />
    <rect className="brand-logo-bar" x="13.5" y="36" width="9" height="14" rx="2.5" />
    <rect className="brand-logo-bar" x="27.5" y="27" width="9" height="23" rx="2.5" />
    <rect className="brand-logo-bar" x="41.5" y="16" width="9" height="34" rx="2.5" />
    <line className="brand-logo-line" x1="9" y1="31" x2="55" y2="31" strokeWidth="4" strokeLinecap="round" />
  </svg>;
}
