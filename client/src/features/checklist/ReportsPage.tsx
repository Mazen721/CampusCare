import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  CalendarDays,
  OctagonAlert,
  Printer,
  Repeat2,
  Thermometer,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ErrorState } from '@/components/shared/ErrorState';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/AuthContext';
import { checklistReportApi } from '@/features/checklist/checklistApi';
import {
  ChecklistHero,
  ChecklistTabs,
} from '@/features/checklist/ChecklistPages';
import {
  ExpectedStateChip,
  ResultStateChip,
  addDays,
  cairoDateLabel,
  cairoDateTimeLabel,
  cairoTimeLabel,
  cairoToday,
} from '@/features/checklist/checkPresentation';
import { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import type {
  ChecklistAreaCode,
  DailyReport,
  ReportFaultStats,
  ReportSlotSummary,
  ReportTrend,
  WeeklyReport,
} from '@/types/checklist';

/**
 * Reports page (spec 003 Phase 7, T057; FR-036/FR-037/FR-061). Daily for
 * engineer/manager/admin (no per-engineer section), weekly Saturday–Friday
 * for manager/admin only. Figures come from the reports service; print
 * routes render the same payloads as official Arabic A4 (FR-058).
 */

const cardClass =
  'rounded-3xl border border-border/70 bg-card p-5 shadow-card sm:p-6';

function saturdayOf(serviceDate: string): string {
  const [year, month, day] = serviceDate.split('-').map(Number);
  const weekday = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay();
  return addDays(serviceDate, -((weekday + 1) % 7));
}

function ComplianceBar({ summary }: { summary: ReportSlotSummary }) {
  const { t } = useTranslation();
  const percent = summary.compliancePercent;
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <span className="text-xs font-black text-muted-foreground">
          {t('checklist.reportCompliance')}
        </span>
        <span
          className={cn(
            'text-3xl font-black tabular-nums leading-none',
            percent === null
              ? 'text-muted-foreground'
              : percent >= 90
                ? 'text-emerald-600'
                : percent >= 70
                  ? 'text-amber-600'
                  : 'text-rose-600',
          )}
        >
          {summary.complianceLabel}
        </span>
      </div>
      <div
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={percent ?? undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t('checklist.reportCompliance')}
      >
        <div
          className={cn(
            'h-full rounded-full transition-all duration-500',
            percent === null
              ? 'bg-slate-300'
              : percent >= 90
                ? 'bg-emerald-500'
                : percent >= 70
                  ? 'bg-amber-500'
                  : 'bg-rose-500',
          )}
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>
      <p className="mt-1.5 text-[11px] font-bold tabular-nums text-muted-foreground">
        {summary.doneInDenominator}/{summary.denominator} ·{' '}
        {t('checklist.reportDenominatorNote')}
      </p>
    </div>
  );
}

function SummaryChips({ summary }: { summary: ReportSlotSummary }) {
  const { t } = useTranslation();
  const chips: Array<{ label: string; value: number; className: string }> = [
    { label: t('checklist.reportExpected'), value: summary.expected, className: 'bg-mnu-navy text-white' },
    { label: t('checklist.reportDone'), value: summary.done, className: 'bg-emerald-100 text-emerald-800' },
    { label: t('checklist.reportMissed'), value: summary.missed, className: 'bg-rose-100 text-rose-800' },
    { label: t('checklist.reportExcused'), value: summary.excused, className: 'bg-slate-200 text-slate-700' },
    { label: t('checklist.reportPending'), value: summary.pending, className: 'bg-amber-100 text-amber-900' },
    { label: t('checklist.reportEmergency'), value: summary.emergency, className: 'bg-violet-100 text-violet-800' },
    { label: t('checklist.reportLate'), value: summary.late, className: 'bg-orange-100 text-orange-800' },
    { label: t('checklist.reportCritical'), value: summary.criticalFindings, className: 'bg-rose-600 text-white' },
  ];
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <span
          key={chip.label}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black',
            chip.className,
          )}
        >
          {chip.label}
          <span className="tabular-nums">{chip.value}</span>
        </span>
      ))}
      {summary.voidReplacements > 0 ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-black text-sky-800">
          {t('checklist.reportVoidReplacement')}
          <span className="tabular-nums">{summary.voidReplacements}</span>
        </span>
      ) : null}
    </div>
  );
}

function FaultStatsGrid({ faults }: { faults: ReportFaultStats }) {
  const { t } = useTranslation();
  const cells = [
    { label: t('checklist.reportFaultsRaised'), value: String(faults.raised) },
    { label: t('checklist.reportFaultsClosed'), value: String(faults.closed) },
    { label: t('checklist.reportFaultsOpen'), value: String(faults.stillOpen) },
    { label: t('checklist.reportFaultsRejected'), value: String(faults.rejected) },
    { label: t('checklist.reportFaultsCreatedInError'), value: String(faults.createdInError) },
    { label: t('checklist.reportOccurrences'), value: String(faults.occurrencesAppended) },
    {
      label: t('checklist.reportAvgClosure'),
      value: faults.averageClosureHours === null ? '—' : String(faults.averageClosureHours),
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {cells.map((cell) => (
        <div key={cell.label} className="rounded-2xl bg-muted/60 p-3 text-center">
          <p className="text-xl font-black tabular-nums text-mnu-navy">{cell.value}</p>
          <p className="mt-0.5 text-[11px] font-bold leading-snug text-muted-foreground">
            {cell.label}
          </p>
        </div>
      ))}
    </div>
  );
}

function GeneratedStamp({
  generatedAt,
  asOf,
}: {
  generatedAt: string;
  asOf: string | null;
}) {
  const { t } = useTranslation();
  const stamp = cairoDateTimeLabel;
  return (
    <p className="text-xs font-bold tabular-nums text-muted-foreground">
      {t('checklist.reportGeneratedAt', { time: stamp(generatedAt) })}
      {asOf ? ` · ${t('checklist.reportAsOf', { time: stamp(asOf) })}` : ''}
    </p>
  );
}

function DailyReportView({ report }: { report: DailyReport }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  return (
    <div className="space-y-4">
      <section className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-foreground">
              {t('checklist.reportDailyTab')} · {cairoDateLabel(report.date, i18n.language)}
            </h2>
            <GeneratedStamp generatedAt={report.generatedAt} asOf={report.asOf} />
          </div>
          <Link
            to={`/checklist/print/daily?date=${report.date}${report.areaCode ? `&areaCode=${report.areaCode}` : ''}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-mnu-navy px-4 text-xs font-black text-white transition hover:bg-mnu-navy-hover active:scale-[0.98]"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            {t('checklist.reportPrint')}
          </Link>
        </div>
        <div className="mt-4">
          <ComplianceBar summary={report.summary} />
        </div>
        <div className="mt-4">
          <SummaryChips summary={report.summary} />
        </div>
        {report.seededSubmissions > 0 ? (
          <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
            {t('checklist.reportSeededNote', { count: report.seededSubmissions })}
          </p>
        ) : null}
      </section>

      {report.areas.map((area) => (
        <section key={area.areaCode} className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-black text-foreground">
              {isAr ? area.areaLabelAr : area.areaLabel}
            </h3>
            <span className="text-sm font-black tabular-nums text-mnu-navy">
              {area.summary.complianceLabel}
            </span>
          </div>
          <div className="mt-3">
            <SummaryChips summary={area.summary} />
          </div>

          <h4 className="mt-5 text-sm font-black text-foreground">
            {t('checklist.reportSlotsTitle')}
          </h4>
          <ul className="mt-2 divide-y divide-border/70">
            {area.slots.map((slot) => (
              <li
                key={`${slot.templateCode}-${slot.shift}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-foreground">
                    {isAr ? slot.templateLabelAr : slot.templateLabel} ·{' '}
                    {isAr ? slot.shiftLabelAr : slot.shiftLabel}
                  </span>
                  {slot.submission ? (
                    <span className="block text-xs font-bold tabular-nums text-muted-foreground">
                      {isAr
                        ? slot.submission.performerNameAr
                        : slot.submission.performerName}{' '}
                      · {t('checklist.slotInspectedAt', {
                        time: cairoTimeLabel(slot.submission.inspectedAt),
                      })}{' '}
                      · {slot.submission.number}
                      {slot.submission.emergency
                        ? ` · ${t('checklist.slotEmergency')}`
                        : ''}
                      {slot.submission.late ? ` · ${t('checklist.slotLate')}` : ''}
                      {slot.submission.seeded
                        ? ` · ${t('checklist.detailSeeded')}`
                        : ''}
                      {slot.submission.voidReplacement
                        ? ` · ${t('checklist.reportVoidReplacement')}`
                        : ''}
                      {slot.submission.hasCorrections
                        ? ` · ${t('checklist.reportCorrectionApplied')}`
                        : ''}
                    </span>
                  ) : slot.excusedReason ? (
                    <span className="block text-xs font-bold text-muted-foreground">
                      {t('checklist.slotExcusedReason', { reason: slot.excusedReason })}
                    </span>
                  ) : null}
                </span>
                {slot.submission && slot.submission.criticalCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-black text-white">
                    <OctagonAlert className="h-3 w-3" aria-hidden="true" />
                    {slot.submission.criticalCount}
                  </span>
                ) : null}
                <ExpectedStateChip state={slot.state} />
              </li>
            ))}
          </ul>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <h4 className="text-sm font-black text-foreground">
                {t('checklist.reportItemStates')}
              </h4>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(['OK', 'PARTIAL', 'DOWN'] as const).map((state) => (
                  <span key={state} className="inline-flex items-center gap-1.5">
                    <ResultStateChip state={state} />
                    <span className="text-sm font-black tabular-nums">
                      {area.itemStateSummary[state]}
                    </span>
                  </span>
                ))}
              </div>
              <h4 className="mt-4 text-sm font-black text-foreground">
                {t('checklist.reportCriticalTitle')}
              </h4>
              {area.criticalFindings.length === 0 ? (
                <p className="mt-1 text-sm font-bold text-muted-foreground">
                  {t('checklist.reportNoCritical')}
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {area.criticalFindings.map((finding, index) => (
                    <li
                      key={`${finding.submissionNumber}-${finding.itemKey}-${index}`}
                      className="rounded-2xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900"
                    >
                      <span className="font-black">
                        {isAr ? finding.labelAr : finding.label}
                      </span>{' '}
                      · {finding.submissionNumber}
                      {finding.state ? (
                        <>
                          {' '}
                          <ResultStateChip state={finding.state} />
                        </>
                      ) : finding.value !== undefined ? (
                        <span className="tabular-nums">
                          {' '}
                          {finding.value} {finding.unit}
                        </span>
                      ) : null}
                      {finding.note ? <span className="block">{finding.note}</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4 className="text-sm font-black text-foreground">
                {t('checklist.reportReadingsTitle')}
              </h4>
              {area.readings.length === 0 ? (
                <p className="mt-1 text-sm font-bold text-muted-foreground">—</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {area.readings.map((reading, index) => (
                    <li
                      key={`${reading.submissionNumber}-${reading.readingKey}-${index}`}
                      className={cn(
                        'flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2 text-xs font-bold',
                        reading.inRange
                          ? 'bg-emerald-50 text-emerald-900'
                          : 'bg-rose-50 text-rose-900',
                      )}
                    >
                      <span>
                        {isAr ? reading.labelAr : reading.label} · {reading.submissionNumber}
                      </span>
                      <span className="tabular-nums">
                        {reading.value} {reading.unit}
                        {reading.allowedMin !== null && reading.allowedMax !== null
                          ? ` (${reading.allowedMin}–${reading.allowedMax})`
                          : ''}
                        {!reading.inRange ? ` · ${t('checklist.reportOutOfRange')}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <h4 className="mt-5 text-sm font-black text-foreground">
            {t('checklist.reportFaultsTitle')}
          </h4>
          <div className="mt-2">
            <FaultStatsGrid faults={area.faults} />
          </div>
        </section>
      ))}

      {report.annotations && report.annotations.length > 0 ? (
        <section className={cardClass}>
          <h3 className="text-base font-black text-foreground">
            {t('checklist.reportAnnotations')}
          </h3>
          <ul className="mt-2 space-y-2">
            {report.annotations.map((annotation, index) => (
              <li key={index} className="rounded-2xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-950">
                {annotation.text}
                <span className="block text-xs text-amber-800">
                  {isAr ? annotation.authorNameAr : annotation.authorName} ·{' '}
                  {annotation.submissionNumber}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {report.corrections && report.corrections.length > 0 ? (
        <section className={cardClass}>
          <h3 className="text-base font-black text-foreground">
            {t('checklist.reportCorrections')} ({report.corrections.length})
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm font-bold text-muted-foreground">
            {report.corrections.map((correction, index) => (
              <li key={index} className="tabular-nums">
                {correction.submissionNumber} · {correction.fieldPath}:{' '}
                {String(correction.originalValue ?? '—')} ←{' '}
                {String(correction.correctedValue ?? '—')}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function TrendList({ trends, title }: { trends: ReportTrend[]; title: string }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  if (trends.length === 0) return null;
  return (
    <section className={cardClass}>
      <h3 className="flex items-center gap-2 text-base font-black text-foreground">
        <Thermometer className="h-5 w-5 text-mnu-gold-ink" aria-hidden="true" />
        {title}
      </h3>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {trends.map((trend) => (
          <div
            key={`${trend.areaCode}-${trend.readingKey}`}
            className="rounded-2xl bg-muted/60 p-4"
          >
            <p className="text-sm font-black text-foreground">
              {isAr ? trend.labelAr : trend.label} ·{' '}
              {trend.areaCode === 'DATA_CENTER'
                ? t('checklist.areaDataCenter')
                : t('checklist.areaCctvRoom')}
            </p>
            <p className="mt-1 text-xs font-bold tabular-nums text-muted-foreground">
              {trend.average === null
                ? '—'
                : t('checklist.reportTrendAvg', {
                    avg: trend.average,
                    min: trend.min,
                    max: trend.max,
                    unit: trend.unit,
                  })}
              {trend.allowedMin !== null && trend.allowedMax !== null
                ? ` · ${trend.allowedMin}–${trend.allowedMax} ${trend.unit}`
                : ''}
              {trend.outOfRange > 0
                ? ` · ${t('checklist.reportOutOfRange')}: ${trend.outOfRange}`
                : ''}
            </p>
            <div className="mt-3 flex items-end gap-1" aria-hidden="true">
              {trend.byDay.map((day) => {
                const height =
                  day.average === null || trend.max === null || trend.min === null
                    ? 4
                    : 8 +
                      ((day.average - trend.min) /
                        Math.max(1, trend.max - trend.min)) *
                        36;
                return (
                  <div key={day.serviceDate} className="flex flex-1 flex-col items-center gap-1">
                    <div
                      className={cn(
                        'w-full rounded-t-md',
                        day.outOfRange > 0 ? 'bg-rose-500' : 'bg-mnu-navy',
                      )}
                      style={{ height: `${height}px` }}
                    />
                    <span className="text-[9px] font-black tabular-nums text-muted-foreground">
                      {day.serviceDate.slice(8)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function WeeklyReportView({ report }: { report: WeeklyReport }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  return (
    <div className="space-y-4">
      <section className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-foreground">
              {t('checklist.reportWeeklyTab')} ·{' '}
              <span className="tabular-nums">
                {report.weekStart} — {report.weekEnd}
              </span>
            </h2>
            <GeneratedStamp generatedAt={report.generatedAt} asOf={report.asOf} />
          </div>
          <Link
            to={`/checklist/print/weekly?weekStart=${report.weekStart}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-mnu-navy px-4 text-xs font-black text-white transition hover:bg-mnu-navy-hover active:scale-[0.98]"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            {t('checklist.reportPrint')}
          </Link>
        </div>
        <div className="mt-4">
          <ComplianceBar summary={report.summary} />
        </div>
        <div className="mt-4">
          <SummaryChips summary={report.summary} />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {report.areas.map((area) => (
            <div key={area.areaCode} className="rounded-2xl bg-muted/60 p-4">
              <p className="text-sm font-black text-foreground">
                {isAr ? area.areaLabelAr : area.areaLabel}
              </p>
              <div className="mt-2">
                <ComplianceBar summary={area.summary} />
              </div>
            </div>
          ))}
        </div>
        {report.seededExcluded.submissions > 0 ? (
          <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
            {t('checklist.reportSeededNote', {
              count: report.seededExcluded.submissions,
            })}
          </p>
        ) : null}
      </section>

      <section className={cardClass}>
        <h3 className="flex items-center gap-2 text-base font-black text-foreground">
          <CalendarDays className="h-5 w-5 text-mnu-gold-ink" aria-hidden="true" />
          {t('checklist.reportByDay')}
        </h3>
        <ul className="mt-3 space-y-2">
          {report.byDay.map((day) => (
            <li key={day.serviceDate} className="flex items-center gap-3">
              <span className="w-28 shrink-0 text-xs font-black tabular-nums text-muted-foreground">
                {day.serviceDate}
              </span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    'h-full rounded-full',
                    day.summary.compliancePercent === null
                      ? 'bg-slate-300'
                      : day.summary.compliancePercent >= 90
                        ? 'bg-emerald-500'
                        : day.summary.compliancePercent >= 70
                          ? 'bg-amber-500'
                          : 'bg-rose-500',
                  )}
                  style={{ width: `${day.summary.compliancePercent ?? 0}%` }}
                />
              </div>
              <span className="w-20 shrink-0 text-end text-xs font-black tabular-nums">
                {day.summary.complianceLabel} ({day.summary.doneInDenominator}/
                {day.summary.denominator})
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className={cardClass}>
        <h3 className="flex items-center gap-2 text-base font-black text-foreground">
          <Users className="h-5 w-5 text-mnu-gold-ink" aria-hidden="true" />
          {t('checklist.reportPerEngineer')}
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="border-b border-border text-start text-xs font-black text-muted-foreground">
                <th className="py-2 pe-3 text-start">{t('checklist.reportEngineer')}</th>
                <th className="py-2 pe-3 text-start">{t('checklist.reportPerformed')}</th>
                <th className="py-2 pe-3 text-start">{t('checklist.reportLate')}</th>
                <th className="py-2 text-start">{t('checklist.reportCritical')}</th>
              </tr>
            </thead>
            <tbody>
              {report.perEngineer.map((engineer) => (
                <tr key={engineer.engineerId} className="border-b border-border/60 font-bold">
                  <td className="py-2 pe-3">{isAr ? engineer.nameAr : engineer.name}</td>
                  <td className="py-2 pe-3 tabular-nums">{engineer.performed}</td>
                  <td className="py-2 pe-3 tabular-nums">{engineer.late}</td>
                  <td className="py-2 tabular-nums">{engineer.criticalFindings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={cardClass}>
        <h3 className="flex items-center gap-2 text-base font-black text-foreground">
          <Repeat2 className="h-5 w-5 text-mnu-gold-ink" aria-hidden="true" />
          {t('checklist.reportRecurring')}
        </h3>
        {report.recurring.length === 0 ? (
          <p className="mt-2 text-sm font-bold text-muted-foreground">
            {t('checklist.reportNoCritical')}
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {report.recurring.map((item) => (
              <li
                key={`${item.areaCode}-${item.itemKey}`}
                className="flex flex-wrap items-center gap-2 rounded-2xl bg-muted/60 px-3 py-2.5"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-black">
                  {isAr ? item.labelAr : item.label}
                </span>
                <ResultStateChip state={item.worstState} />
                <span className="text-xs font-black tabular-nums text-muted-foreground">
                  {t('checklist.reportRecurringDays', {
                    days: item.days,
                    occurrences: item.occurrences,
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <TrendList trends={report.trends} title={t('checklist.reportTrends')} />
      <TrendList
        trends={report.maintenanceTrends}
        title={t('checklist.reportMaintenanceTrends')}
      />

      <section className={cardClass}>
        <h3 className="text-base font-black text-foreground">
          {t('checklist.reportFaultsTitle')}
        </h3>
        <div className="mt-3">
          <FaultStatsGrid faults={report.faults} />
        </div>
      </section>

      <section className={cardClass}>
        <h3 className="text-base font-black text-foreground">
          {t('checklist.reportKpiTitle')}
        </h3>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {report.kpis.map((areaKpi) => (
            <div key={areaKpi.areaCode} className="rounded-2xl bg-muted/60 p-4">
              <p className="text-sm font-black text-foreground">
                {areaKpi.areaCode === 'DATA_CENTER'
                  ? t('checklist.areaDataCenter')
                  : t('checklist.areaCctvRoom')}
              </p>
              {!areaKpi.handover ? (
                <p className="mt-1 text-sm font-bold text-muted-foreground">
                  {t('checklist.reportKpiNone')}
                </p>
              ) : (
                <>
                  <ul className="mt-2 space-y-1.5">
                    {areaKpi.values.map((kpi) => (
                      <li
                        key={kpi.kpiKey}
                        className="flex items-center justify-between gap-2 text-sm font-bold"
                      >
                        <span>{isAr ? kpi.labelAr : kpi.label}</span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-xs font-black tabular-nums',
                            kpi.attained
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800',
                          )}
                        >
                          {kpi.value} {kpi.unit} · {isAr ? kpi.targetAr : kpi.target}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] font-bold text-muted-foreground">
                    {t('checklist.reportKpiSource', {
                      source: areaKpi.handover.kpiSourceNote,
                      from: areaKpi.handover.kpiPeriodStart,
                      to: areaKpi.handover.kpiPeriodEnd,
                      number: areaKpi.handover.number,
                    })}
                  </p>
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      {report.annotations.length > 0 ? (
        <section className={cardClass}>
          <h3 className="text-base font-black text-foreground">
            {t('checklist.reportAnnotations')}
          </h3>
          <ul className="mt-2 space-y-2">
            {report.annotations.map((annotation, index) => (
              <li key={index} className="rounded-2xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-950">
                {annotation.text}
                <span className="block text-xs text-amber-800">
                  {isAr ? annotation.authorNameAr : annotation.authorName} ·{' '}
                  {annotation.submissionNumber}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function ChecklistReportsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isManagerOrAdmin =
    user?.role === 'MAINTENANCE_MANAGER' || user?.role === 'SUPER_ADMIN';
  const [tab, setTab] = useState<'daily' | 'weekly'>('daily');
  const [date, setDate] = useState(cairoToday());
  const [areaCode, setAreaCode] = useState<'' | ChecklistAreaCode>('');
  const [weekStart, setWeekStart] = useState(() => saturdayOf(cairoToday()));
  const activeTab = isManagerOrAdmin ? tab : 'daily';

  const dailyQuery = useQuery({
    queryKey: ['checklist', 'report', 'daily', date, areaCode],
    queryFn: () =>
      checklistReportApi.dailyReport({
        date,
        areaCode: areaCode || undefined,
      }),
    enabled: activeTab === 'daily',
  });
  const weeklyQuery = useQuery({
    queryKey: ['checklist', 'report', 'weekly', weekStart],
    queryFn: () => checklistReportApi.weeklyReport({ weekStart }),
    enabled: activeTab === 'weekly' && isManagerOrAdmin,
  });

  const heroStats = useMemo(() => {
    const summary =
      activeTab === 'daily' ? dailyQuery.data?.summary : weeklyQuery.data?.summary;
    return [
      { value: summary?.complianceLabel ?? '—', label: t('checklist.reportCompliance') },
      { value: String(summary?.done ?? 0), label: t('checklist.reportDone') },
      { value: String(summary?.criticalFindings ?? 0), label: t('checklist.reportCritical') },
    ];
  }, [activeTab, dailyQuery.data, weeklyQuery.data, t]);

  const inputClass =
    'min-h-11 rounded-2xl border border-border bg-card px-3 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold';

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={t('checklist.reportsTitle')}
        subtitle={t('checklist.reportsSubtitle')}
        icon={BarChart3}
        stats={heroStats}
      />
      <ChecklistTabs active="reports" />

      <div className="flex flex-wrap items-end gap-2">
        <div
          className="flex rounded-full border border-border bg-card p-1"
          role="tablist"
          aria-label={t('checklist.reportsTitle')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'daily'}
            onClick={() => setTab('daily')}
            className={cn(
              'min-h-11 rounded-full px-4 text-xs font-black transition active:scale-[0.98]',
              activeTab === 'daily'
                ? 'bg-mnu-navy text-white'
                : 'text-foreground hover:text-mnu-navy',
            )}
          >
            {t('checklist.reportDailyTab')}
          </button>
          {isManagerOrAdmin ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'weekly'}
              onClick={() => setTab('weekly')}
              className={cn(
                'min-h-11 rounded-full px-4 text-xs font-black transition active:scale-[0.98]',
                activeTab === 'weekly'
                  ? 'bg-mnu-navy text-white'
                  : 'text-foreground hover:text-mnu-navy',
              )}
            >
              {t('checklist.reportWeeklyTab')}
            </button>
          ) : null}
        </div>
        {activeTab === 'daily' ? (
          <>
            <label className="flex flex-col gap-1 text-xs font-black text-muted-foreground">
              {t('checklist.reportDate')}
              <input
                type="date"
                value={date}
                max={cairoToday()}
                onChange={(event) => setDate(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-black text-muted-foreground">
              {t('checklist.reportArea')}
              <select
                value={areaCode}
                onChange={(event) =>
                  setAreaCode(event.target.value as '' | ChecklistAreaCode)
                }
                className={inputClass}
              >
                <option value="">{t('checklist.reportAllAreas')}</option>
                <option value="DATA_CENTER">{t('checklist.areaDataCenter')}</option>
                <option value="CCTV_ROOM">{t('checklist.areaCctvRoom')}</option>
              </select>
            </label>
          </>
        ) : (
          <label className="flex flex-col gap-1 text-xs font-black text-muted-foreground">
            {t('checklist.reportWeekStart')}
            <input
              type="date"
              value={weekStart}
              max={cairoToday()}
              onChange={(event) =>
                setWeekStart(saturdayOf(event.target.value || cairoToday()))
              }
              className={inputClass}
            />
          </label>
        )}
      </div>

      {activeTab === 'daily' ? (
        dailyQuery.isLoading ? (
          <Skeleton className="h-64 rounded-3xl" />
        ) : dailyQuery.error ? (
          <ErrorState
            title={t('checklist.reportLoadError')}
            message={getErrorMessage(dailyQuery.error)}
            onRetry={() => void dailyQuery.refetch()}
          />
        ) : dailyQuery.data ? (
          <DailyReportView report={dailyQuery.data} />
        ) : null
      ) : weeklyQuery.isLoading ? (
        <Skeleton className="h-64 rounded-3xl" />
      ) : weeklyQuery.error ? (
        <ErrorState
          title={t('checklist.reportLoadError')}
          message={getErrorMessage(weeklyQuery.error)}
          onRetry={() => void weeklyQuery.refetch()}
        />
      ) : weeklyQuery.data ? (
        <WeeklyReportView report={weeklyQuery.data} />
      ) : null}
    </div>
  );
}
