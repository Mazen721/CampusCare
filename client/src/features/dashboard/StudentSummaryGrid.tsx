import { ArrowRight, ClipboardList, Plus, Wrench } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { formatNumber } from '@/lib/utils';
import type { StudentDashboard as StudentDashboardData } from '@/types/dashboard';
import type { RequestStatus } from '@/types/meta';

const ACTIVE_STATUSES: RequestStatus[] = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'IN_PROGRESS', 'REOPENED'];

/** FR-032 student Row 1: exactly Report issue + My requests (lg 2-col, stacked mobile). */
export function StudentSummaryGrid({ data }: { data: StudentDashboardData }) {
  const { t } = useTranslation();
  const activeRequests = ACTIVE_STATUSES.reduce(
    (sum, status) => sum + (data.requests.byStatus[status] ?? 0),
    0,
  );
  const latest = data.requests.recent[0];

  return (
    <section aria-label={t('nav.groupOverview')} className="grid gap-5 lg:grid-cols-2">
      <article className="bg-hero-navy relative overflow-hidden rounded-3xl p-6 text-white shadow-hero sm:p-7">
        <div className="relative flex h-full flex-col justify-between gap-6">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-mnu-gold" aria-hidden="true" />
              {t('dashboard.studentActiveRequestsCount', { count: activeRequests })}
            </span>
            <h2 className="mt-4 max-w-md text-2xl font-black leading-snug sm:text-[1.7rem]">
              {t('dashboard.studentCardMaintenanceTitle')}
            </h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-white/70">
              {t('dashboard.studentCardMaintenanceDesc')}
            </p>
          </div>
          <Link
            to="/maintenance/requests/new"
            className="inline-flex min-h-12 w-fit items-center gap-2 rounded-full bg-mnu-gold px-5 py-3 text-sm font-black text-mnu-navy shadow-float transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98]"
          >
            <Plus className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
            {t('dashboard.studentCardMaintenanceCta')}
          </Link>
        </div>
        <Wrench className="pointer-events-none absolute -bottom-8 end-4 h-36 w-36 text-white/[0.07]" strokeWidth={1.2} aria-hidden="true" />
      </article>

      <article className="flex flex-col justify-between rounded-3xl border border-border/70 bg-card p-6 shadow-card sm:p-7">
        <div>
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-100 text-teal-700">
              <ClipboardList className="h-6 w-6" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span className="rounded-full border border-teal-600/25 bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">
              {t('dashboard.studentActiveRequestsCount', { count: activeRequests })}
            </span>
          </div>
          <h2 className="mt-4 text-2xl font-black leading-snug text-foreground">{t('nav.myRequests')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {latest
              ? t('dashboard.studentLatestRequestHint', {
                  code: latest.requestNumber,
                  total: formatNumber(data.requests.total),
                })
              : t('dashboard.noRecentRequestsDesc')}
          </p>
          <p className="mt-4 text-4xl font-black tabular-nums text-mnu-navy">
            {formatNumber(activeRequests)}
            <span className="ms-2 text-sm font-bold text-muted-foreground">{t('dashboard.activeRequests')}</span>
          </p>
        </div>
        <Link
          to="/maintenance/requests"
          className="mt-6 inline-flex min-h-12 w-fit items-center gap-2 rounded-full bg-mnu-navy px-5 py-3 text-sm font-black text-white transition hover:bg-mnu-navy-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-[0.98]"
        >
          {t('dashboard.studentMyRequestsCta')}
          <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </Link>
      </article>
    </section>
  );
}
