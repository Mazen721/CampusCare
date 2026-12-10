import { ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { cn, formatNumber } from '@/lib/utils';
import type { AdminDashboard as AdminDashboardData } from '@/types/dashboard';

interface DomainMonitorItem {
  key: string;
  title: string;
  icon: LucideIcon;
  tileClass: string;
  statusBadge: string;
  statusTone: 'emerald' | 'navy' | 'muted';
  metrics: Array<{ label: string; value: number; sub: string; valueClass: string }>;
  actions: Array<{ label: string; to: string }>;
}

const STATUS_PILL_STYLES: Record<DomainMonitorItem['statusTone'], string> = {
  emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700',
  navy: 'border-mnu-navy/20 bg-mnu-navy/[0.07] text-mnu-navy',
  muted: 'border-border bg-secondary/60 text-muted-foreground',
};

/** FR-032 Row 1 for Super Admin: exactly two domain monitors, desktop 2-col / mobile stacked. */
export function AdminSummaryGrid({ totals }: { totals: AdminDashboardData['totals'] }) {
  const { t } = useTranslation();
  const inactiveUsers = Math.max(0, totals.users - totals.activeUsers);
  const activeRatioPct = totals.users > 0 ? Math.round((totals.activeUsers / totals.users) * 100) : 0;
  const dispatchRatePct =
    totals.maintenanceRequests > 0
      ? Math.min(100, Math.round((totals.workOrders / totals.maintenanceRequests) * 100))
      : 0;

  const domains: DomainMonitorItem[] = [
    {
      key: 'identity-infrastructure',
      title: t('dashboard.adminDomainIdentityTitle'),
      icon: ShieldCheck,
      tileClass: 'bg-mnu-navy text-white',
      statusBadge: t('dashboard.adminActiveRatioPill', { pct: formatNumber(activeRatioPct) }),
      statusTone: totals.activeUsers > 0 ? 'emerald' : 'muted',
      metrics: [
        {
          label: t('dashboard.adminTotalUsersLabel'),
          value: totals.users,
          sub: t('dashboard.adminUsersActiveInactiveHint', {
            active: formatNumber(totals.activeUsers),
            inactive: formatNumber(inactiveUsers),
          }),
          valueClass: 'text-mnu-navy',
        },
        {
          label: t('dashboard.adminCampusFacilitiesLabel'),
          value: totals.locations,
          sub: t('dashboard.adminAcrossBuildingsHint', { buildings: formatNumber(totals.buildings) }),
          valueClass: 'text-teal-700',
        },
      ],
      actions: [
        { label: t('dashboard.manageUsers'), to: '/users' },
        { label: t('dashboard.adminLocationsAction'), to: '/locations' },
      ],
    },
    {
      key: 'maintenance-pipeline',
      title: t('dashboard.adminDomainMaintenanceTitle'),
      icon: Wrench,
      tileClass: 'bg-emerald-600 text-white',
      statusBadge: t('dashboard.adminDispatchRatePill', { rate: formatNumber(dispatchRatePct) }),
      statusTone: 'navy',
      metrics: [
        {
          label: t('dashboard.adminTotalRequestsLabel'),
          value: totals.maintenanceRequests,
          sub: t('dashboard.adminDispatchRatePill', { rate: formatNumber(dispatchRatePct) }),
          valueClass: 'text-mnu-navy',
        },
        {
          label: t('dashboard.adminWorkOrdersIssuedLabel'),
          value: totals.workOrders,
          sub: t('dashboard.adminFieldTechniciansHint', { count: formatNumber(totals.technicians) }),
          valueClass: 'text-emerald-700',
        },
      ],
      actions: [
        { label: t('dashboard.adminViewRequestsAction'), to: '/maintenance/requests' },
        { label: t('nav.workOrders'), to: '/work-orders' },
      ],
    },
  ];

  return (
    <section aria-label={t('nav.groupOverview')} className="grid gap-5 lg:grid-cols-2">
      {domains.map((domain) => {
        const Icon = domain.icon;
        return (
          <article
            key={domain.key}
            className="flex flex-col justify-between rounded-3xl border border-border/70 bg-card p-5 shadow-card"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', domain.tileClass)}>
                    <Icon className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
                  </span>
                  <h2 className="text-base font-extrabold text-foreground">{domain.title}</h2>
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums',
                    STATUS_PILL_STYLES[domain.statusTone],
                  )}
                >
                  {domain.statusBadge}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-4 rounded-2xl bg-secondary/45 p-4">
                {domain.metrics.map((metric) => (
                  <div key={metric.label} className="min-w-0">
                    <p className="truncate text-xs font-bold text-muted-foreground">{metric.label}</p>
                    <p className={cn('mt-1.5 text-3xl font-black leading-none tabular-nums', metric.valueClass)}>
                      {formatNumber(metric.value)}
                    </p>
                    <p className="mt-1.5 truncate text-xs tabular-nums text-muted-foreground">{metric.sub}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              {domain.actions.map((action) => (
                <Link
                  key={action.to}
                  to={action.to}
                  className="inline-flex min-h-10 flex-1 items-center justify-center rounded-xl border border-border/80 bg-card px-3 py-2 text-center text-xs font-bold text-foreground transition hover:border-mnu-gold hover:bg-mnu-gold-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-[0.98]"
                >
                  <span className="truncate">{action.label}</span>
                </Link>
              ))}
            </div>
          </article>
        );
      })}
    </section>
  );
}
