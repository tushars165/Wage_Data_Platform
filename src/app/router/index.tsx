import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { HomeRedirect, RequireLogin, RequirePermission, RequirePortal } from '../guards';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { LoginPage } from '../pages/LoginPage';
import { SetPasswordPage } from '../pages/SetPasswordPage';
import { ProfilePage } from '../pages/ProfilePage';
import { PortalLayout } from '../layouts/PortalLayout';
import { SupplierDashboardPage, SupplierReportsPage, WageReportWizardPage, SupplierAssessmentsPage, SupplierHistoryPage, SupplierActionPlansPage } from '../../modules/supplier-portal';
// Admin pages load on demand (a skeleton shows while the chunk loads).
const AdminDashboardPage = lazy(() => import('../../modules/admin-portal/pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const AdminPartnersPage = lazy(() => import('../../modules/admin-portal/pages/AdminPartnersPage').then((m) => ({ default: m.AdminPartnersPage })));
const AdminPartnerDetailPage = lazy(() => import('../../modules/admin-portal/pages/AdminPartnerDetailPage').then((m) => ({ default: m.AdminPartnerDetailPage })));
const AdminSuppliersPage = lazy(() => import('../../modules/admin-portal/pages/AdminSuppliersPage').then((m) => ({ default: m.AdminSuppliersPage })));
const AdminFacilitiesPage = lazy(() => import('../../modules/admin-portal/pages/AdminFacilitiesPage').then((m) => ({ default: m.AdminFacilitiesPage })));
const AdminCyclesPage = lazy(() => import('../../modules/admin-portal/pages/AdminCyclesPage').then((m) => ({ default: m.AdminCyclesPage })));
const AdminUsersPage = lazy(() => import('../../modules/admin-portal/pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })));
const AdminRolesPage = lazy(() => import('../../modules/admin-portal/pages/AdminRolesPage').then((m) => ({ default: m.AdminRolesPage })));
const AdminTemplateEditorPage = lazy(() => import('../../modules/admin-portal/pages/AdminTemplateEditorPage').then((m) => ({ default: m.AdminTemplateEditorPage })));
const AdminTemplatesPage = lazy(() => import('../../modules/admin-portal/pages/AdminTemplatesPage').then((m) => ({ default: m.AdminTemplatesPage })));
const AdminMethodologyPage = lazy(() => import('../../modules/admin-portal/pages/AdminMethodologyPage').then((m) => ({ default: m.AdminMethodologyPage })));
const AdminBenchmarksPage = lazy(() => import('../../modules/admin-portal/pages/AdminBenchmarksPage').then((m) => ({ default: m.AdminBenchmarksPage })));
const AdminReportsPage = lazy(() => import('../../modules/admin-portal/pages/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage })));
const AdminReportDetailPage = lazy(() => import('../../modules/admin-portal/pages/AdminReportDetailPage').then((m) => ({ default: m.AdminReportDetailPage })));
const AdminAnalyticsPage = lazy(() => import('../../modules/admin-portal/pages/AdminAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage })));
const AdminActionPlansPage = lazy(() => import('../../modules/admin-portal/pages/AdminActionPlansPage').then((m) => ({ default: m.AdminActionPlansPage })));
const AdminImpactPage = lazy(() => import('../../modules/admin-portal/pages/AdminImpactPage').then((m) => ({ default: m.AdminImpactPage })));
const AdminActivityPage = lazy(() => import('../../modules/admin-portal/pages/AdminActivityPage').then((m) => ({ default: m.AdminActivityPage })));

function NotFound() {
  const { t } = useTranslation();
  return <main className="not-found"><span className="eyebrow">404</span><h1>{t('notFound')}</h1><p>{t('notFoundDescription')}</p><a className="primary-button" href="/login">{t('backToDashboard')}</a></main>;
}

export function AppRouter() {
  return <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/accept-invite" element={<SetPasswordPage mode="invite" />} />
    <Route path="/reset-password" element={<SetPasswordPage mode="reset" />} />
    <Route element={<RequireLogin />}>
      <Route element={<RequirePortal portal="supplier" />}>
        <Route path="/supplier" element={<PortalLayout portal="supplier" />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<SupplierDashboardPage />} />
          <Route path="reports/new" element={<WageReportWizardPage />} />
          <Route path="reports/:id" element={<WageReportWizardPage />} />
          <Route path="reports" element={<SupplierReportsPage />} />
          <Route path="assessments" element={<SupplierAssessmentsPage />} />
          <Route path="history" element={<SupplierHistoryPage />} />
          <Route path="action-plans" element={<SupplierActionPlansPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>
      <Route element={<RequirePortal portal="admin" />}>
        <Route path="/admin" element={<PortalLayout portal="admin" />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="partners" element={<AdminPartnersPage />} />
          <Route path="partners/:id" element={<AdminPartnerDetailPage />} />
          <Route path="suppliers" element={<RequirePermission permission="manage-suppliers"><AdminSuppliersPage /></RequirePermission>} />
          <Route path="facilities" element={<RequirePermission permission="manage-facilities"><AdminFacilitiesPage /></RequirePermission>} />
          <Route path="reporting-cycles" element={<RequirePermission permission="assign-cycles"><AdminCyclesPage /></RequirePermission>} />
          <Route path="users" element={<RequirePermission permission="manage-users"><AdminUsersPage /></RequirePermission>} />
          <Route path="roles" element={<RequirePermission permission="manage-users"><AdminRolesPage /></RequirePermission>} />
          <Route path="benchmarks" element={<RequirePermission permission="manage-benchmarks"><AdminBenchmarksPage /></RequirePermission>} />
          <Route path="templates/new" element={<RequirePermission permission="manage-templates"><AdminTemplateEditorPage /></RequirePermission>} />
          <Route path="templates/:id" element={<RequirePermission permission="manage-templates"><AdminTemplateEditorPage /></RequirePermission>} />
          <Route path="templates" element={<RequirePermission permission="manage-templates"><AdminTemplatesPage /></RequirePermission>} />
          <Route path="methodology" element={<RequirePermission permission="manage-methodologies"><AdminMethodologyPage /></RequirePermission>} />
          <Route path="reports" element={<RequirePermission permission="view-reports"><AdminReportsPage /></RequirePermission>} />
          <Route path="reports/:id" element={<RequirePermission permission="view-reports"><AdminReportDetailPage /></RequirePermission>} />
          <Route path="action-plans" element={<RequirePermission permission="view-reports"><AdminActionPlansPage /></RequirePermission>} />
          <Route path="analytics" element={<RequirePermission permission="view-regional-analytics"><AdminAnalyticsPage /></RequirePermission>} />
          <Route path="impact" element={<RequirePermission permission="view-impact-metrics"><AdminImpactPage /></RequirePermission>} />
          <Route path="activity-logs" element={<RequirePermission permission="view-activity-logs"><AdminActivityPage /></RequirePermission>} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
      </Route>
    </Route>
    <Route path="/" element={<HomeRedirect />} />
    <Route path="*" element={<NotFound />} />
  </Routes>;
}
