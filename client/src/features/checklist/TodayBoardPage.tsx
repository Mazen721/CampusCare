import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Cctv,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  OctagonAlert,
  Play,
  Server,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/AuthContext';
import {
  checklistCheckApi,
  checklistExceptionApi,
} from '@/features/checklist/checklistApi';
import { ReasonDialog } from '@/features/checklist/ExceptionActions';
import {
  ChecklistHero,
  ChecklistTabs,
} from '@/features/checklist/ChecklistPages';
import {
  ExpectedStateChip,
  ResultStateChip,
  addDays,
  cairoDateLabel,
  cairoTimeLabel,
  cairoToday,
} from '@/features/checklist/checkPresentation';
import { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CHECKLIST_SHIFT_LABEL_KEYS,
  CHECKLIST_SHIFT_WINDOWS,
  type ChecklistShift,
  type OverdueSlot,
  type TodayBoardSlot,
} from '@/types/checklist';

function formatHour(hour: number): string {
  return `${String(hour % 24).padStart(2, '0')}:00`;
}

function SlotCard({ slot }: { slot: TodayBoardSlot }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [excuseOpen, setExcuseOpen] = useState(false);
  const [unexcuseOpen, setUnexcuseOpen] = useState(false);
  const isManagerOrAdmin =
    user?.role === 'MAINTENANCE_MANAGER' || user?.role === 'SUPER_ADMIN';
  const excuseMutation = useMutation({
    mutationFn: (reason: string) =>
      checklistExceptionApi.excuseSlot({
        areaCode: slot.areaCode,
        templateCode: slot.templateCode,
        serviceDate: slot.serviceDate,
        shift: slot.shift,
        reason,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['checklist'] });
      toast.success(t('checklist.excuseSuccess'));
      setExcuseOpen(false);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const unexcuseMutation = useMutation({
    mutationFn: (reason: string) =>
      checklistExceptionApi.unexcuseSlot({
        areaCode: slot.areaCode,
        templateCode: slot.templateCode,
        serviceDate: slot.serviceDate,
        shift: slot.shift,
        reason,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['checklist'] });
      toast.success(t('checklist.unexcuseSuccess'));
      setUnexcuseOpen(false);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const isArabic = i18n.language === 'ar';
  const AreaIcon = slot.areaCode === 'DATA_CENTER' ? Server : Cctv;
  const window = CHECKLIST_SHIFT_WINDOWS[slot.shift];
  const submission = slot.submission;
  const performerName = submission
    ? isArabic
      ? submission.performerNameAr
      : submission.performerName
    : null;

  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-3xl border bg-card p-4 shadow-card transition sm:p-5',
        slot.state === 'MISSED'
          ? 'border-rose-300 ring-1 ring-rose-200'
          : slot.state === 'DONE'
            ? 'border-emerald-200'
            : 'border-border/70',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
            slot.areaCode === 'DATA_CENTER'
              ? 'bg-mnu-navy text-mnu-gold'
              : 'bg-teal-700 text-white',
          )}
        >
          <AreaIcon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black text-foreground sm:text-base">
            {isArabic ? slot.templateLabelAr : slot.templateLabel}
          </p>
          <p className="mt-0.5 text-xs font-semibold text-muted-foreground">
            {t(
              slot.areaCode === 'DATA_CENTER'
                ? 'checklist.areaDataCenter'
                : 'checklist.areaCctvRoom',
            )}{' '}
            · {t(CHECKLIST_SHIFT_LABEL_KEYS[slot.shift])}{' '}
            <span dir="ltr" className="tabular-nums">
              {formatHour(window.startHour)}–{formatHour(window.endHour)}
            </span>
          </p>
        </div>
        <ExpectedStateChip state={slot.state} />
      </div>

      {submission ? (
        <div className="space-y-2 rounded-2xl bg-muted/50 p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <ResultStateChip state={submission.overallState} />
            {submission.criticalCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-black text-white">
                <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                {t('checklist.detailCriticalCount', { count: submission.criticalCount })}
              </span>
            ) : null}
            {slot.emergency ? (
              <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-black text-violet-800">
                {t('checklist.slotEmergency')}
              </span>
            ) : null}
            {submission.voidReplacement ? (
              <span className="rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-black text-sky-800">
                {t('checklist.voidReplacement')}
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
          <p className="font-bold text-foreground">
            {t('checklist.slotPerformer', { name: performerName ?? '' })}
          </p>
          <p className="flex flex-wrap gap-x-3 text-muted-foreground">
            <span>
              {t('checklist.slotInspectedAt', {
                time: cairoTimeLabel(submission.inspectedAt),
              })}
            </span>
            <span>
              {t('checklist.slotSubmittedAt', {
                time: cairoTimeLabel(submission.submittedAt),
              })}
            </span>
            <span dir="ltr" className="font-black tabular-nums">
              {submission.number}
            </span>
          </p>
        </div>
      ) : slot.state === 'EXCUSED' && slot.excusedReason ? (
        <p className="rounded-2xl bg-muted/50 p-3 text-xs font-semibold text-muted-foreground">
          {t('checklist.slotExcusedReason', { reason: slot.excusedReason })}
        </p>
      ) : null}

      <div className="mt-auto">
        {submission ? (
          <Button asChild variant="outline" className="min-h-11 w-full rounded-2xl font-black">
            <Link to={`/checklist/history/${submission.id}`}>
              {t('checklist.slotViewCheck')}
            </Link>
          </Button>
        ) : slot.canSubmit && user?.role === 'ENGINEER' ? (
          <Button asChild className="min-h-11 w-full rounded-2xl bg-mnu-navy font-black text-white hover:bg-mnu-navy/90">
            <Link
              to={`/checklist/check/${slot.templateCode}?date=${slot.serviceDate}&shift=${slot.shift}`}
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {t('checklist.slotStartCheck')}
            </Link>
          </Button>
        ) : slot.state === 'PENDING' ? (
          <p className="text-center text-xs font-bold text-muted-foreground">
            {t('checklist.slotNotStarted')}
          </p>
        ) : slot.state === 'MISSED' && !slot.canSubmit ? (
          <p className="text-center text-xs font-bold text-rose-700">
            {t('checklist.slotCutoffPassed')}
          </p>
        ) : null}
        {isManagerOrAdmin && !submission && slot.state !== 'NOT_EXPECTED' ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {user?.role === 'MAINTENANCE_MANAGER' && slot.canSubmit ? (
              <Button
                asChild
                variant="outline"
                className="min-h-11 flex-1 rounded-2xl border-violet-300 font-black text-violet-800 hover:bg-violet-50"
              >
                <Link
                  to={`/checklist/check/${slot.templateCode}?date=${slot.serviceDate}&shift=${slot.shift}&emergency=1`}
                >
                  {t('checklist.emergencyAction')}
                </Link>
              </Button>
            ) : null}
            {slot.state === 'EXCUSED' ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 rounded-2xl font-black"
                onClick={() => setUnexcuseOpen(true)}
              >
                {t('checklist.unexcuseAction')}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 rounded-2xl font-black"
                onClick={() => setExcuseOpen(true)}
              >
                {t('checklist.excuseAction')}
              </Button>
            )}
          </div>
        ) : null}
      </div>
      <ReasonDialog
        open={excuseOpen}
        onOpenChange={setExcuseOpen}
        title={t('checklist.excuseTitle')}
        description={t('checklist.excuseDesc')}
        reasonLabel={t('checklist.excuseReason')}
        placeholder={t('checklist.excuseReasonPlaceholder')}
        confirmLabel={t('checklist.excuseConfirm')}
        pending={excuseMutation.isPending}
        onConfirm={(reason) => excuseMutation.mutate(reason)}
      />
      <ReasonDialog
        open={unexcuseOpen}
        onOpenChange={setUnexcuseOpen}
        title={t('checklist.unexcuseTitle')}
        description={t('checklist.unexcuseDesc')}
        reasonLabel={t('checklist.unexcuseReason')}
        confirmLabel={t('checklist.unexcuseConfirm')}
        pending={unexcuseMutation.isPending}
        onConfirm={(reason) => unexcuseMutation.mutate(reason)}
      />
    </li>
  );
}

function OverdueStrip({
  overdue,
}: {
  overdue: { count: number; slots: OverdueSlot[] };
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const isArabic = i18n.language === 'ar';
  const ackMutation = useMutation({
    mutationFn: (
      input:
        | { date: string }
        | {
            areaCode: OverdueSlot['areaCode'];
            templateCode: OverdueSlot['templateCode'];
            serviceDate: string;
            shift: OverdueSlot['shift'];
          },
    ) => checklistExceptionApi.acknowledgeOverdue(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['checklist'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(t('checklist.overdueAckSuccess'));
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  if (overdue.count === 0) return null;
  const dates = [...new Set(overdue.slots.map((slot) => slot.serviceDate))];
  return (
    <section className="space-y-3 rounded-3xl border border-rose-300 bg-rose-50/70 p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-black text-rose-900 sm:text-lg">
            <OctagonAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t('checklist.overdueTitle')}
            <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-black text-white">
              {overdue.count}
            </span>
          </h2>
          <p className="mt-1 text-sm text-rose-900/80">
            {t('checklist.overdueDesc', { count: overdue.count })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {dates.map((date) => (
            <Button
              key={date}
              type="button"
              variant="outline"
              disabled={ackMutation.isPending}
              className="min-h-11 rounded-2xl border-rose-300 bg-white font-black text-rose-800 hover:bg-rose-100"
              onClick={() => ackMutation.mutate({ date })}
            >
              {t('checklist.overdueAckDay', { date })}
            </Button>
          ))}
        </div>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {overdue.slots.map((slot) => (
          <li
            key={`${slot.serviceDate}-${slot.templateCode}-${slot.shift}`}
            className="flex min-w-0 items-center gap-3 rounded-2xl border border-rose-200 bg-white p-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-black text-foreground">
                {isArabic ? slot.templateLabelAr : slot.templateLabel}
              </span>
              <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">
                {cairoDateLabel(slot.serviceDate, i18n.language)} ·{' '}
                {t(CHECKLIST_SHIFT_LABEL_KEYS[slot.shift])} ·{' '}
                <span
                  className={
                    slot.permanentlyMissed
                      ? 'font-black text-rose-700'
                      : 'font-black text-amber-700'
                  }
                >
                  {t(
                    slot.permanentlyMissed
                      ? 'checklist.overduePermanentlyMissed'
                      : 'checklist.overdueStillSubmittable',
                  )}
                </span>
              </span>
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={ackMutation.isPending}
              className="min-h-11 shrink-0 rounded-2xl font-black"
              onClick={() =>
                ackMutation.mutate({
                  areaCode: slot.areaCode,
                  templateCode: slot.templateCode,
                  serviceDate: slot.serviceDate,
                  shift: slot.shift,
                })
              }
            >
              {t('checklist.overdueAck')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ChecklistTodayBoardPage() {
  const { t, i18n } = useTranslation();
  const [date, setDate] = useState<string>(() => cairoToday());
  const boardQuery = useQuery({
    queryKey: ['checklist', 'today', date],
    queryFn: () => checklistCheckApi.todayBoard(date),
  });
  const board = boardQuery.data;
  const PrevIcon = i18n.language === 'ar' ? ChevronRight : ChevronLeft;
  const NextIcon = i18n.language === 'ar' ? ChevronLeft : ChevronRight;
  const shifts: ChecklistShift[] = ['MORNING', 'EVENING'];

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={t('checklist.todayTitle')}
        subtitle={t('checklist.todaySubtitle')}
        icon={ClipboardCheck}
        stats={
          board
            ? [
                {
                  value: `${board.summary.done}/${board.summary.expected}`,
                  label: t('checklist.boardDoneOf', {
                    done: board.summary.done,
                    expected: board.summary.expected,
                  }),
                },
                {
                  value: String(board.summary.missed),
                  label: t('checklist.boardMissed'),
                },
                {
                  value: String(board.summary.criticalCount),
                  label: t('checklist.boardCritical'),
                },
              ]
            : undefined
        }
      />
      <ChecklistTabs active="today" />
      {board?.overdue ? <OverdueStrip overdue={board.overdue} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-foreground">
            {t('checklist.scheduleTitle')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {cairoDateLabel(date, i18n.language)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="min-h-11 min-w-11 rounded-full"
            aria-label={t('checklist.boardPrevDay')}
            onClick={() => setDate((current) => addDays(current, -1))}
          >
            <PrevIcon className="h-5 w-5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 rounded-full font-black"
            onClick={() => setDate(cairoToday())}
          >
            {t('checklist.boardToday')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="min-h-11 min-w-11 rounded-full"
            aria-label={t('checklist.boardNextDay')}
            disabled={date >= cairoToday()}
            onClick={() => setDate((current) => addDays(current, 1))}
          >
            <NextIcon className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {boardQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-44 rounded-3xl" />
          ))}
        </div>
      ) : boardQuery.isError ? (
        <ErrorState
          title={t('checklist.boardLoadError')}
          message={getErrorMessage(boardQuery.error)}
          onRetry={() => void boardQuery.refetch()}
        />
      ) : board && board.summary.notExpected === 5 ? (
        <EmptyState
          title={t('checklist.boardEmptyTitle')}
          description={t('checklist.boardEmptyDesc')}
        />
      ) : board ? (
        shifts.map((shift) => (
          <section key={shift} className="space-y-2.5">
            <h3 className="flex items-center gap-2 text-sm font-black text-foreground">
              <span className="h-2 w-2 rounded-full bg-mnu-gold" aria-hidden="true" />
              {t(CHECKLIST_SHIFT_LABEL_KEYS[shift])}
              <span dir="ltr" className="text-xs font-bold tabular-nums text-muted-foreground">
                {formatHour(CHECKLIST_SHIFT_WINDOWS[shift].startHour)} –{' '}
                {formatHour(CHECKLIST_SHIFT_WINDOWS[shift].endHour)}
              </span>
            </h3>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {board.slots
                .filter((slot) => slot.shift === shift)
                .map((slot) => (
                  <SlotCard
                    key={`${slot.templateCode}-${slot.shift}`}
                    slot={slot}
                  />
                ))}
            </ul>
          </section>
        ))
      ) : null}
    </div>
  );
}
