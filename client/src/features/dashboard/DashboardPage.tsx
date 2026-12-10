import { BarChart3, ClipboardCheck, Inbox, OctagonAlert, Plus, Sparkles, Users, Wrench, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from 'react-router-dom';
import { ErrorState } from '@/components/shared/ErrorState';
import { LoadingState } from '@/components/shared/LoadingState';
import { InsightsPanel } from '@/features/ai/InsightsPanel';
import { AdminDashboard } from '@/features/dashboard/AdminDashboard';
import { ManagerDashboard } from '@/features/dashboard/ManagerDashboard';
import { TechnicianDashboard } from '@/features/dashboard/TechnicianDashboard';
import { StudentDashboard } from '@/features/dashboard/StudentDashboard';
import { DashboardPeriodSelect } from '@/features/dashboard/DashboardPeriodSelect';
import { dashboardApi } from '@/features/dashboard/dashboardApi';
import { useAuth } from '@/features/auth/AuthContext';
import { tr } from '@/i18n/localize';
import { getErrorMessage } from '@/lib/api';
import { enumLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';
import type { Role } from '@/types/auth';
import type { DashboardPeriod, DashboardResponse } from '@/types/dashboard';

interface PortalHeaderSpec {
  subtitleKey: string;
  primaryTo: string;
  primaryLabelKey: string;
  PrimaryIcon: LucideIcon;
}

const PORTAL_HEADERS: Record<Role, PortalHeaderSpec> = {
  SUPER_ADMIN: { subtitleKey: 'dashboard.adminSubtitle', primaryTo: '/users', primaryLabelKey: 'dashboard.manageUsers', PrimaryIcon: Users },
  MAINTENANCE_MANAGER: { subtitleKey: 'dashboard.managerSubtitle', primaryTo: '/maintenance/request-queue', primaryLabelKey: 'dashboard.reviewRequests', PrimaryIcon: Inbox },
  ENGINEER: { subtitleKey: 'dashboard.engineerSubtitle', primaryTo: '/checklist/today', primaryLabelKey: 'nav.checklistToday', PrimaryIcon: ClipboardCheck },
  TECHNICIAN: { subtitleKey: 'dashboard.technicianSubtitle', primaryTo: '/work-orders', primaryLabelKey: 'nav.myWorkOrders', PrimaryIcon: Wrench },
  STUDENT_EMPLOYEE: { subtitleKey: 'dashboard.studentSubtitle', primaryTo: '/maintenance/requests/new', primaryLabelKey: 'dashboard.newMaintenanceRequest', PrimaryIcon: Plus },
};

function RoleDashboard({ data }: { data: DashboardResponse }) {
  switch (data.role) {
    case 'SUPER_ADMIN': return <AdminDashboard data={data} />;
    case 'MAINTENANCE_MANAGER': return <ManagerDashboard data={data} />;
    case 'ENGINEER': return <Navigate to="/checklist/today" replace />;
    case 'TECHNICIAN': return <TechnicianDashboard data={data} />;
    case 'STUDENT_EMPLOYEE': return <StudentDashboard data={data} />;
    default: return null;
  }
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [period, setPeriod] = useState<DashboardPeriod>('7d');
  const [aiOpen, setAiOpen] = useState(false);
  const dashboardQuery = useQuery({
    queryKey: ['dashboard', user?.id, user?.role, period],
    queryFn: () => dashboardApi.get(period),
    enabled: Boolean(user) && user?.role !== 'ENGINEER',
  });
  if (!user) return null;
  // Engineers have no separate dashboard (FR-061): /dashboard lands them
  // on the today board.
  if (user.role === 'ENGINEER') {
    return <Navigate to="/checklist/today" replace />;
  }

  const portalHeader = PORTAL_HEADERS[user.role];
  const PrimaryIcon = portalHeader.PrimaryIcon;
  const showHeaderAiDrawer = user.role === 'MAINTENANCE_MANAGER' || user.role === 'SUPER_ADMIN';
  const showPeriodFilter = user.role !== 'TECHNICIAN' && user.role !== 'STUDENT_EMPLOYEE';
  const isRoleMatched = Boolean(dashboardQuery.data && dashboardQuery.data.role === user.role);
  const displayName = tr(user, 'name') || user.name;
  const firstName = displayName.replace(/^(?:م\.|د\.|أ\.|Eng\.|Dr\.)\s+/i, '').trim().split(/\s+/)[0] ?? displayName;
  const greetingSeparator = i18n.language === 'ar' ? '، ' : ', ';
  const errorMessage = dashboardQuery.error ? getErrorMessage(dashboardQuery.error) : null;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('dashboard.greetingMorning') : hour < 18 ? t('dashboard.greetingAfternoon') : t('dashboard.greetingEvening');

  return (
    <div className="space-y-6">
      <header className="bg-hero-navy relative overflow-hidden rounded-3xl p-6 text-white shadow-hero sm:p-8">
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-mnu-gold" aria-hidden="true" />
              {enumLabel('role', user.role)}
            </span>
            <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">
              {greeting}{greetingSeparator}<bdi>{firstName}</bdi>
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/70">{t(portalHeader.subtitleKey)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {showHeaderAiDrawer ? (
              <button
                type="button"
                aria-expanded={aiOpen}
                onClick={() => setAiOpen((prev) => !prev)}
                className={cn(
                  'inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-[0.98]',
                  aiOpen ? 'border-mnu-gold bg-mnu-gold text-mnu-navy' : 'border-white/25 bg-white/10 text-white hover:border-mnu-gold hover:text-mnu-gold',
                )}
              >
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('ai.toggleInsights')}
              </button>
            ) : null}
            {showPeriodFilter ? <DashboardPeriodSelect value={period} onChange={setPeriod} /> : null}
            <Link
              to={portalHeader.primaryTo}
              className="inline-flex h-11 items-center gap-1.5 rounded-full bg-mnu-gold px-4 text-xs font-black text-mnu-navy shadow-float transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
            >
              <PrimaryIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{t(portalHeader.primaryLabelKey)}</span>
            </Link>
          </div>
        </div>
        <Wrench className="pointer-events-none absolute -bottom-10 end-6 h-40 w-40 text-white/[0.06]" strokeWidth={1.1} aria-hidden="true" />
      </header>

      {(user.role === 'MAINTENANCE_MANAGER' || user.role === 'SUPER_ADMIN') &&
      dashboardQuery.data &&
      'checklist' in dashboardQuery.data &&
      dashboardQuery.data.checklist.overduePreviousDays > 0 ? (
        <Link
          to="/checklist/today"
          className="flex min-h-11 flex-wrap items-center gap-3 rounded-3xl border border-rose-300 bg-rose-50 p-4 shadow-card transition hover:border-rose-400 active:scale-[0.995]"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-600 text-white">
            <OctagonAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 text-sm font-black text-rose-900">
            {t('checklist.overdueDashboardBanner', {
              count: dashboardQuery.data.checklist.overduePreviousDays,
            })}
          </span>
          <span className="rounded-full bg-rose-600 px-4 py-2 text-xs font-black text-white">
            {t('checklist.overdueDashboardAction')}
          </span>
        </Link>
      ) : null}

      {(user.role === 'MAINTENANCE_MANAGER' || user.role === 'SUPER_ADMIN') &&
      dashboardQuery.data &&
      'checklist' in dashboardQuery.data ? (
        <section
          aria-label={t('checklist.dashboardChecklistTitle')}
          className="rounded-3xl border border-border/70 bg-card p-5 shadow-card sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-lg font-black text-foreground">
                <ClipboardCheck className="h-5 w-5 text-mnu-gold-ink" aria-hidden="true" />
                {t('checklist.dashboardChecklistTitle')}
              </h2>
              <p className="mt-0.5 text-sm font-bold text-muted-foreground">
                {t('checklist.dashboardChecklistSubtitle')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/checklist/today"
                className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-xs font-black transition hover:border-mnu-gold active:scale-[0.98]"
              >
                {t('checklist.dashboardViewBoard')}
              </Link>
              <Link
                to="/checklist/reports"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-mnu-navy px-4 text-xs font-black text-white transition hover:bg-mnu-navy-hover active:scale-[0.98]"
              >
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                {t('checklist.dashboardViewReports')}
              </Link>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {[
              { label: t('checklist.reportCompliance'), value: dashboardQuery.data.checklist.complianceLabel },
              { label: t('checklist.reportDone'), value: `${dashboardQuery.data.checklist.doneToday}/${dashboardQuery.data.checklist.expectedToday}` },
              { label: t('checklist.reportMissed'), value: String(dashboardQuery.data.checklist.missedToday) },
              { label: t('checklist.reportExcused'), value: String(dashboardQuery.data.checklist.excusedToday) },
              { label: t('checklist.reportPending'), value: String(dashboardQuery.data.checklist.pendingToday) },
              { label: t('checklist.reportCritical'), value: String(dashboardQuery.data.checklist.criticalToday) },
              { label: t('checklist.dashboardOpenFaults'), value: String(dashboardQuery.data.checklist.openFaults) },
            ].map((cell) => (
              <div key={cell.label} className="rounded-2xl bg-muted/60 p-3 text-center">
                <p className="text-xl font-black tabular-nums text-mnu-navy">{cell.value}</p>
                <p className="mt-0.5 text-[11px] font-bold leading-snug text-muted-foreground">
                  {cell.label}
                </p>
              </div>
            ))}
          </div>
          {dashboardQuery.data.checklist.slots.length > 0 ? (
            <ul className="mt-4 flex flex-wrap gap-1.5">
              {dashboardQuery.data.checklist.slots.map((slot) => (
                <li
                  key={`${slot.templateCode}-${slot.shift}`}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black',
                    slot.state === 'DONE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : slot.state === 'MISSED'
                        ? 'bg-rose-100 text-rose-800'
                        : slot.state === 'EXCUSED'
                          ? 'bg-slate-200 text-slate-700'
                          : slot.state === 'NOT_EXPECTED'
                            ? 'bg-slate-100 text-slate-500'
                            : 'bg-amber-100 text-amber-900',
                  )}
                >
                  {i18n.language === 'ar' ? slot.templateLabelAr : slot.templateLabel}
                  {slot.emergency ? ` · ${t('checklist.slotEmergency')}` : ''}
                  {slot.criticalCount > 0 ? ` · ${slot.criticalCount}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {showHeaderAiDrawer && aiOpen ? (
        <section aria-label={t('ai.toggleInsights')}>
          <InsightsPanel
            scope={user.role === 'SUPER_ADMIN' ? 'admin' : 'maintenance'}
            defaultPeriod={period === '7d' || period === '30d' ? period : '7d'}
            onClose={() => setAiOpen(false)}
          />
        </section>
      ) : null}

      {dashboardQuery.isLoading || (dashboardQuery.data && !isRoleMatched) ? (
        <LoadingState label={t('common.loading')} />
      ) : errorMessage ? (
        <ErrorState title={t('errors.generic')} message={errorMessage} onRetry={() => void dashboardQuery.refetch()} />
      ) : dashboardQuery.data && isRoleMatched ? (
        <RoleDashboard data={dashboardQuery.data} />
      ) : null}
    </div>
  );
}
