import { Activity, BarChart3, Gauge, Building2, Handshake, ChevronDown, ClipboardList, FileText, FlaskConical, ListChecks, LayoutDashboard, LogOut, Scale, Settings2, Target, Users, type LucideIcon, Menu, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { PageLoader } from '../../shared/components/Loaders';
import { useResponsiveTables } from '../../shared/hooks/use-responsive-tables';
import { ResetDemoData } from './ResetDemoData';
import { useTranslation } from 'react-i18next';
import { useSession } from '../providers/SessionProvider';
import { LanguageSwitcher } from '../../shared/components/LanguageSwitcher';
import { ThemeToggle } from '../../shared/components/ThemeToggle';
import { BrandMark } from '../../shared/components/BrandMark';
import { SyncStatus } from '../../shared/components/SyncStatus';
import { NotificationBell } from '../../shared/components/NotificationBell';
import type { Permission, User } from '../../shared/types';
import { useRolePermissions } from '../../shared/hooks/use-role-permissions';

interface NavItem { label: string; path: string; icon: LucideIcon; permission?: Permission; }
const adminItems: NavItem[] = [
  { label: 'dashboard', path: '/admin/dashboard', icon: LayoutDashboard }, { label: 'partners', path: '/admin/partners', icon: Handshake }, { label: 'suppliers', path: '/admin/suppliers', icon: Building2, permission: 'manage-suppliers' },
  { label: 'facilities', path: '/admin/facilities', icon: Settings2, permission: 'manage-facilities' }, { label: 'cycles', path: '/admin/reporting-cycles', icon: ClipboardList, permission: 'assign-cycles' },
  { label: 'users', path: '/admin/users', icon: Users, permission: 'manage-users' }, { label: 'benchmarks', path: '/admin/benchmarks', icon: Scale, permission: 'manage-benchmarks' }, { label: 'templates', path: '/admin/templates', icon: ListChecks, permission: 'manage-templates' }, { label: 'methodologies', path: '/admin/methodology', icon: FlaskConical, permission: 'manage-methodologies' }, { label: 'reports', path: '/admin/reports', icon: FileText, permission: 'view-reports' }, { label: 'actionPlans', path: '/admin/action-plans', icon: Target, permission: 'view-reports' },
  { label: 'analytics', path: '/admin/analytics', icon: BarChart3, permission: 'view-regional-analytics' }, { label: 'impact', path: '/admin/impact', icon: Gauge, permission: 'view-impact-metrics' }, { label: 'activity', path: '/admin/activity-logs', icon: Activity, permission: 'view-activity-logs' },
];
const supplierItems: NavItem[] = [
  { label: 'dashboard', path: '/supplier/dashboard', icon: LayoutDashboard }, { label: 'reports', path: '/supplier/reports', icon: FileText },
  { label: 'assessments', path: '/supplier/assessments', icon: BarChart3 }, { label: 'actionPlans', path: '/supplier/action-plans', icon: Target }, { label: 'history', path: '/supplier/history', icon: ClipboardList },
];

export function initials(user: Pick<User, 'name'>): string { return user.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase(); }

export function PortalLayout({ portal }: { portal: 'supplier' | 'admin' }) {
  const { t } = useTranslation();
  const { user, logout } = useSession();
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();
  const contentRef = useRef<HTMLElement>(null);
  useResponsiveTables(contentRef);
  useEffect(() => { setNavOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!navOpen) return undefined;
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') setNavOpen(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [navOpen]);
  const permissions = useRolePermissions(user?.role);
  const items = (portal === 'admin' ? adminItems : supplierItems).filter((item) => !item.permission || permissions.includes(item.permission));
  const context = user?.role.startsWith('partner') ? t('partnerManaged') : user?.role.startsWith('organization') ? t('organizationManaged') : null;
  return <div className="app-shell">
    {navOpen && <div className="sidebar-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />}
    <aside className={`sidebar${navOpen ? ' open' : ''}`} id="primary-nav">
      <a href={portal === 'admin' ? '/admin/dashboard' : '/supplier/dashboard'} className="brand"><BrandMark size={34} /><span>{t('appName')}</span></a>
      <div className="sidebar-label">{portal === 'admin' ? t('adminPortal') : t('supplierPortal')}</div>
      <nav className="side-nav">{items.map(({ label, path, icon: Icon }) => <NavLink key={path} to={path} end={path.endsWith('dashboard')} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}><Icon size={18} /><span>{t(label)}</span></NavLink>)}</nav>
      <div className="sidebar-bottom"><span className="online-pill"><span className="status-dot" />{t('sample')}</span><span className="role-note">{t('roleNotice')}</span><ResetDemoData /></div>
    </aside>
    <div className="main-column">
      <header className="topbar"><div className="topbar-left"><button type="button" className="icon-button nav-toggle" onClick={() => setNavOpen((open) => !open)} aria-label={navOpen ? t('closeMenu') : t('openMenu')} aria-expanded={navOpen} aria-controls="primary-nav">{navOpen ? <X size={20} /> : <Menu size={20} />}</button><div className="context-wrap">{context && <><span className="context-label">{t('currentContext')}</span><span className="context-chip">{context}<ChevronDown size={14} /></span></>}</div></div><div className="top-actions"><SyncStatus /><NotificationBell user={user} permissions={permissions} /><ThemeToggle /><LanguageSwitcher /><span className="top-divider" /><NavLink to={`/${portal}/profile`} className={({ isActive }) => `profile-chip profile-link${isActive ? ' active' : ''}`} title={t('profile')} aria-label={`${t('profile')}: ${user?.name ?? ''}`}><span className="avatar">{user ? initials(user) : '?'}</span><span className="profile-name">{user?.name}</span></NavLink><button className="icon-button logout-button" onClick={logout} title={t('logout')} aria-label={t('logout')}><LogOut size={17} /></button></div></header>
      <main className="content-area" ref={contentRef}><Suspense fallback={<PageLoader />}><Outlet /></Suspense></main>
      <footer className="app-footer"><span>{t('prototype')}</span><span>{t('roleNotice')}</span></footer>
    </div>
  </div>;
}
