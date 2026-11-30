import { useEffect, useState } from 'react';
import { Check, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { FilterSelect } from '../../../shared/components/FilterSelect';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { ALL_PERMISSIONS, ROLE_PERMISSIONS } from '../../../shared/constants';
import type { Permission, UserRole } from '../../../shared/types';
import { getRolePermissions, resetRolePermissions, saveRolePermissions } from '../../../shared/utils/role-permissions';
import { AdminPageHeader } from '../components/AdminPrimitives';
import { readableRoleOptions } from '../services/admin-data.service';
import '../i18n';
import '../admin-portal.css';

const allPermissions: Permission[] = ALL_PERMISSIONS;

export function AdminRolesPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const roles = user ? readableRoleOptions(user) : [];
  const [role, setRole] = useState<UserRole>(roles[0] ?? 'organization-admin');
  const [selected, setSelected] = useState<Permission[]>(getRolePermissions(role));
  const [notice, setNotice] = useState('');
  useEffect(() => { setSelected(getRolePermissions(role)); setNotice(''); }, [role]);
  const toggle = (permission: Permission, enabled: boolean) => setSelected((current) => enabled ? [...current, permission] : current.filter((item) => item !== permission));
  const save = () => { const saved = saveRolePermissions(role, selected); setNotice(t(saved ? 'permissionSaved' : 'permissionSaveFailed')); };
  const reset = () => { const saved = resetRolePermissions(role); setSelected(ROLE_PERMISSIONS[role]); setNotice(t(saved ? 'permissionSaved' : 'permissionSaveFailed')); };
  return <div className="admin-page"><AdminPageHeader title={t('permissionManagement')} subtitle={t('permissionIntro')} />
    <section className="admin-card role-permission-card"><div className="role-config-toolbar"><FilterSelect label={t('role')} icon={ShieldCheck} value={role} onChange={(event) => setRole(event.target.value as UserRole)}>{roles.map((item) => <option value={item} key={item}>{t(`roleNames.${item}`)}</option>)}</FilterSelect><div className="admin-role-context"><ShieldCheck size={16} />{t(role.startsWith('partner') ? 'partnerManaged' : 'organizationManaged')}</div></div><div className="permission-list">{allPermissions.map((permission) => <label className="permission-row" key={permission}><span><strong>{t(`permissionGroups.${permission}`)}</strong><small>{permission}</small></span><input type="checkbox" checked={selected.includes(permission)} onChange={(event) => toggle(permission, event.target.checked)} /></label>)}</div>{notice && <p className="admin-toast" role="status">{notice}</p>}<div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={reset}><RotateCcw size={15} />{t('resetDefaults')}</button><button type="button" className="admin-primary-button" onClick={save}><Save size={15} />{t('save')}</button></div><p className="admin-permission-disclaimer"><Check size={14} />{t('operatingContextNotice')}</p></section>
  </div>;
}
