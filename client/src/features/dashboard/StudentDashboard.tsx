import { Bell, ChevronRight, ClipboardList } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/shared/EmptyState';
import { PriorityBadge } from '@/components/shared/PriorityBadge';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { PortalViewAllLink } from '@/features/dashboard/PortalViewAllLink';
import {
  buildMaintenanceTrackerItems,
  type StudentTrackerItem,
  type TrackerTone,
} from '@/features/dashboard/studentHelpers';
import { StudentSummaryGrid } from '@/features/dashboard/StudentSummaryGrid';
import { resolveParams } from '@/i18n/localize';
import { cn, formatDate } from '@/lib/utils';
import type { StudentDashboard as StudentDashboardData } from '@/types/dashboard';

const TONE_FILL: Record<TrackerTone, string> = {
  navy: 'bg-mnu-gold',
  emerald: 'bg-emerald-500',
  danger: 'bg-rose-500',
};

function JourneyLine({ item }: { item: StudentTrackerItem }) {
  const { activeStep, tone, steps } = item.progress;
  const fillPct = activeStep === 1 ? 0 : activeStep === 2 ? 50 : 100;
  return (
    <div role="group" aria-label={`${steps[activeStep - 1]} · ${activeStep} / 3`} className="px-1 pt-1">
      <div className="relative mx-2 h-[2px] rounded-full bg-border">
        <span
          aria-hidden="true"
          className={cn('absolute inset-y-0 start-0 rounded-full transition-[width] duration-300', TONE_FILL[tone])}
          style={{ width: `${fillPct}%` }}
        />
        {steps.map((step, index) => {
          const reached = index + 1 <= activeStep;
          return (
            <span
              key={step}
              aria-hidden="true"
              className={cn(
                'absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full ring-4 ring-card',
                index === 0 && 'start-0 -translate-x-1/2 rtl:translate-x-1/2',
                index === 1 && 'start-1/2 -translate-x-1/2 rtl:translate-x-1/2',
                index === 2 && 'end-0 translate-x-1/2 rtl:-translate-x-1/2',
                reached ? TONE_FILL[tone] : 'bg-border',
              )}
            />
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-3 text-[11px] font-bold">
        {steps.map((step, index) => (
          <span
            key={step}
            className={cn(
              'truncate',
              index === 1 && 'text-center',
              index === 2 && 'text-end',
              index + 1 <= activeStep ? 'text-foreground' : 'text-muted-foreground/75',
              tone === 'danger' && index + 1 === activeStep && 'text-rose-700',
            )}
          >
            {step}
          </span>
        ))}
      </div>
    </div>
  );
}

function StudentTrackerRow({ item }: { item: StudentTrackerItem }) {
  return (
    <li className="rounded-2xl border border-border/70 bg-card p-4 shadow-item transition hover:border-mnu-gold/70 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span dir="ltr" className="font-mono font-bold tabular-nums text-mnu-navy">{item.code}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formatDate(item.createdAt)}</span>
          </div>
          <Link
            to={item.to}
            dir="auto"
            className="mt-1 block rounded-sm text-start text-base font-extrabold text-foreground transition hover:text-mnu-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold"
          >
            {item.title}
          </Link>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <PriorityBadge priority={item.priority} />
          <StatusBadge status={item.status} />
        </div>
      </div>
      <div className="mt-4 rounded-2xl bg-secondary/45 px-4 py-3.5">
        <JourneyLine item={item} />
      </div>
    </li>
  );
}

function StudentTrackerPanel({ data }: { data: StudentDashboardData }) {
  const { t } = useTranslation();
  const items = buildMaintenanceTrackerItems(data.requests.recent, t);
  return (
    <article className="flex min-w-0 flex-col rounded-3xl border border-border/70 bg-card shadow-card lg:col-span-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold text-foreground">{t('dashboard.studentTrackerTitle')}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('dashboard.studentTrackerDesc')}</p>
        </div>
        <span className="rounded-full bg-mnu-gold-tint px-3 py-1 text-xs font-black tabular-nums text-mnu-gold-ink">
          {t('dashboard.studentActiveRequestsCount', {
            count: items.filter((item) => !['COMPLETED', 'CLOSED', 'REJECTED'].includes(item.status)).length,
          })}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {items.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={t('requests.noRequestsYet')}
            description={t('dashboard.noRecentRequestsDesc')}
            className="min-h-[240px] flex-1 border-0 bg-transparent px-6 py-8"
            action={
              <Button asChild size="sm" className="bg-mnu-navy text-white hover:bg-mnu-navy-hover">
                <Link to="/maintenance/requests/new">{t('dashboard.studentCardMaintenanceCta')}</Link>
              </Button>
            }
          />
        ) : (
          <ul className="space-y-3">
            {items.map((item) => <StudentTrackerRow key={item.id} item={item} />)}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-3.5 sm:px-6">
        <span className="text-xs text-muted-foreground">{t('dashboard.recentRequestsDesc')}</span>
        <PortalViewAllLink to="/maintenance/requests" label={t('common.viewAll')} />
      </div>
    </article>
  );
}

function RecentUpdatesRail({ notifications }: { notifications: StudentDashboardData['notifications'] }) {
  const { t } = useTranslation();
  return (
    <article className="flex min-w-0 flex-col rounded-3xl border border-border/70 bg-card p-5 shadow-card sm:p-6 lg:col-span-4">
      <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-4">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <Bell className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="truncate">{t('dashboard.studentRecentUpdatesTitle')}</span>
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">{t('dashboard.studentRecentUpdatesDesc')}</p>
        </div>
        {notifications.unreadCount > 0 ? (
          <span className="shrink-0 rounded-full bg-rose-500 px-2.5 py-1 text-[11px] font-black tabular-nums text-white">
            {t('dashboard.unreadBadge', { count: notifications.unreadCount })}
          </span>
        ) : null}
      </div>

      {notifications.recent.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={t('dashboard.allCaughtUpTitle')}
          description={t('dashboard.allCaughtUpDesc')}
          className="mt-4 min-h-[190px] flex-1 border-0 bg-transparent px-2 py-6"
        />
      ) : (
        <ul className="mt-4 space-y-3">
          {notifications.recent.map((notification) => {
            const title = notification.titleKey
              ? t(`notif.${notification.titleKey}`, { ...resolveParams(notification.params), defaultValue: notification.title })
              : notification.title;
            const message = notification.messageKey
              ? t(`notif.${notification.messageKey}`, { ...resolveParams(notification.params), defaultValue: notification.message })
              : notification.message;
            const timestamp = formatDate(notification.createdAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
            const inner = (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn('h-2 w-2 shrink-0 rounded-full', notification.isRead ? 'bg-border' : 'bg-rose-500')} aria-hidden="true" />
                    <p dir="auto" className={cn('truncate leading-snug', notification.isRead ? 'font-semibold text-muted-foreground' : 'font-extrabold text-foreground')}>{title}</p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
                    {timestamp}
                    {notification.linkUrl ? <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" /> : null}
                  </span>
                </div>
                <p dir="auto" className="text-pretty ps-4 leading-relaxed text-muted-foreground">{message}</p>
              </div>
            );
            const classes = cn(
              'block rounded-2xl border p-3.5 text-xs transition',
              notification.isRead ? 'border-border/70 bg-secondary/40' : 'border-rose-500/25 bg-rose-50/70',
            );
            return (
              <li key={notification.id}>
                {notification.linkUrl ? (
                  <Link to={notification.linkUrl} className={cn(classes, 'hover:border-mnu-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-[0.99]')}>{inner}</Link>
                ) : <div className={classes}>{inner}</div>}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-5 rounded-2xl bg-mnu-gold-tint p-3.5 text-center text-xs font-semibold leading-relaxed text-mnu-gold-ink">
        {t('dashboard.studentFacilitiesFooterNote')}
      </div>
    </article>
  );
}

/** FR-032: Row 1 two action cards; Row 2 tracker 8/12 + recent updates 4/12. */
export function StudentDashboard({ data }: { data: StudentDashboardData }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <StudentSummaryGrid data={data} />
      <section aria-label={t('dashboard.studentTrackerTitle')} className="grid gap-6 lg:grid-cols-12">
        <StudentTrackerPanel data={data} />
        <RecentUpdatesRail notifications={data.notifications} />
      </section>
    </div>
  );
}
