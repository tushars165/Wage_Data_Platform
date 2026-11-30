import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { QualityIssue } from '../quality';
import './workflow.css';

/** The result of the data quality checks: errors first, then warnings, or a short all-clear. */
export function QualityChecks({ issues, intro }: { issues: QualityIssue[]; intro?: string }) {
  const { t } = useTranslation();
  const errors = issues.filter((issue) => issue.severity === 'error').length;
  return <div className="quality-checks">
    {intro && <p className="quality-intro">{intro}</p>}
    {issues.length === 0
      ? <p className="quality-clear" role="status"><CheckCircle2 size={16} />{t('quality.none')}</p>
      : <>
        <p className={`quality-summary ${errors ? 'has-errors' : ''}`} role="status">{errors ? t('quality.summaryErrors', { count: errors, warnings: issues.length - errors }) : t('quality.summaryWarnings', { count: issues.length })}</p>
        <ul className="quality-list">{issues.map((issue) => <li key={issue.code} className={`quality-item ${issue.severity}`}>
          {issue.severity === 'error' ? <XCircle size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
          <div><strong>{t(`quality.codes.${issue.code}.title`)}</strong><span>{t(`quality.codes.${issue.code}.detail`, issue.params ?? {})}</span></div>
          <span className="sr-only">{t(`quality.severity.${issue.severity}`)}</span>
        </li>)}</ul>
      </>}
  </div>;
}
