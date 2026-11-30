import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { ActionPlansWorkspace } from '../../../shared/components/ActionPlansWorkspace';
import { useRolePermissions } from '../../../shared/hooks/use-role-permissions';
import { getAdminScope } from '../services/admin-data.service';
import '../i18n';
import '../admin-portal.css';

/** Living-wage gap cost across the facilities in scope, and the action plans to close it. */
export function AdminActionPlansPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const permissions = useRolePermissions(user?.role);
  const scope = useMemo(() => getAdminScope(user), [user]);
  if (!user) return null;
  return <div className="admin-page">
    <header className="admin-page-header"><div><h1>{t('plans.pageTitle')}</h1><p>{t('plans.pageIntro')}</p></div></header>
    <ActionPlansWorkspace user={user} facilities={scope.facilities} canEdit={permissions.includes('support-suppliers')} />
  </div>;
}
