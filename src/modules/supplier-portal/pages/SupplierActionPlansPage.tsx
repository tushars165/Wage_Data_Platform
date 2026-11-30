import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { ActionPlansWorkspace } from '../../../shared/components/ActionPlansWorkspace';
import { getRecords } from '../../../shared/services/records';
import { getSupplierFacilityIds } from '../../../shared/utils/supplier-scope';
import '../i18n';
import '../supplier-portal.css';

/** The supplier's living-wage gaps and action plans, for the facilities this user may see. */
export function SupplierActionPlansPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  if (!user?.supplierId) return null;
  const all = getRecords('facilities');
  const permitted = getSupplierFacilityIds(user, all);
  const facilities = all.filter((facility) => facility.supplierId === user.supplierId && permitted.has(facility.id));
  return <div className="supplier-action-plans-page">
    <div className="supplier-welcome"><div><div className="eyebrow"><span className="pulse-dot" />{t('actionPlans')}</div><h1>{t('plans.pageTitle')}</h1><p>{t('plans.supplierIntro')}</p></div></div>
    <ActionPlansWorkspace user={user} facilities={facilities} canEdit />
  </div>;
}
