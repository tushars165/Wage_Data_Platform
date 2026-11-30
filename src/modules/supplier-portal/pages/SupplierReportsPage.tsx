import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useSession } from '../../../app/providers/SessionProvider';
import { getSupplierAssignments } from '../services/wage-report.service';
import { ReportingCycleList } from '../components/ReportingCycleList';
import '../i18n';
import '../supplier-portal.css';

export function SupplierReportsPage() {
  const { t } = useTranslation('supplier');
  const { user } = useSession();
  const rows = useMemo(() => getSupplierAssignments(user), [user]);
  return <div className="supplier-reports-page"><div className="supplier-welcome"><div><div className="eyebrow"><span className="pulse-dot" />{t('reportWizard')}</div><h1>{t('assignedCycles')}</h1><p>{t('assignedCyclesHint')}</p></div><Link className="primary-button" to="/supplier/reports/new"><Plus size={16} />{t('newReport')}</Link></div><ReportingCycleList rows={rows} /></div>;
}
