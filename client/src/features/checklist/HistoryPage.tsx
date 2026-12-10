import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  Cctv,
  ChevronLeft,
  ChevronRight,
  History,
  OctagonAlert,
  Printer,
  Server,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  checklistCheckApi,
  checklistExceptionApi,
} from '@/features/checklist/checklistApi';
import {
  AmendmentDialog,
  CorrectionQueueSection,
  CorrectionRequestDialog,
  ReasonDialog,
} from '@/features/checklist/ExceptionActions';
import { useAuth } from '@/features/auth/AuthContext';
import { LinkedFaultsSection } from '@/features/checklist/FaultsPage';
import {
  ChecklistHero,
  ChecklistTabs,
} from '@/features/checklist/ChecklistPages';
import {
  ResultStateChip,
  cairoDateLabel,
  cairoTimeLabel,
} from '@/features/checklist/checkPresentation';
import { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_AREA_LABEL_KEYS,
  CHECKLIST_SHIFT_LABEL_KEYS,
  CHECKLIST_TEMPLATE_CODES,
  CHECKLIST_TEMPLATE_LABEL_KEYS,
  type ChecklistAreaCode,
  type ChecklistShift,
  type ChecklistSubmissionSummary,
  type ChecklistTemplateCode,
} from '@/types/checklist';

const PAGE_SIZE = 20;

function SubmissionRow({ submission }: { submission: ChecklistSubmissionSummary }) {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language === 'ar';
  const AreaIcon = submission.areaCode === 'DATA_CENTER' ? Server : Cctv;
  const Chevron = isArabic ? ChevronLeft : ChevronRight;
  return (
    <li>
      <Link
        to={`/checklist/history/${submission.id}`}
        className="flex min-w-0 items-center gap-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card transition hover:border-mnu-gold/70 active:scale-[0.995] sm:p-5"
      >
        <span
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
            submission.areaCode === 'DATA_CENTER'
              ? 'bg-mnu-navy text-mnu-gold'
              : 'bg-teal-700 text-white',
          )}
        >
          <AreaIcon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black text-foreground sm:text-base">
              {isArabic ? submission.templateLabelAr : submission.templateLabel}
            </span>
            <ResultStateChip state={submission.overallState} />
            {submission.criticalCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-black text-white">
                <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {t('checklist.detailCriticalCount', { count: submission.criticalCount })}
              </span>
            ) : null}
            {submission.emergency ? (
              <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-black text-violet-800">
                {t('checklist.slotEmergency')}
              </span>
            ) : null}
            {submission.seeded ? (
              <span className="rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-black text-slate-600">
                {t('checklist.detailSeeded')}
              </span>
            ) : null}
          </span>
          <span className="mt-1 block truncate text-xs font-semibold text-muted-foreground">
            {cairoDateLabel(submission.serviceDate, i18n.language)} ·{' '}
            {t(CHECKLIST_SHIFT_LABEL_KEYS[submission.shift])} ·{' '}
            {t('checklist.slotPerformer', {
              name: isArabic ? submission.performerNameAr : submission.performerName,
            })}
          </span>
          <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            <span>
              {t('checklist.slotInspectedAt', {
                time: cairoTimeLabel(submission.inspectedAt),
              })}
            </span>
            <span dir="ltr" className="font-black tabular-nums">
              {submission.number}
            </span>
            {submission.late ? (
              <span className="font-bold text-amber-700">{t('checklist.slotLate')}</span>
            ) : null}
          </span>
        </span>
        <Chevron className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

const selectClass =
  'min-h-11 rounded-2xl border border-border bg-card px-3 text-sm font-bold text-foreground';

export function ChecklistHistoryPage() {
  const { t, i18n } = useTranslation();
  const [areaCode, setAreaCode] = useState<'ALL' | ChecklistAreaCode>('ALL');
  const [templateCode, setTemplateCode] = useState<'ALL' | ChecklistTemplateCode>('ALL');
  const [shift, setShift] = useState<'ALL' | ChecklistShift>('ALL');
  const [performerId, setPerformerId] = useState<string>('ALL');
  const [hasCritical, setHasCritical] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const engineersQuery = useQuery({
    queryKey: ['checklist', 'engineers'],
    queryFn: () => checklistCheckApi.listEngineers(),
  });

  const historyQuery = useInfiniteQuery({
    queryKey: [
      'checklist',
      'history',
      areaCode,
      templateCode,
      shift,
      performerId,
      hasCritical,
      from,
      to,
    ],
    queryFn: ({ pageParam }) =>
      checklistCheckApi.listSubmissions({
        areaCode: areaCode === 'ALL' ? undefined : areaCode,
        templateCode: templateCode === 'ALL' ? undefined : templateCode,
        shift: shift === 'ALL' ? undefined : shift,
        performerId: performerId === 'ALL' ? undefined : performerId,
        hasCritical: hasCritical || undefined,
        from: from || undefined,
        to: to || undefined,
        page: pageParam,
        limit: PAGE_SIZE,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page * lastPage.limit < lastPage.total ? lastPage.page + 1 : undefined,
  });

  const submissions = historyQuery.data?.pages.flatMap((page) => page.data) ?? [];
  const total = historyQuery.data?.pages[0]?.total ?? 0;

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={t('checklist.historyTitle')}
        subtitle={t('checklist.historySubtitle')}
        icon={History}
        stats={[{ value: String(total), label: t('checklist.historyTitle') }]}
      />
      <ChecklistTabs active="history" />
      <CorrectionQueueSection />

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t('checklist.deviceArea')}
          value={areaCode}
          onChange={(event) => setAreaCode(event.target.value as typeof areaCode)}
          className={selectClass}
        >
          <option value="ALL">{t('checklist.devicesAllAreas')}</option>
          {CHECKLIST_AREA_CODES.map((code) => (
            <option key={code} value={code}>
              {t(CHECKLIST_AREA_LABEL_KEYS[code])}
            </option>
          ))}
        </select>
        <select
          aria-label={t('checklist.historyTitle')}
          value={templateCode}
          onChange={(event) => setTemplateCode(event.target.value as typeof templateCode)}
          className={selectClass}
        >
          <option value="ALL">{t('checklist.historyFilterAll')}</option>
          {CHECKLIST_TEMPLATE_CODES.map((code) => (
            <option key={code} value={code}>
              {t(CHECKLIST_TEMPLATE_LABEL_KEYS[code])}
            </option>
          ))}
        </select>
        <select
          aria-label={t('checklist.morningShift')}
          value={shift}
          onChange={(event) => setShift(event.target.value as typeof shift)}
          className={selectClass}
        >
          <option value="ALL">{t('checklist.historyFilterAll')}</option>
          <option value="MORNING">{t('checklist.morningShift')}</option>
          <option value="EVENING">{t('checklist.eveningShift')}</option>
        </select>
        <select
          aria-label={t('checklist.historyEngineer')}
          value={performerId}
          onChange={(event) => setPerformerId(event.target.value)}
          className={selectClass}
        >
          <option value="ALL">{t('checklist.historyFilterAll')}</option>
          {(engineersQuery.data?.engineers ?? []).map((engineer) => (
            <option key={engineer.id} value={engineer.id}>
              {i18n.language === 'ar' ? engineer.nameAr : engineer.name}
            </option>
          ))}
        </select>
        <label className="flex min-h-11 items-center gap-2 rounded-2xl border border-border bg-card px-3 text-sm font-bold">
          <input
            type="checkbox"
            checked={hasCritical}
            onChange={(event) => setHasCritical(event.target.checked)}
            className="h-5 w-5 accent-rose-600"
          />
          {t('checklist.historyHasCritical')}
        </label>
        <label className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
          {t('checklist.historyFrom')}
          <Input
            type="date"
            dir="ltr"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="min-h-11 w-40 rounded-2xl"
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
          {t('checklist.historyTo')}
          <Input
            type="date"
            dir="ltr"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="min-h-11 w-40 rounded-2xl"
          />
        </label>
      </div>

      {historyQuery.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-28 rounded-3xl" />
          ))}
        </div>
      ) : historyQuery.isError ? (
        <ErrorState
          title={t('checklist.historyLoadError')}
          message={getErrorMessage(historyQuery.error)}
          onRetry={() => void historyQuery.refetch()}
        />
      ) : submissions.length === 0 ? (
        <EmptyState
          title={t('checklist.historyEmptyTitle')}
          description={t('checklist.historyEmptyDesc')}
          icon={History}
        />
      ) : (
        <>
          <ul className="space-y-3">
            {submissions.map((submission) => (
              <SubmissionRow key={submission.id} submission={submission} />
            ))}
          </ul>
          {historyQuery.hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full rounded-2xl font-black"
              disabled={historyQuery.isFetchingNextPage}
              onClick={() => void historyQuery.fetchNextPage()}
            >
              {t('checklist.historyLoadMore')}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

export function ChecklistSubmissionDetailPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [amendmentOpen, setAmendmentOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const { id } = useParams();
  const isArabic = i18n.language === 'ar';
  const detailQuery = useQuery({
    queryKey: ['checklist', 'submission', id],
    queryFn: () => checklistCheckApi.getSubmission(id ?? ''),
    enabled: Boolean(id),
  });
  const submission = detailQuery.data?.submission;
  const voidMutation = useMutation({
    mutationFn: (reason: string) =>
      checklistExceptionApi.voidSubmission(id ?? '', reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['checklist'] });
      toast.success(t('checklist.voidSuccess'));
      setVoidOpen(false);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-40 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    );
  }
  if (detailQuery.isError || !submission) {
    return (
      <ErrorState
        title={t('checklist.detailLoadError')}
        message={getErrorMessage(detailQuery.error)}
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={isArabic ? submission.templateLabelAr : submission.templateLabel}
        subtitle={`${cairoDateLabel(submission.serviceDate, i18n.language)} · ${t(CHECKLIST_SHIFT_LABEL_KEYS[submission.shift])}`}
        icon={History}
        stats={[
          { value: submission.number, label: t('checklist.historyTitle') },
          {
            value: String(submission.criticalCount),
            label: t('checklist.boardCritical'),
          },
        ]}
      />
      <ChecklistTabs active="history" />

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
          <Link to={`/checklist/print/check/${submission.id}`}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            {t('checklist.reportPrint')}
          </Link>
        </Button>
      </div>
      {!submission.voided ? (
        <div className="flex flex-wrap gap-2">
          {user?.role === 'ENGINEER' ||
          (user?.role === 'MAINTENANCE_MANAGER' &&
            submission.emergency &&
            submission.performerId === user.id) ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 rounded-2xl border-amber-300 font-black text-amber-800 hover:bg-amber-50 sm:flex-none sm:px-6"
              onClick={() => setCorrectionOpen(true)}
            >
              {t('checklist.correctionRequestAction')}
            </Button>
          ) : null}
          {user?.role === 'MAINTENANCE_MANAGER' ||
          user?.role === 'SUPER_ADMIN' ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 rounded-2xl font-black sm:flex-none sm:px-6"
                onClick={() => setAmendmentOpen(true)}
              >
                {t('checklist.amendmentAction')}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 rounded-2xl border-rose-300 font-black text-rose-700 hover:bg-rose-50 sm:flex-none sm:px-6"
                onClick={() => setVoidOpen(true)}
              >
                {t('checklist.voidAction')}
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
      <CorrectionRequestDialog
        submission={submission}
        open={correctionOpen}
        onOpenChange={setCorrectionOpen}
      />
      <AmendmentDialog
        submission={submission}
        open={amendmentOpen}
        onOpenChange={setAmendmentOpen}
      />
      <ReasonDialog
        open={voidOpen}
        onOpenChange={setVoidOpen}
        title={t('checklist.voidTitle')}
        description={t('checklist.voidDesc')}
        reasonLabel={t('checklist.voidReason')}
        confirmLabel={t('checklist.voidConfirm')}
        destructive
        pending={voidMutation.isPending}
        onConfirm={(reason) => voidMutation.mutate(reason)}
      />

      <section className="rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-black text-foreground">
            {t('checklist.detailOverall')}
          </span>
          <ResultStateChip state={submission.overallState} />
          {submission.criticalCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-black text-white">
              <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
              {t('checklist.detailCriticalCount', { count: submission.criticalCount })}
            </span>
          ) : null}
          {submission.emergency ? (
            <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-black text-violet-800">
              {t('checklist.slotEmergency')}
            </span>
          ) : null}
          {submission.late ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-900">
              {t('checklist.slotLate')}
            </span>
          ) : null}
          {submission.submittedLate ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-900">
              {t('checklist.slotSubmittedLate')}
            </span>
          ) : null}
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs font-bold text-muted-foreground">
              {t('checklist.detailPerformer')}
            </dt>
            <dd className="mt-0.5 font-black text-foreground">
              {isArabic ? submission.performerNameAr : submission.performerName}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-muted-foreground">
              {t('checklist.formInspectedAt')}
            </dt>
            <dd className="mt-0.5 font-black tabular-nums text-foreground" dir="ltr">
              {submission.serviceDate} {cairoTimeLabel(submission.inspectedAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-muted-foreground">
              {t('checklist.slotSubmittedAt', { time: '' }).trim()}
            </dt>
            <dd className="mt-0.5 font-black tabular-nums text-foreground" dir="ltr">
              {cairoTimeLabel(submission.submittedAt)}
            </dd>
          </div>
        </dl>
        {submission.voided ? (
          <p className="mt-3 rounded-2xl bg-rose-50 p-3 text-sm font-bold text-rose-800">
            {t('checklist.detailVoided', { reason: submission.voided.reason })}
          </p>
        ) : null}
        {submission.notesActions ? (
          <div className="mt-4">
            <h3 className="text-sm font-black text-foreground">
              {t('checklist.formNotesActions')}
            </h3>
            <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
              {submission.notesActions}
            </p>
          </div>
        ) : null}
        {submission.overallNote ? (
          <div className="mt-4">
            <h3 className="text-sm font-black text-foreground">
              {t('checklist.formOverallNote')}
            </h3>
            <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
              {submission.overallNote}
            </p>
          </div>
        ) : null}
      </section>

      <section className="space-y-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
        <h2 className="text-base font-black text-foreground sm:text-lg">
          {t('checklist.detailItems')}
        </h2>
        <ul className="divide-y divide-border/60">
          {submission.itemResults.map((item) => (
            <li key={item.itemKey} className="flex flex-wrap items-center gap-2 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black text-foreground">
                  {isArabic ? item.labelAr : item.label}
                </span>
                {item.note ? (
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {item.note}
                  </span>
                ) : null}
                {item.downCount !== null && item.quantity !== null ? (
                  <span className="mt-0.5 block text-xs font-bold text-muted-foreground">
                    {t('checklist.formDownCount')}: {item.downCount} / {item.quantity}
                  </span>
                ) : null}
              </span>
              {item.isCriticalFinding ? (
                <OctagonAlert className="h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
              ) : null}
              <ResultStateChip state={item.state} />
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
        <h2 className="text-base font-black text-foreground sm:text-lg">
          {t('checklist.detailReadings')}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {submission.readings.map((reading) => (
            <li
              key={reading.readingKey}
              className={cn(
                'rounded-2xl border p-3.5',
                reading.inRange
                  ? 'border-border/60'
                  : 'border-rose-200 bg-rose-50/50',
              )}
            >
              <p className="text-xs font-bold text-muted-foreground">
                {isArabic ? reading.labelAr : reading.label}
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums text-foreground" dir="ltr">
                {reading.value}{' '}
                <span className="text-sm font-bold text-muted-foreground">
                  {reading.unit}
                </span>
              </p>
              <p
                className={cn(
                  'mt-1 text-xs font-black',
                  reading.inRange ? 'text-emerald-700' : 'text-rose-700',
                )}
              >
                {t(reading.inRange ? 'checklist.formInRange' : 'checklist.formOutOfRange')}
                {reading.allowedMin !== null && reading.allowedMax !== null
                  ? ` · ${t('checklist.formAllowedRange', {
                      min: reading.allowedMin,
                      max: reading.allowedMax,
                      unit: reading.unit,
                    })}`
                  : ''}
              </p>
              {reading.note ? (
                <p className="mt-1 text-xs text-muted-foreground">{reading.note}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <LinkedFaultsSection faults={submission.linkedFaults ?? []} />

      {submission.corrections.length > 0 ? (
        <section className="space-y-2 rounded-3xl border border-amber-200 bg-amber-50/60 p-4 shadow-card sm:p-5">
          <h2 className="text-base font-black text-foreground">
            {t('checklist.detailCorrections')}
          </h2>
          {submission.corrections.map((correction, index) => (
            <p key={index} className="text-sm text-muted-foreground" dir="ltr">
              {correction.fieldPath}: {JSON.stringify(correction.correctedValue)}
            </p>
          ))}
        </section>
      ) : null}

      {submission.amendments && submission.amendments.length > 0 ? (
        <section className="space-y-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
          <h2 className="text-base font-black text-foreground">
            {t('checklist.detailAmendments')}
          </h2>
          {submission.amendments.map((amendment, index) => (
            <article key={index} className="rounded-2xl bg-muted/50 p-3.5">
              <p className="text-sm text-foreground">{amendment.text}</p>
              <p className="mt-1 text-xs font-bold text-muted-foreground">
                {isArabic ? amendment.authorNameAr : amendment.authorName} ·{' '}
                {cairoTimeLabel(amendment.at)}
              </p>
              {amendment.reportAnnotation ? (
                <p className="mt-1 text-xs font-black text-sky-800">
                  {t('checklist.amendmentAnnotationLabel', {
                    period: amendment.reportAnnotation.periodKey,
                    text: amendment.reportAnnotation.text,
                  })}
                </p>
              ) : null}
            </article>
          ))}
        </section>
      ) : null}

      <Button asChild variant="ghost" className="min-h-11 rounded-2xl font-black">
        <Link to="/checklist/history">{t('checklist.detailBack')}</Link>
      </Button>
    </div>
  );
}
