import { ArrowLeft, ArrowRight, ClipboardCheck, History } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { Skeleton } from '@/components/ui/skeleton';
import { ChecklistHero, ChecklistTabs } from '@/features/checklist/ChecklistPages';
import { checklistApi } from '@/features/checklist/checklistApi';
import { LinkedFaultsSection } from '@/features/checklist/FaultsPage';
import { CustodyValue, deviceIcon } from '@/features/checklist/devicePresentation';
import { tr } from '@/i18n/localize';
import { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CHECKLIST_AREA_LABEL_KEYS,
  CHECKLIST_GRANULARITY_LABEL_KEYS,
  CHECKLIST_RESULT_STATE_LABEL_KEYS,
  CHECKLIST_SHIFT_LABEL_KEYS,
  CHECKLIST_TEMPLATE_LABEL_KEYS,
  type ChecklistResultState,
  type DeviceHistoryEntry,
} from '@/types/checklist';

function formatDate(value: string | undefined, language: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function formatDateTime(value: string | undefined, language: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function HistoryEntryRow({ entry }: { entry: DeviceHistoryEntry }) {
  const { t, i18n } = useTranslation();
  const state = entry.state ?? entry.resultState ?? entry.overallState;
  const stateLabel =
    state && state in CHECKLIST_RESULT_STATE_LABEL_KEYS
      ? t(CHECKLIST_RESULT_STATE_LABEL_KEYS[state as ChecklistResultState])
      : state;
  const title =
    entry.title ??
    (entry.templateCode ? t(CHECKLIST_TEMPLATE_LABEL_KEYS[entry.templateCode]) : undefined) ??
    t('checklist.deviceHistoryEntryFallback');
  const dateLabel = formatDate(entry.serviceDate ?? entry.date ?? entry.createdAt, i18n.language);
  return (
    <li className="flex min-w-0 items-start gap-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mnu-navy text-mnu-gold">
        <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 break-words text-sm font-black text-foreground sm:text-base">
            {title}
          </span>
          {stateLabel ? (
            <span
              className={cn(
                'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-black',
                state === 'OK'
                  ? 'bg-teal-50 text-teal-800'
                  : state === 'PARTIAL'
                    ? 'bg-amber-50 text-amber-800'
                    : state === 'DOWN'
                      ? 'bg-red-50 text-red-800'
                      : 'bg-muted text-muted-foreground',
              )}
            >
              {stateLabel}
            </span>
          ) : null}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {dateLabel ? <span>{dateLabel}</span> : null}
          {entry.shift ? <span>{t(CHECKLIST_SHIFT_LABEL_KEYS[entry.shift])}</span> : null}
          {entry.performedByName ? <span>{entry.performedByName}</span> : null}
        </span>
        {entry.notes ? (
          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
            {entry.notes}
          </span>
        ) : null}
      </span>
    </li>
  );
}

export function ChecklistDeviceHistoryPage() {
  const { t, i18n } = useTranslation();
  const { id = '' } = useParams();
  const BackIcon = i18n.language === 'ar' ? ArrowRight : ArrowLeft;

  const historyQuery = useQuery({
    queryKey: ['checklist-device', id, 'history'],
    queryFn: () => checklistApi.deviceHistory(id),
    enabled: Boolean(id),
  });

  const device = historyQuery.data?.device;
  const currentChecks = historyQuery.data?.currentChecks ?? [];
  const entries = historyQuery.data?.entries ?? [];
  const faults = historyQuery.data?.faults ?? [];
  const DeviceIcon = device ? deviceIcon(device) : History;

  const custodyFields = device
    ? [
        { label: t('checklist.deviceArea'), value: t(CHECKLIST_AREA_LABEL_KEYS[device.areaCode]) },
        { label: t('common.category'), value: tr(device, 'category') },
        {
          label: t('checklist.deviceGranularity'),
          value: t(CHECKLIST_GRANULARITY_LABEL_KEYS[device.granularity]),
        },
        {
          label: t('checklist.deviceQuantity'),
          value: (
            <span dir="ltr" className="tabular-nums">
              {device.quantity}
            </span>
          ),
        },
        { label: t('checklist.deviceModel'), value: <CustodyValue value={device.model} /> },
        {
          label: t('checklist.deviceSerial'),
          value: <CustodyValue value={device.serialNumber} />,
        },
        {
          label: t('common.status'),
          value: device.isActive ? t('common.active') : t('common.inactive'),
        },
        ...(device.notes
          ? [{ label: t('common.notes'), value: device.notes }]
          : []),
        {
          label: t('common.createdAt'),
          value: formatDateTime(device.createdAt, i18n.language),
        },
        {
          label: t('common.updatedAt'),
          value: formatDateTime(device.updatedAt, i18n.language),
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={device ? tr(device, 'name') : t('checklist.devicesTitle')}
        subtitle={
          device
            ? `${t(CHECKLIST_AREA_LABEL_KEYS[device.areaCode])} · ${tr(device, 'category')}`
            : t('checklist.devicesSubtitle')
        }
        icon={DeviceIcon}
      />
      <ChecklistTabs active="devices" />

      <Link
        to="/checklist/devices"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border/80 bg-card px-3.5 text-xs font-black text-foreground transition hover:border-mnu-gold hover:text-mnu-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold"
      >
        <BackIcon className="h-4 w-4" aria-hidden="true" />
        {t('checklist.deviceBackToDevices')}
      </Link>

      {historyQuery.isLoading ? (
        <div aria-busy="true" aria-label={t('common.loading')} className="space-y-4">
          <div className="rounded-3xl border border-border/70 bg-card p-5 shadow-card">
            <Skeleton className="h-5 w-40 max-w-full" />
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="space-y-2">
                  <Skeleton className="h-3 w-20 max-w-full" />
                  <Skeleton className="h-4 w-32 max-w-full" />
                </div>
              ))}
            </div>
          </div>
          <Skeleton className="h-24 w-full rounded-3xl" />
          <Skeleton className="h-24 w-full rounded-3xl" />
        </div>
      ) : historyQuery.isError || !device ? (
        <ErrorState
          message={getErrorMessage(historyQuery.error)}
          onRetry={() => void historyQuery.refetch()}
        />
      ) : (
        <>
          <section
            aria-labelledby="device-custody-heading"
            className="rounded-3xl border border-border/70 bg-card p-5 shadow-card sm:p-6"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={cn(
                  'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl',
                  !device.isActive
                    ? 'bg-muted text-muted-foreground'
                    : device.areaCode === 'DATA_CENTER'
                      ? 'bg-mnu-navy text-mnu-gold'
                      : 'bg-teal-700 text-white',
                )}
              >
                <DeviceIcon className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2
                  id="device-custody-heading"
                  className="break-words text-lg font-black text-foreground"
                >
                  {t('checklist.deviceCustodyTitle')}
                </h2>
                <p className="mt-0.5 break-words text-sm text-muted-foreground">
                  {tr(device, 'name')}
                  {device.granularity === 'ROLLUP' ? (
                    <>
                      {' · '}
                      <span dir="ltr" className="font-black tabular-nums text-foreground">
                        {t('checklist.devicesQuantityBadge', { count: device.quantity })}
                      </span>
                    </>
                  ) : null}
                </p>
              </div>
              <span
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-black',
                  device.isActive
                    ? 'border-teal-300 bg-teal-50 text-teal-900'
                    : 'border-stone-300 bg-stone-100 text-stone-600',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    device.isActive ? 'bg-teal-600' : 'bg-stone-400',
                  )}
                  aria-hidden="true"
                />
                {device.isActive ? t('common.active') : t('common.inactive')}
              </span>
            </div>

            <dl className="mt-5 grid gap-x-6 gap-y-4 border-t border-border/60 pt-5 sm:grid-cols-2 lg:grid-cols-3">
              {custodyFields.map((field) => (
                <div key={field.label} className="min-w-0">
                  <dt className="text-[11px] font-black uppercase tracking-wide text-muted-foreground">
                    {field.label}
                  </dt>
                  <dd className="mt-1 break-words text-sm font-bold text-foreground">
                    {field.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="device-current-check-heading" className="space-y-3">
            <div>
              <h2
                id="device-current-check-heading"
                className="text-xl font-black text-foreground"
              >
                {t('checklist.deviceCurrentCheckTitle')}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('checklist.deviceCurrentCheckDesc')}
              </p>
            </div>
            {currentChecks.length > 0 ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                {currentChecks.map((check) => (
                  <Link
                    key={`${check.templateCode}-${check.shift}-${check.serviceDate}`}
                    to={check.href}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-mnu-navy px-5 py-2.5 text-sm font-black text-white shadow-float transition hover:bg-mnu-navy/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-[0.98]"
                  >
                    <ClipboardCheck className="h-4 w-4 shrink-0 text-mnu-gold" aria-hidden="true" />
                    <span>
                      {t('checklist.deviceOpenCurrentCheck', {
                        template: t(CHECKLIST_TEMPLATE_LABEL_KEYS[check.templateCode]),
                        shift: t(CHECKLIST_SHIFT_LABEL_KEYS[check.shift]),
                      })}
                    </span>
                    <span className="text-xs font-bold text-white/70">
                      {formatDate(check.serviceDate, i18n.language)}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="rounded-3xl border border-dashed border-border bg-card/60 px-5 py-4 text-sm leading-relaxed text-muted-foreground">
                {t('checklist.deviceCurrentCheckEmpty')}
              </p>
            )}
          </section>

          <LinkedFaultsSection faults={faults} />

          <section aria-labelledby="device-history-heading" className="space-y-3">
            <h2 id="device-history-heading" className="text-xl font-black text-foreground">
              {t('checklist.deviceHistoryTitle')}
            </h2>
            {entries.length > 0 ? (
              <ul className="space-y-3">
                {entries.map((entry, index) => (
                  <HistoryEntryRow
                    key={entry.id ?? `${entry.serviceDate ?? entry.createdAt ?? 'entry'}-${index}`}
                    entry={entry}
                  />
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={History}
                title={t('checklist.deviceHistoryEmptyTitle')}
                description={t('checklist.deviceHistoryEmptyDesc')}
                className="rounded-3xl"
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}
