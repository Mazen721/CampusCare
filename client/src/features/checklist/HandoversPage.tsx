import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Cctv,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  FileSignature,
  Gauge,
  Hourglass,
  OctagonAlert,
  Pencil,
  Plus,
  Printer,
  Server,
  ShieldCheck,
  Undo2,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/AuthContext';
import {
  ChecklistHero,
  ChecklistTabs,
} from '@/features/checklist/ChecklistPages';
import { parseDecimalInput } from '@/features/checklist/CheckFormPage';
import {
  ResultStateChip,
  cairoDateLabel,
  cairoTimeLabel,
} from '@/features/checklist/checkPresentation';
import {
  checklistApi,
  checklistCheckApi,
  checklistHandoverApi,
} from '@/features/checklist/checklistApi';
import { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_AREA_LABEL_KEYS,
  CHECKLIST_RESULT_STATES,
  CHECKLIST_RESULT_STATE_LABEL_KEYS,
  HANDOVER_AREA_STATES,
  HANDOVER_AREA_STATE_LABEL_KEYS,
  HANDOVER_STATUSES,
  HANDOVER_STATUS_LABEL_KEYS,
  type ChecklistAreaCode,
  type ChecklistResultState,
  type CreateHandoverInput,
  type HandoverAcceptanceMode,
  type HandoverAreaState,
  type HandoverKpiKey,
  type HandoverStatus,
  type HandoverSummary,
} from '@/types/checklist';

/**
 * Phase 6 handover minutes (spec 003 T050, FR-027–FR-030/FR-053):
 * list with pending visibly marked, the full minutes form (custody
 * conditions, 9 maintenance tasks, operational checks, self-reported
 * KPIs), and a print-ready detail carrying the acceptance stamp or
 * the external-paper marker plus the management approval stamp.
 * Every action renders only from the server-computed permissions.
 */

const selectClass =
  'min-h-11 w-full rounded-2xl border border-border bg-card px-3 text-sm font-bold text-foreground';
const labelClass = 'mb-1.5 block text-sm font-black text-foreground';
const cardClass =
  'rounded-3xl border border-border/70 bg-card p-5 shadow-card sm:p-6';

function todayCairo(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function daysAgoCairo(days: number): string {
  const date = new Date(`${todayCairo()}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function HandoverStatusChip({ status }: { status: HandoverStatus }) {
  const { t } = useTranslation();
  const styles: Record<HandoverStatus, string> = {
    PENDING_APPROVAL: 'bg-amber-100 text-amber-900 ring-amber-300',
    APPROVED: 'bg-emerald-100 text-emerald-900 ring-emerald-300',
    REJECTED: 'bg-rose-100 text-rose-900 ring-rose-300',
    WITHDRAWN: 'bg-slate-200 text-slate-700 ring-slate-300',
  };
  const Icon =
    status === 'APPROVED'
      ? BadgeCheck
      : status === 'PENDING_APPROVAL'
        ? Hourglass
        : status === 'REJECTED'
          ? XCircle
          : Undo2;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black ring-1',
        styles[status],
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {t(HANDOVER_STATUS_LABEL_KEYS[status])}
    </span>
  );
}

function areaStateChipClass(state: HandoverAreaState): string {
  return state === 'OK'
    ? 'bg-emerald-100 text-emerald-900 ring-emerald-300'
    : state === 'PARTIAL'
      ? 'bg-amber-100 text-amber-900 ring-amber-300'
      : 'bg-rose-100 text-rose-900 ring-rose-300';
}

function HandoverRow({ handover }: { handover: HandoverSummary }) {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language === 'ar';
  const AreaIcon = handover.areaCode === 'DATA_CENTER' ? Server : Cctv;
  const Chevron = isArabic ? ChevronLeft : ChevronRight;
  return (
    <li>
      <Link
        to={`/checklist/handovers/${handover.id}`}
        className={cn(
          'flex min-w-0 items-center gap-3 rounded-3xl border bg-card p-4 shadow-card transition hover:border-mnu-gold/70 active:scale-[0.995] sm:p-5',
          handover.pendingApproval
            ? 'border-amber-300 ring-1 ring-amber-200'
            : 'border-border/70',
        )}
      >
        <span
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
            handover.areaCode === 'DATA_CENTER'
              ? 'bg-mnu-navy text-mnu-gold'
              : 'bg-teal-700 text-white',
          )}
        >
          <AreaIcon className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black text-foreground sm:text-base">
              {isArabic ? handover.areaLabelAr : handover.areaLabel}
            </span>
            <HandoverStatusChip status={handover.status} />
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-black ring-1',
                areaStateChipClass(handover.areaState),
              )}
            >
              {t(HANDOVER_AREA_STATE_LABEL_KEYS[handover.areaState])}
            </span>
            {handover.receiving.acceptance.mode === 'EXTERNAL_PAPER' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-black text-violet-900 ring-1 ring-violet-300">
                <FileSignature className="h-3.5 w-3.5" aria-hidden="true" />
                {t('checklist.handoverExternalPaperMarker')}
              </span>
            ) : null}
          </span>
          <span className="mt-1 block truncate text-xs font-semibold text-muted-foreground">
            {t('checklist.handoverPartiesLine', {
              from: isArabic
                ? handover.handingOver.nameAr
                : handover.handingOver.name,
              to: isArabic
                ? handover.receiving.nameAr
                : handover.receiving.name,
            })}{' '}
            · {cairoDateLabel(handover.handoverDate, i18n.language)}
          </span>
          <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            <span dir="ltr" className="font-black tabular-nums">
              {handover.number}
            </span>
            <span>
              {t('checklist.handoverCreator')}:{' '}
              {isArabic ? handover.createdByNameAr : handover.createdByName}
            </span>
            {handover.pendingApproval ? (
              <span className="font-black text-amber-800">
                {t('checklist.handoverPendingBanner')}
              </span>
            ) : null}
          </span>
        </span>
        <Chevron
          className="h-5 w-5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

export function ChecklistHandoversPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [areaCode, setAreaCode] = useState<'ALL' | ChecklistAreaCode>('ALL');
  const [status, setStatus] = useState<'ALL' | HandoverStatus>('ALL');
  const handoversQuery = useQuery({
    queryKey: ['checklist', 'handovers', areaCode, status],
    queryFn: () =>
      checklistHandoverApi.listHandovers({
        areaCode: areaCode === 'ALL' ? undefined : areaCode,
        status: status === 'ALL' ? undefined : status,
        limit: 50,
      }),
  });
  const rows = handoversQuery.data?.data ?? [];
  const pendingCount = rows.filter((row) => row.pendingApproval).length;
  const approvedCount = rows.filter((row) => row.status === 'APPROVED').length;
  const canCreate =
    user?.role === 'ENGINEER' || user?.role === 'MAINTENANCE_MANAGER';

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={t('checklist.handoversTitle')}
        subtitle={t('checklist.handoversSubtitle')}
        icon={FileSignature}
        stats={[
          { value: String(rows.length), label: t('checklist.handoversTitle') },
          {
            value: String(pendingCount),
            label: t('checklist.handoverStatusPending'),
          },
          {
            value: String(approvedCount),
            label: t('checklist.handoverStatusApproved'),
          },
        ]}
      />
      <ChecklistTabs active="handovers" />
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t('checklist.handoverArea')}
          className={cn(selectClass, 'w-auto')}
          value={areaCode}
          onChange={(event) =>
            setAreaCode(event.target.value as 'ALL' | ChecklistAreaCode)
          }
        >
          <option value="ALL">{t('checklist.handoverAllAreas')}</option>
          {CHECKLIST_AREA_CODES.map((code) => (
            <option key={code} value={code}>
              {t(CHECKLIST_AREA_LABEL_KEYS[code])}
            </option>
          ))}
        </select>
        <select
          aria-label={t('checklist.handoverAllStatuses')}
          className={cn(selectClass, 'w-auto')}
          value={status}
          onChange={(event) =>
            setStatus(event.target.value as 'ALL' | HandoverStatus)
          }
        >
          <option value="ALL">{t('checklist.handoverAllStatuses')}</option>
          {HANDOVER_STATUSES.map((value) => (
            <option key={value} value={value}>
              {t(HANDOVER_STATUS_LABEL_KEYS[value])}
            </option>
          ))}
        </select>
        {canCreate ? (
          <Button
            asChild
            className="ms-auto min-h-11 rounded-2xl bg-mnu-navy font-black text-white hover:bg-mnu-navy/90"
          >
            <Link to="/checklist/handovers/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('checklist.handoverNew')}
            </Link>
          </Button>
        ) : null}
      </div>
      {handoversQuery.isLoading ? (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-24 rounded-3xl" />
          <Skeleton className="h-24 rounded-3xl" />
          <Skeleton className="h-24 rounded-3xl" />
        </div>
      ) : handoversQuery.isError ? (
        <ErrorState
          message={getErrorMessage(handoversQuery.error)}
          onRetry={() => void handoversQuery.refetch()}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title={t('checklist.handoverEmptyTitle')}
          description={t('checklist.handoverEmptyDesc')}
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((handover) => (
            <HandoverRow key={handover.id} handover={handover} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-muted/50 px-3.5 py-3">
      <dt className="text-[11px] font-black text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-bold text-foreground">
        {value}
      </dd>
    </div>
  );
}

function SectionTitle({
  icon: Icon,
  children,
}: {
  icon: typeof Gauge;
  children: string;
}) {
  return (
    <h2 className="flex items-center gap-2 text-base font-black text-foreground sm:text-lg">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mnu-navy text-mnu-gold">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      {children}
    </h2>
  );
}


function HandoverConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  reasonLabel,
  reasonRequired,
  confirmLabel,
  destructive,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  reasonLabel?: string;
  reasonRequired?: boolean;
  confirmLabel: string;
  destructive?: boolean;
  pending: boolean;
  onConfirm: (reason: string) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setReason('');
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {reasonLabel ? (
          <label className="block">
            <span className={labelClass}>{reasonLabel}</span>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              rows={3}
              className="rounded-2xl"
            />
          </label>
        ) : null}
        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 rounded-2xl font-black"
            onClick={() => onOpenChange(false)}
          >
            {t('checklist.cancel')}
          </Button>
          <Button
            type="button"
            disabled={(reasonRequired && !reason.trim()) || pending}
            className={
              destructive
                ? 'min-h-11 rounded-2xl bg-rose-600 font-black text-white hover:bg-rose-700'
                : 'min-h-11 rounded-2xl bg-mnu-navy font-black text-white hover:bg-mnu-navy/90'
            }
            onClick={() => onConfirm(reason.trim())}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ChecklistHandoverDetailPage() {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language === 'ar';
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<
    'accept' | 'approve' | 'reject' | 'withdraw' | null
  >(null);
  const [amendmentText, setAmendmentText] = useState('');
  const detailQuery = useQuery({
    queryKey: ['checklist', 'handover', id],
    queryFn: () => checklistHandoverApi.getHandover(id),
    enabled: Boolean(id),
  });
  const handover = detailQuery.data?.handover;

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['checklist'] });
  };
  const actionMutation = useMutation({
    mutationFn: async (action: 'accept' | 'approve' | 'clone') => {
      if (action === 'accept') return checklistHandoverApi.acceptHandover(id);
      if (action === 'approve')
        return checklistHandoverApi.approveHandover(id);
      return checklistHandoverApi.cloneHandover(id);
    },
    onSuccess: async (result, action) => {
      setDialog(null);
      await refresh();
      if (action === 'clone') {
        toast.success(
          t('checklist.handoverCloneSuccess', {
            code: result.handover.number,
          }),
        );
        navigate(`/checklist/handovers/${result.handover.id}/edit`);
      } else if (action === 'accept') {
        toast.success(t('checklist.handoverAcceptedSuccess'));
      } else {
        toast.success(t('checklist.handoverApprovedSuccess'));
      }
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const reasonMutation = useMutation({
    mutationFn: async ({
      action,
      reason,
    }: {
      action: 'reject' | 'withdraw';
      reason: string;
    }) =>
      action === 'reject'
        ? checklistHandoverApi.rejectHandover(id, reason)
        : checklistHandoverApi.withdrawHandover(id, reason || undefined),
    onSuccess: async (_result, variables) => {
      setDialog(null);
      await refresh();
      toast.success(
        variables.action === 'reject'
          ? t('checklist.handoverRejectedSuccess')
          : t('checklist.handoverWithdrawnSuccess'),
      );
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const amendmentMutation = useMutation({
    mutationFn: () =>
      checklistHandoverApi.addAmendment(id, amendmentText.trim()),
    onSuccess: async () => {
      setAmendmentText('');
      await refresh();
      toast.success(t('checklist.handoverAmendmentSuccess'));
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4" aria-hidden="true">
        <Skeleton className="h-44 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    );
  }
  if (detailQuery.isError || !handover) {
    return (
      <ErrorState
        message={getErrorMessage(detailQuery.error)}
        onRetry={() => void detailQuery.refetch()}
      />
    );
  }

  const BackIcon = isArabic ? ArrowRight : ArrowLeft;
  const banner =
    handover.status === 'PENDING_APPROVAL'
      ? {
          text: t('checklist.handoverPendingBanner'),
          className: 'border-amber-300 bg-amber-50 text-amber-950',
          Icon: Hourglass,
        }
      : handover.status === 'APPROVED'
        ? {
            text: t('checklist.handoverApprovedBanner'),
            className: 'border-emerald-300 bg-emerald-50 text-emerald-950',
            Icon: BadgeCheck,
          }
        : handover.status === 'REJECTED'
          ? {
              text: t('checklist.handoverRejectedBanner'),
              className: 'border-rose-300 bg-rose-50 text-rose-950',
              Icon: XCircle,
            }
          : {
              text: t('checklist.handoverWithdrawnBanner'),
              className: 'border-slate-300 bg-slate-100 text-slate-800',
              Icon: Undo2,
            };
  const acceptance = handover.receiving.acceptance;
  const locationLabel = handover.location
    ? [
        isArabic
          ? handover.location.buildingNameAr || handover.location.buildingName
          : handover.location.buildingName,
        isArabic
          ? handover.location.floorAr || handover.location.floor
          : handover.location.floor,
        isArabic
          ? handover.location.roomAr || handover.location.room
          : handover.location.room,
      ]
        .filter(Boolean)
        .join(' · ')
    : '—';

  return (
    <div className="space-y-5">
      <ChecklistTabs active="handovers" />
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
          <Link to="/checklist/handovers">
            <BackIcon className="h-4 w-4" aria-hidden="true" />
            {t('checklist.handoverBack')}
          </Link>
        </Button>
        <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
          <Link to={`/checklist/print/handover/${handover.id}`}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            {t('checklist.handoverPrint')}
          </Link>
        </Button>
        <span className="ms-auto flex flex-wrap gap-2">
          {handover.permissions.canEdit ? (
            <Button
              asChild
              className="min-h-11 rounded-2xl bg-mnu-navy font-black text-white hover:bg-mnu-navy/90"
            >
              <Link to={`/checklist/handovers/${handover.id}/edit`}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                {t('checklist.handoverEdit')}
              </Link>
            </Button>
          ) : null}
          {handover.permissions.canAccept && !acceptance.acceptedAt ? (
            <Button
              type="button"
              className="min-h-11 rounded-2xl bg-teal-700 font-black text-white hover:bg-teal-800"
              onClick={() => setDialog('accept')}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {t('checklist.handoverAccept')}
            </Button>
          ) : null}
          {handover.permissions.canApprove ? (
            <Button
              type="button"
              className="min-h-11 rounded-2xl bg-emerald-700 font-black text-white hover:bg-emerald-800"
              onClick={() => setDialog('approve')}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {t('checklist.handoverApprove')}
            </Button>
          ) : null}
          {handover.permissions.canReject ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-2xl border-rose-300 font-black text-rose-700 hover:bg-rose-50"
              onClick={() => setDialog('reject')}
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              {t('checklist.handoverReject')}
            </Button>
          ) : null}
          {handover.permissions.canClone ? (
            <Button
              type="button"
              className="min-h-11 rounded-2xl bg-mnu-navy font-black text-white hover:bg-mnu-navy/90"
              disabled={actionMutation.isPending}
              onClick={() => actionMutation.mutate('clone')}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              {t('checklist.handoverClone')}
            </Button>
          ) : null}
          {handover.permissions.canWithdraw ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-2xl font-black"
              onClick={() => setDialog('withdraw')}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              {t('checklist.handoverWithdraw')}
            </Button>
          ) : null}
        </span>
      </div>

      <article className="space-y-5">
        <header className="bg-hero-navy relative overflow-hidden rounded-3xl p-6 text-white shadow-hero print:shadow-none sm:p-8">
          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-mnu-gold" aria-hidden="true" />
              {t('checklist.handoverInternalForm')} ·{' '}
              <span dir="ltr" className="tabular-nums">{handover.number}</span>
            </span>
            <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">
              {t('checklist.handoversTitle')} —{' '}
              {isArabic ? handover.areaLabelAr : handover.areaLabel}
            </h1>
            <p className="mt-2 text-sm text-white/75">
              {t('checklist.handoverPartiesLine', {
                from: isArabic
                  ? handover.handingOver.nameAr
                  : handover.handingOver.name,
                to: isArabic
                  ? handover.receiving.nameAr
                  : handover.receiving.name,
              })}{' '}
              · {cairoDateLabel(handover.handoverDate, i18n.language)}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <HandoverStatusChip status={handover.status} />
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-black ring-1',
                  areaStateChipClass(handover.areaState),
                )}
              >
                {t(HANDOVER_AREA_STATE_LABEL_KEYS[handover.areaState])}
              </span>
              {handover.clonedFromId ? (
                <span className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-black text-white ring-1 ring-white/25">
                  {t('checklist.handoverClonedFrom')}
                </span>
              ) : null}
            </div>
          </div>
        </header>

        <div
          className={cn(
            'flex items-start gap-3 rounded-3xl border p-4 text-sm font-bold',
            banner.className,
          )}
          role="status"
        >
          <banner.Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>
            {banner.text}
            {handover.approvalBlockers.includes('RECEIVER_ACCEPTANCE_REQUIRED') ? (
              <span className="mt-1 block">
                {t('checklist.handoverBlockerAcceptance')}
              </span>
            ) : null}
            {handover.approvalBlockers.includes('DEVICE_CONDITION_UNSET') ? (
              <span className="mt-1 block">
                {t('checklist.handoverBlockerDevices')}
              </span>
            ) : null}
          </span>
        </div>

        <section className={cardClass}>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Fact label={t('checklist.handoverIssueDate')} value={cairoDateLabel(handover.issueDate, i18n.language)} />
            <Fact label={t('checklist.handoverIssuingParty')} value={handover.issuingParty} />
            <Fact label={t('checklist.handoverAssignmentReference')} value={handover.assignmentReference || '—'} />
            <Fact label={t('checklist.handoverHandoverDate')} value={cairoDateLabel(handover.handoverDate, i18n.language)} />
            <Fact label={t('checklist.handoverReceivingDate')} value={cairoDateLabel(handover.receivingDate, i18n.language)} />
            <Fact label={t('checklist.handoverDepartment')} value={handover.department} />
            <Fact label={t('checklist.handoverLocation')} value={locationLabel} />
            <Fact label={t('checklist.handoverRecordType')} value={handover.recordType} />
            <Fact
              label={t('checklist.handoverCreator')}
              value={isArabic ? handover.createdByNameAr : handover.createdByName}
            />
          </dl>
          <div className="mt-4 space-y-3">
            <Fact label={t('checklist.handoverPurpose')} value={handover.purpose} />
            {handover.generalNotes ? (
              <Fact label={t('checklist.handoverGeneralNotes')} value={handover.generalNotes} />
            ) : null}
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            <div className="rounded-3xl border border-border/70 bg-muted/30 p-4">
              <p className="text-xs font-black text-muted-foreground">
                {t('checklist.handoverHandingOverParty')}
              </p>
              <p className="mt-1 text-lg font-black text-foreground">
                {isArabic ? handover.handingOver.nameAr : handover.handingOver.name}
              </p>
            </div>
            <div className="rounded-3xl border border-teal-200 bg-teal-50/70 p-4">
              <p className="text-xs font-black text-teal-900">
                {t('checklist.handoverReceivingParty')}
              </p>
              <p className="mt-1 text-lg font-black text-foreground">
                {isArabic ? handover.receiving.nameAr : handover.receiving.name}
              </p>
              {acceptance.mode === 'EXTERNAL_PAPER' ? (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3 py-1.5 text-xs font-black text-violet-950 ring-1 ring-violet-300">
                  <FileSignature className="h-4 w-4" aria-hidden="true" />
                  {isArabic
                    ? acceptance.externalPaperMarker
                    : t('checklist.handoverExternalPaperMarker')}
                </p>
              ) : acceptance.acceptedAt ? (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-black text-emerald-950 ring-1 ring-emerald-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {t('checklist.handoverAcceptanceByAt', {
                    name: isArabic
                      ? acceptance.acceptedByNameAr
                      : acceptance.acceptedByName,
                    time: cairoTimeLabel(acceptance.acceptedAt),
                  })}
                </p>
              ) : (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-black text-amber-950 ring-1 ring-amber-300">
                  <Hourglass className="h-4 w-4" aria-hidden="true" />
                  {t('checklist.handoverAcceptancePending')}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className={cardClass}>
          <SectionTitle icon={Server}>
            {t('checklist.handoverDeviceConditions')}
          </SectionTitle>
          <ul className="mt-4 space-y-2.5">
            {handover.deviceConditions.map((device) => (
              <li
                key={device.deviceId}
                className={cn(
                  'flex flex-wrap items-center gap-3 rounded-2xl border p-3.5',
                  device.condition === null
                    ? 'border-amber-300 bg-amber-50'
                    : 'border-border/70 bg-muted/30',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-foreground">
                    {isArabic ? device.nameAr : device.name}
                  </span>
                  <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">
                    {isArabic ? device.categoryAr : device.category}
                    {device.quantity !== null
                      ? ` · ${t('checklist.handoverDeviceQuantity')} ${device.quantity}`
                      : ''}
                    {device.model
                      ? ` · ${t('checklist.handoverDeviceModel')} ${device.model}`
                      : ''}
                    {device.serialNumber
                      ? ` · ${t('checklist.handoverDeviceSerial')} ${device.serialNumber}`
                      : ''}
                    {device.notes ? ` · ${device.notes}` : ''}
                  </span>
                </span>
                {device.deactivated ? (
                  <span className="rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-black text-slate-700">
                    {t('checklist.handoverDeviceDeactivated')}
                  </span>
                ) : null}
                {device.condition ? (
                  <ResultStateChip state={device.condition} />
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2.5 py-1 text-[11px] font-black text-amber-950">
                    <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('checklist.handoverDeviceConditionUnset')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          <section className={cardClass}>
            <SectionTitle icon={ClipboardCheck}>
              {t('checklist.handoverMaintenanceTasks')}
            </SectionTitle>
            <ul className="mt-4 space-y-2">
              {handover.maintenanceTasks.map((task) => (
                <li
                  key={task.taskKey}
                  className="flex items-center gap-3 rounded-2xl bg-muted/40 px-3.5 py-3"
                >
                  {task.done ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1 text-sm font-bold text-foreground">
                    {isArabic ? task.labelAr : task.label}
                    {task.notes ? (
                      <span className="block text-xs font-semibold text-muted-foreground">
                        {task.notes}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2.5 py-1 text-[11px] font-black',
                      task.done
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-rose-100 text-rose-900',
                    )}
                  >
                    {task.done
                      ? t('checklist.handoverTaskDone')
                      : t('checklist.handoverTaskNotDone')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className={cardClass}>
            <SectionTitle icon={Gauge}>
              {t('checklist.handoverOperationalChecks')}
            </SectionTitle>
            <ul className="mt-4 space-y-2">
              {handover.operationalChecks.map((check) => (
                <li
                  key={check.checkKey}
                  className="flex items-center gap-3 rounded-2xl bg-muted/40 px-3.5 py-3"
                >
                  <span className="min-w-0 flex-1 text-sm font-bold text-foreground">
                    {isArabic ? check.labelAr : check.label}
                    {check.notes ? (
                      <span className="block text-xs font-semibold text-muted-foreground">
                        {check.notes}
                      </span>
                    ) : null}
                  </span>
                  <ResultStateChip state={check.state} />
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className={cardClass}>
          <div className="flex flex-wrap items-center gap-2">
            <SectionTitle icon={Gauge}>{t('checklist.handoverKpis')}</SectionTitle>
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-950 ring-1 ring-amber-300">
              {t('checklist.handoverKpiSelfReported')}
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {handover.kpis.map((kpi) => (
              <div
                key={kpi.kpiKey}
                className={cn(
                  'rounded-3xl border p-4',
                  kpi.attained
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-rose-200 bg-rose-50/70',
                )}
              >
                <p className="text-xs font-black text-muted-foreground">
                  {isArabic ? kpi.labelAr : kpi.label}
                </p>
                <p className="mt-1 text-3xl font-black tabular-nums text-foreground">
                  <span dir="ltr">
                    {kpi.value}
                    {kpi.unit === '%' ? '%' : ` ${kpi.unit}`}
                  </span>
                </p>
                <p className="mt-1 text-xs font-bold text-muted-foreground">
                  {t('checklist.handoverKpiTarget', {
                    target: isArabic ? kpi.targetAr : kpi.target,
                  })}
                </p>
                <span
                  className={cn(
                    'mt-2 inline-flex rounded-full px-2.5 py-1 text-[11px] font-black',
                    kpi.attained
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-600 text-white',
                  )}
                >
                  {kpi.attained
                    ? t('checklist.handoverKpiAttained')
                    : t('checklist.handoverKpiNotAttained')}
                </span>
              </div>
            ))}
          </div>
          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            <Fact label={t('checklist.handoverKpiSource')} value={handover.kpiSourceNote} />
            <Fact
              label={t('checklist.handoverKpiPeriodStart')}
              value={cairoDateLabel(handover.kpiPeriodStart, i18n.language)}
            />
            <Fact
              label={t('checklist.handoverKpiPeriodEnd')}
              value={cairoDateLabel(handover.kpiPeriodEnd, i18n.language)}
            />
          </dl>
        </section>

        {handover.undertakings || handover.notesRecommendations ? (
          <section className={cardClass}>
            <div className="grid gap-3 md:grid-cols-2">
              {handover.undertakings ? (
                <Fact label={t('checklist.handoverUndertakings')} value={handover.undertakings} />
              ) : null}
              {handover.notesRecommendations ? (
                <Fact
                  label={t('checklist.handoverNotesRecommendations')}
                  value={handover.notesRecommendations}
                />
              ) : null}
            </div>
          </section>
        ) : null}

        {handover.approval ? (
          <section
            className={cn(
              'rounded-3xl border p-5 sm:p-6',
              handover.approval.decision === 'APPROVED'
                ? 'border-emerald-300 bg-emerald-50'
                : 'border-rose-300 bg-rose-50',
            )}
          >
            <SectionTitle icon={ShieldCheck}>
              {t('checklist.handoverApprovalStamp')}
            </SectionTitle>
            <p className="mt-3 text-sm font-bold text-foreground">
              {isArabic
                ? handover.approval.approverNameAr
                : handover.approval.approverName}
              {handover.approval.at
                ? ` · ${cairoTimeLabel(handover.approval.at)}`
                : ''}
            </p>
            {handover.approval.rejectionReason ? (
              <p className="mt-2 text-sm font-semibold text-rose-950">
                {t('checklist.handoverRejectionReason')}:{' '}
                {handover.approval.rejectionReason}
              </p>
            ) : null}
          </section>
        ) : null}
        {handover.withdrawn ? (
          <section className="rounded-3xl border border-slate-300 bg-slate-100 p-5 sm:p-6">
            <SectionTitle icon={Undo2}>
              {t('checklist.handoverWithdrawnStamp')}
            </SectionTitle>
            <p className="mt-3 text-sm font-bold text-foreground">
              {isArabic
                ? handover.withdrawn.byNameAr
                : handover.withdrawn.byName}{' '}
              · {cairoTimeLabel(handover.withdrawn.at)}
              {handover.withdrawn.reason
                ? ` · ${handover.withdrawn.reason}`
                : ''}
            </p>
          </section>
        ) : null}

        {handover.amendments ? (
          <section className={cn(cardClass, 'print:hidden')}>
            <SectionTitle icon={Pencil}>
              {t('checklist.handoverAmendments')}
            </SectionTitle>
            {handover.amendments.length > 0 ? (
              <ul className="mt-4 space-y-2.5">
                {handover.amendments.map((amendment, index) => (
                  <li
                    key={`${amendment.at}-${index}`}
                    className="rounded-2xl bg-muted/40 px-3.5 py-3"
                  >
                    <p className="text-sm font-bold text-foreground">
                      {amendment.text}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-muted-foreground">
                      {isArabic
                        ? amendment.authorNameAr
                        : amendment.authorName}{' '}
                      · {cairoTimeLabel(amendment.at)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            {handover.permissions.canAmend ? (
              <div className="mt-4 space-y-2">
                <label className="block">
                  <span className={labelClass}>
                    {t('checklist.handoverAmendmentText')}
                  </span>
                  <Textarea
                    value={amendmentText}
                    onChange={(event) => setAmendmentText(event.target.value)}
                    rows={3}
                    className="rounded-2xl"
                  />
                </label>
                <Button
                  type="button"
                  disabled={!amendmentText.trim() || amendmentMutation.isPending}
                  className="min-h-11 rounded-2xl bg-mnu-navy font-black text-white hover:bg-mnu-navy/90"
                  onClick={() => amendmentMutation.mutate()}
                >
                  {t('checklist.handoverAmendmentAdd')}
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}
      </article>

      <HandoverConfirmDialog
        open={dialog === 'accept' || dialog === 'approve'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title={
          dialog === 'accept'
            ? t('checklist.handoverAccept')
            : t('checklist.handoverApprove')
        }
        description={
          dialog === 'accept'
            ? t('checklist.handoverAcceptConfirmDesc')
            : t('checklist.handoverApproveConfirmDesc')
        }
        confirmLabel={
          dialog === 'accept'
            ? t('checklist.handoverAccept')
            : t('checklist.handoverApprove')
        }
        pending={actionMutation.isPending}
        onConfirm={() => {
          if (dialog === 'accept' || dialog === 'approve') {
            actionMutation.mutate(dialog);
          }
        }}
      />
      <HandoverConfirmDialog
        open={dialog === 'reject' || dialog === 'withdraw'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title={
          dialog === 'reject'
            ? t('checklist.handoverReject')
            : t('checklist.handoverWithdraw')
        }
        description={
          dialog === 'reject'
            ? t('checklist.handoverRejectedBanner')
            : t('checklist.handoverWithdrawnBanner')
        }
        reasonLabel={
          dialog === 'reject'
            ? t('checklist.handoverRejectReason')
            : t('checklist.handoverWithdrawReason')
        }
        confirmLabel={
          dialog === 'reject'
            ? t('checklist.handoverReject')
            : t('checklist.handoverWithdrawConfirm')
        }
        reasonRequired={dialog === 'reject'}
        destructive={dialog === 'reject'}
        pending={reasonMutation.isPending}
        onConfirm={(reason) => {
          if (dialog === 'reject' || dialog === 'withdraw') {
            reasonMutation.mutate({ action: dialog, reason });
          }
        }}
      />
    </div>
  );
}

interface DeviceConditionDraft {
  deviceId: string;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  condition: ChecklistResultState | null;
  notes: string;
  deactivated: boolean;
}

function StatePicker({
  value,
  onChange,
  ariaLabel,
}: {
  value: ChecklistResultState | null;
  onChange: (value: ChecklistResultState) => void;
  ariaLabel: string;
}) {
  const { t } = useTranslation();
  const styles: Record<ChecklistResultState, string> = {
    OK: 'border-emerald-600 bg-emerald-600 text-white',
    PARTIAL: 'border-amber-500 bg-amber-500 text-white',
    DOWN: 'border-rose-600 bg-rose-600 text-white',
  };
  return (
    <div
      className="grid grid-cols-3 gap-1.5"
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {CHECKLIST_RESULT_STATES.map((state) => (
        <button
          key={state}
          type="button"
          role="radio"
          aria-checked={value === state}
          onClick={() => onChange(state)}
          className={cn(
            'min-h-11 rounded-xl border px-1 text-[11px] font-black leading-tight transition active:scale-[0.98] sm:text-xs',
            value === state
              ? styles[state]
              : 'border-border bg-card text-muted-foreground hover:border-mnu-gold',
          )}
        >
          {t(CHECKLIST_RESULT_STATE_LABEL_KEYS[state])}
        </button>
      ))}
    </div>
  );
}

export function ChecklistHandoverFormPage() {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language === 'ar';
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const areasQuery = useQuery({
    queryKey: ['checklist', 'areas'],
    queryFn: () => checklistApi.listAreas(),
  });
  const referenceQuery = useQuery({
    queryKey: ['checklist', 'reference'],
    queryFn: () => checklistHandoverApi.reference(),
  });
  const engineersQuery = useQuery({
    queryKey: ['checklist', 'engineers'],
    queryFn: () => checklistCheckApi.listEngineers(),
  });
  const existingQuery = useQuery({
    queryKey: ['checklist', 'handover', id],
    queryFn: () => checklistHandoverApi.getHandover(id ?? ''),
    enabled: isEdit,
  });
  const existing = existingQuery.data?.handover;

  const [areaCode, setAreaCode] = useState<ChecklistAreaCode>('CCTV_ROOM');
  const [issueDate, setIssueDate] = useState(todayCairo());
  const [issuingParty, setIssuingParty] = useState('');
  const [assignmentReference, setAssignmentReference] = useState('');
  const [handoverDate, setHandoverDate] = useState(todayCairo());
  const [receivingDate, setReceivingDate] = useState(todayCairo());
  const [department, setDepartment] = useState('');
  const [recordType, setRecordType] = useState('');
  const [purpose, setPurpose] = useState('');
  const [areaState, setAreaState] = useState<HandoverAreaState>('OK');
  const [generalNotes, setGeneralNotes] = useState('');
  const [handingSelection, setHandingSelection] = useState('EXTERNAL');
  const [handingExternalName, setHandingExternalName] = useState('');
  const [acceptanceMode, setAcceptanceMode] =
    useState<HandoverAcceptanceMode>('ACCOUNT');
  const [receivingUserId, setReceivingUserId] = useState('');
  const [receivingExternalName, setReceivingExternalName] = useState('');
  const [deviceDrafts, setDeviceDrafts] = useState<DeviceConditionDraft[]>([]);
  const [taskDone, setTaskDone] = useState<Record<string, boolean>>({});
  const [operationalStates, setOperationalStates] = useState<
    Record<string, ChecklistResultState>
  >({});
  const [kpiValues, setKpiValues] = useState<Record<string, string>>({
    uptimePercent: '',
    roomTemperature: '',
    networkLatencyMs: '',
  });
  const [kpiSourceNote, setKpiSourceNote] = useState('');
  const [kpiPeriodStart, setKpiPeriodStart] = useState(daysAgoCairo(30));
  const [kpiPeriodEnd, setKpiPeriodEnd] = useState(todayCairo());
  const [undertakings, setUndertakings] = useState('');
  const [notesRecommendations, setNotesRecommendations] = useState('');
  const [hydrated, setHydrated] = useState(false);

  const devicesQuery = useQuery({
    queryKey: ['checklist', 'devices', areaCode, 'handover-form'],
    queryFn: () =>
      checklistApi.listDevices({ areaCode, limit: 100 }),
    enabled: !isEdit,
  });

  const partyOptions = useMemo(() => {
    const options = (engineersQuery.data?.engineers ?? []).map(
      (engineer) => ({
        id: engineer.id,
        label: isArabic ? engineer.nameAr : engineer.name,
      }),
    );
    if (
      user &&
      (user.role === 'ENGINEER' || user.role === 'MAINTENANCE_MANAGER') &&
      !options.some((option) => option.id === user.id)
    ) {
      options.unshift({
        id: user.id,
        label: isArabic ? user.nameAr || user.name : user.name,
      });
    }
    return options;
  }, [engineersQuery.data, isArabic, user]);

  // Localized defaults once translations are ready (create only).
  useEffect(() => {
    if (isEdit || hydrated) return;
    setIssuingParty(isArabic ? 'إدارة التحول الرقمي' : 'Digital Transformation Administration');
    setDepartment(isArabic ? 'إدارة التحول الرقمي' : 'Digital Transformation Administration');
    setRecordType(t('checklist.handoverRecordTypeCustody'));
    setPurpose(
      isArabic
        ? 'توثيق استلام وتسلم عهدة المنطقة وحالة أجهزتها'
        : 'Documenting area custody handover and device condition',
    );
    setKpiSourceNote(
      isArabic
        ? 'سجلات المراقبة وتقارير النظام خلال فترة القياس'
        : 'Monitoring records and system reports for the measurement period',
    );
    if (user) setHandingSelection(user.id);
    setHydrated(true);
  }, [hydrated, isArabic, isEdit, t, user]);

  useEffect(() => {
    if (isEdit || !devicesQuery.data) return;
    setDeviceDrafts(
      devicesQuery.data.data.map((device) => ({
        deviceId: device.id,
        name: device.name,
        nameAr: device.nameAr,
        category: device.category,
        categoryAr: device.categoryAr,
        condition: 'OK',
        notes: '',
        deactivated: false,
      })),
    );
  }, [devicesQuery.data, isEdit]);

  useEffect(() => {
    if (!existing || hydrated) return;
    setAreaCode(existing.areaCode);
    setIssueDate(existing.issueDate);
    setIssuingParty(existing.issuingParty);
    setAssignmentReference(existing.assignmentReference ?? '');
    setHandoverDate(existing.handoverDate);
    setReceivingDate(existing.receivingDate);
    setDepartment(existing.department);
    setRecordType(existing.recordType);
    setPurpose(existing.purpose);
    setAreaState(existing.areaState);
    setGeneralNotes(existing.generalNotes ?? '');
    if (existing.handingOver.userId) {
      setHandingSelection(existing.handingOver.userId);
    } else {
      setHandingSelection('EXTERNAL');
      setHandingExternalName(
        isArabic ? existing.handingOver.nameAr : existing.handingOver.name,
      );
    }
    setAcceptanceMode(existing.receiving.acceptance.mode);
    setReceivingUserId(existing.receiving.userId ?? '');
    if (existing.receiving.acceptance.mode === 'EXTERNAL_PAPER') {
      setReceivingExternalName(
        isArabic ? existing.receiving.nameAr : existing.receiving.name,
      );
    }
    setDeviceDrafts(
      existing.deviceConditions.map((device) => ({
        deviceId: device.deviceId,
        name: device.name,
        nameAr: device.nameAr,
        category: device.category,
        categoryAr: device.categoryAr,
        condition: device.condition,
        notes: device.notes ?? '',
        deactivated: device.deactivated,
      })),
    );
    setTaskDone(
      Object.fromEntries(
        existing.maintenanceTasks.map((task) => [task.taskKey, task.done]),
      ),
    );
    setOperationalStates(
      Object.fromEntries(
        existing.operationalChecks.map((check) => [check.checkKey, check.state]),
      ),
    );
    setKpiValues(
      Object.fromEntries(
        existing.kpis.map((kpi) => [kpi.kpiKey, String(kpi.value)]),
      ),
    );
    setKpiSourceNote(existing.kpiSourceNote);
    setKpiPeriodStart(existing.kpiPeriodStart);
    setKpiPeriodEnd(existing.kpiPeriodEnd);
    setUndertakings(existing.undertakings ?? '');
    setNotesRecommendations(existing.notesRecommendations ?? '');
    setHydrated(true);
  }, [existing, hydrated, isArabic]);

  const reference = referenceQuery.data?.handover;
  const maintenanceTasks = reference?.maintenanceTasks[areaCode] ?? [];
  const operationalChecks = reference?.operationalChecks[areaCode] ?? [];
  const kpiDefinitions = reference?.kpis ?? [];
  const selectedArea = areasQuery.data?.areas.find(
    (area) => area.code === areaCode,
  );

  const submitMutation = useMutation({
    mutationFn: (input: CreateHandoverInput) => {
      if (isEdit && id) {
        const { areaCode: _areaCode, ...update } = input;
        return checklistHandoverApi.updateHandover(id, update);
      }
      return checklistHandoverApi.createHandover(input);
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['checklist'] });
      toast.success(
        isEdit
          ? t('checklist.handoverSaved')
          : t('checklist.handoverCreated', { code: result.handover.number }),
      );
      navigate(`/checklist/handovers/${result.handover.id}`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const handleSubmit = () => {
    const handingOver =
      handingSelection === 'EXTERNAL'
        ? { name: handingExternalName.trim(), nameAr: handingExternalName.trim() }
        : { userId: handingSelection };
    const receiving =
      acceptanceMode === 'ACCOUNT'
        ? { userId: receivingUserId, acceptanceMode }
        : {
            name: receivingExternalName.trim(),
            nameAr: receivingExternalName.trim(),
            acceptanceMode,
          };
    if (
      !issuingParty.trim() ||
      !department.trim() ||
      !recordType.trim() ||
      !purpose.trim() ||
      !kpiSourceNote.trim() ||
      (handingSelection === 'EXTERNAL' && !handingExternalName.trim()) ||
      (acceptanceMode === 'ACCOUNT' && !receivingUserId) ||
      (acceptanceMode === 'EXTERNAL_PAPER' && !receivingExternalName.trim())
    ) {
      toast.error(t('checklist.handoverRequiredFields'));
      return;
    }
    if (deviceDrafts.some((device) => device.condition === null)) {
      toast.error(t('checklist.handoverBlockerDevices'));
      return;
    }
    const kpis: Array<{ kpiKey: HandoverKpiKey; value: number }> = [];
    for (const definition of kpiDefinitions) {
      const value = parseDecimalInput(kpiValues[definition.kpiKey] ?? '');
      if (value === null) {
        toast.error(t('checklist.handoverKpiInvalid'));
        return;
      }
      kpis.push({ kpiKey: definition.kpiKey, value });
    }
    submitMutation.mutate({
      areaCode,
      issueDate,
      issuingParty: issuingParty.trim(),
      assignmentReference: assignmentReference.trim() || undefined,
      handoverDate,
      receivingDate,
      department: department.trim(),
      locationId: selectedArea?.location?.id ?? undefined,
      handingOver,
      receiving,
      recordType: recordType.trim(),
      purpose: purpose.trim(),
      areaState,
      generalNotes: generalNotes.trim() || undefined,
      deviceConditions: deviceDrafts.map((device) => ({
        deviceId: device.deviceId,
        condition: device.condition as ChecklistResultState,
        notes: device.notes.trim() || undefined,
      })),
      maintenanceTasks: maintenanceTasks.map((task) => ({
        taskKey: task.key,
        done: taskDone[task.key] ?? false,
      })),
      operationalChecks: operationalChecks.map((check) => ({
        checkKey: check.key,
        state: operationalStates[check.key] ?? 'OK',
      })),
      kpis,
      kpiSourceNote: kpiSourceNote.trim(),
      kpiPeriodStart,
      kpiPeriodEnd,
      undertakings: undertakings.trim() || undefined,
      notesRecommendations: notesRecommendations.trim() || undefined,
    });
  };

  if (
    areasQuery.isLoading ||
    referenceQuery.isLoading ||
    engineersQuery.isLoading ||
    (isEdit && existingQuery.isLoading) ||
    (!isEdit && devicesQuery.isLoading)
  ) {
    return (
      <div className="space-y-4" aria-hidden="true">
        <Skeleton className="h-44 rounded-3xl" />
        <Skeleton className="h-96 rounded-3xl" />
      </div>
    );
  }
  if (areasQuery.isError || referenceQuery.isError || engineersQuery.isError) {
    return (
      <ErrorState
        message={getErrorMessage(
          areasQuery.error ?? referenceQuery.error ?? engineersQuery.error,
        )}
        onRetry={() => {
          void areasQuery.refetch();
          void referenceQuery.refetch();
          void engineersQuery.refetch();
        }}
      />
    );
  }
  if (isEdit && (existingQuery.isError || !existing)) {
    return (
      <ErrorState
        message={getErrorMessage(existingQuery.error)}
        onRetry={() => void existingQuery.refetch()}
      />
    );
  }
  const formForbidden =
    (!isEdit &&
      user?.role !== 'ENGINEER' &&
      user?.role !== 'MAINTENANCE_MANAGER') ||
    (isEdit && existing && !existing.permissions.canEdit);
  if (formForbidden) {
    return (
      <div className="space-y-5">
        <ChecklistTabs active="handovers" />
        <EmptyState
          title={t('checklist.handoverEmptyTitle')}
          description={t('serverErrors.checklistHandoverCreatorOnly')}
        />
        <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
          <Link to="/checklist/handovers">{t('checklist.handoverBack')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={
          isEdit
            ? t('checklist.handoverEditTitle')
            : t('checklist.handoverCreateTitle')
        }
        subtitle={t('checklist.handoverFormSubtitle')}
        icon={FileSignature}
      />
      <ChecklistTabs active="handovers" />

      <section className={cardClass}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverArea')} *</span>
            <select
              className={selectClass}
              value={areaCode}
              disabled={isEdit}
              onChange={(event) =>
                setAreaCode(event.target.value as ChecklistAreaCode)
              }
            >
              {CHECKLIST_AREA_CODES.map((code) => (
                <option key={code} value={code}>
                  {t(CHECKLIST_AREA_LABEL_KEYS[code])}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverIssueDate')} *</span>
            <Input type="date" className="min-h-11 rounded-2xl" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverIssuingParty')} *</span>
            <Input className="min-h-11 rounded-2xl" value={issuingParty} onChange={(e) => setIssuingParty(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverAssignmentReference')}</span>
            <Input className="min-h-11 rounded-2xl" value={assignmentReference} onChange={(e) => setAssignmentReference(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverHandoverDate')} *</span>
            <Input type="date" className="min-h-11 rounded-2xl" value={handoverDate} onChange={(e) => setHandoverDate(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverReceivingDate')} *</span>
            <Input type="date" className="min-h-11 rounded-2xl" value={receivingDate} onChange={(e) => setReceivingDate(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverDepartment')} *</span>
            <Input className="min-h-11 rounded-2xl" value={department} onChange={(e) => setDepartment(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverLocation')}</span>
            <Input
              className="min-h-11 rounded-2xl"
              value={
                selectedArea?.location
                  ? [
                      isArabic
                        ? selectedArea.location.buildingNameAr ||
                          selectedArea.location.buildingName
                        : selectedArea.location.buildingName,
                      isArabic
                        ? selectedArea.location.floorAr ||
                          selectedArea.location.floor
                        : selectedArea.location.floor,
                      isArabic
                        ? selectedArea.location.roomAr ||
                          selectedArea.location.room
                        : selectedArea.location.room,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : ''
              }
              readOnly
            />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverRecordType')} *</span>
            <select className={selectClass} value={recordType} onChange={(e) => setRecordType(e.target.value)}>
              <option value={t('checklist.handoverRecordTypeCustody')}>{t('checklist.handoverRecordTypeCustody')}</option>
              <option value={t('checklist.handoverRecordTypePeriodic')}>{t('checklist.handoverRecordTypePeriodic')}</option>
              <option value={t('checklist.handoverRecordTypeResponsibility')}>{t('checklist.handoverRecordTypeResponsibility')}</option>
              <option value={t('checklist.handoverRecordTypeOther')}>{t('checklist.handoverRecordTypeOther')}</option>
              {recordType &&
              ![
                t('checklist.handoverRecordTypeCustody'),
                t('checklist.handoverRecordTypePeriodic'),
                t('checklist.handoverRecordTypeResponsibility'),
                t('checklist.handoverRecordTypeOther'),
              ].includes(recordType) ? (
                <option value={recordType}>{recordType}</option>
              ) : null}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className={labelClass}>{t('checklist.handoverPurpose')} *</span>
            <Input className="min-h-11 rounded-2xl" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          </label>
          <div>
            <span className={labelClass}>{t('checklist.handoverAreaState')} *</span>
            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={t('checklist.handoverAreaState')}>
              {HANDOVER_AREA_STATES.map((state) => (
                <button
                  key={state}
                  type="button"
                  role="radio"
                  aria-checked={areaState === state}
                  onClick={() => setAreaState(state)}
                  className={cn(
                    'min-h-11 rounded-xl border px-1 text-[11px] font-black leading-tight transition active:scale-[0.98] sm:text-xs',
                    areaState === state
                      ? state === 'OK'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : state === 'PARTIAL'
                          ? 'border-amber-500 bg-amber-500 text-white'
                          : 'border-rose-600 bg-rose-600 text-white'
                      : 'border-border bg-card text-muted-foreground hover:border-mnu-gold',
                  )}
                >
                  {t(HANDOVER_AREA_STATE_LABEL_KEYS[state])}
                </button>
              ))}
            </div>
          </div>
        </div>
        <label className="mt-4 block">
          <span className={labelClass}>{t('checklist.handoverGeneralNotes')}</span>
          <Textarea className="rounded-2xl" rows={2} value={generalNotes} onChange={(e) => setGeneralNotes(e.target.value)} />
        </label>
      </section>

      <section className={cardClass}>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className="block">
              <span className={labelClass}>{t('checklist.handoverHandingOverParty')} *</span>
              <select className={selectClass} value={handingSelection} onChange={(e) => setHandingSelection(e.target.value)}>
                {partyOptions.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
                <option value="EXTERNAL">{t('checklist.handoverPartyExternal')}</option>
              </select>
            </label>
            {handingSelection === 'EXTERNAL' ? (
              <label className="mt-3 block">
                <span className={labelClass}>{t('checklist.handoverExternalPartyName')} *</span>
                <Input className="min-h-11 rounded-2xl" value={handingExternalName} onChange={(e) => setHandingExternalName(e.target.value)} />
              </label>
            ) : null}
          </div>
          <div>
            <span className={labelClass}>{t('checklist.handoverAcceptanceMode')} *</span>
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={t('checklist.handoverAcceptanceMode')}>
              {(
                [
                  ['ACCOUNT', t('checklist.handoverAcceptanceAccount')],
                  ['EXTERNAL_PAPER', t('checklist.handoverAcceptanceExternal')],
                ] as Array<[HandoverAcceptanceMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={acceptanceMode === mode}
                  onClick={() => setAcceptanceMode(mode)}
                  className={cn(
                    'min-h-11 rounded-xl border px-2 text-xs font-black leading-tight transition active:scale-[0.98]',
                    acceptanceMode === mode
                      ? 'border-mnu-navy bg-mnu-navy text-white'
                      : 'border-border bg-card text-muted-foreground hover:border-mnu-gold',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {acceptanceMode === 'ACCOUNT' ? (
              <label className="mt-3 block">
                <span className={labelClass}>{t('checklist.handoverReceivingParty')} *</span>
                <select className={selectClass} value={receivingUserId} onChange={(e) => setReceivingUserId(e.target.value)}>
                  <option value="">—</option>
                  {partyOptions.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="mt-3 block">
                <span className={labelClass}>{t('checklist.handoverExternalPartyName')} *</span>
                <Input className="min-h-11 rounded-2xl" value={receivingExternalName} onChange={(e) => setReceivingExternalName(e.target.value)} />
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3 py-1.5 text-xs font-black text-violet-950 ring-1 ring-violet-300">
                  <FileSignature className="h-4 w-4" aria-hidden="true" />
                  {t('checklist.handoverExternalPaperMarker')}
                </span>
              </label>
            )}
          </div>
        </div>
      </section>

      <section className={cardClass}>
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle icon={Server}>{t('checklist.handoverDeviceConditions')}</SectionTitle>
          <Button
            type="button"
            variant="outline"
            className="ms-auto min-h-11 rounded-2xl font-black"
            onClick={() =>
              setDeviceDrafts((drafts) =>
                drafts.map((draft) => ({ ...draft, condition: 'OK' })),
              )
            }
          >
            {t('checklist.formMarkAllOk')}
          </Button>
        </div>
        <ul className="mt-4 space-y-3">
          {deviceDrafts.map((device, index) => (
            <li
              key={device.deviceId}
              className={cn(
                'rounded-3xl border p-4',
                device.condition === null
                  ? 'border-amber-300 bg-amber-50'
                  : 'border-border/70 bg-muted/30',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-sm font-black text-foreground">
                  {isArabic ? device.nameAr : device.name}
                  <span className="block text-xs font-semibold text-muted-foreground">
                    {isArabic ? device.categoryAr : device.category}
                  </span>
                </p>
                {device.deactivated ? (
                  <span className="rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-black text-slate-700">
                    {t('checklist.handoverDeviceDeactivated')}
                  </span>
                ) : null}
                {device.condition === null ? (
                  <span className="rounded-full bg-amber-200 px-2.5 py-1 text-[11px] font-black text-amber-950">
                    {t('checklist.handoverDeviceConditionUnset')}
                  </span>
                ) : null}
              </div>
              <div className="mt-3 grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <StatePicker
                  value={device.condition}
                  ariaLabel={isArabic ? device.nameAr : device.name}
                  onChange={(condition) =>
                    setDeviceDrafts((drafts) =>
                      drafts.map((draft, draftIndex) =>
                        draftIndex === index ? { ...draft, condition } : draft,
                      ),
                    )
                  }
                />
                <Input
                  className="min-h-11 rounded-2xl"
                  placeholder={t('checklist.handoverConditionNotes')}
                  value={device.notes}
                  onChange={(event) =>
                    setDeviceDrafts((drafts) =>
                      drafts.map((draft, draftIndex) =>
                        draftIndex === index
                          ? { ...draft, notes: event.target.value }
                          : draft,
                      ),
                    )
                  }
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={cardClass}>
          <div className="flex flex-wrap items-center gap-2">
            <SectionTitle icon={ClipboardCheck}>{t('checklist.handoverMaintenanceTasks')}</SectionTitle>
            <Button
              type="button"
              variant="outline"
              className="ms-auto min-h-11 rounded-2xl font-black"
              onClick={() =>
                setTaskDone(
                  Object.fromEntries(maintenanceTasks.map((task) => [task.key, true])),
                )
              }
            >
              {t('checklist.formMarkAllOk')}
            </Button>
          </div>
          <ul className="mt-4 space-y-2.5">
            {maintenanceTasks.map((task) => {
              const done = taskDone[task.key] ?? false;
              return (
                <li key={task.key} className="rounded-2xl bg-muted/40 p-3.5">
                  <p className="text-sm font-bold text-foreground">
                    {isArabic ? task.labelAr : task.label}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={isArabic ? task.labelAr : task.label}>
                    {([true, false] as const).map((value) => (
                      <button
                        key={String(value)}
                        type="button"
                        role="radio"
                        aria-checked={done === value}
                        onClick={() =>
                          setTaskDone((current) => ({ ...current, [task.key]: value }))
                        }
                        className={cn(
                          'min-h-11 rounded-xl border text-xs font-black transition active:scale-[0.98]',
                          done === value
                            ? value
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-rose-600 bg-rose-600 text-white'
                            : 'border-border bg-card text-muted-foreground hover:border-mnu-gold',
                        )}
                      >
                        {value ? t('checklist.handoverTaskDone') : t('checklist.handoverTaskNotDone')}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
        <section className={cardClass}>
          <SectionTitle icon={Gauge}>{t('checklist.handoverOperationalChecks')}</SectionTitle>
          <ul className="mt-4 space-y-2.5">
            {operationalChecks.map((check) => (
              <li key={check.key} className="rounded-2xl bg-muted/40 p-3.5">
                <p className="mb-2 text-sm font-bold text-foreground">
                  {isArabic ? check.labelAr : check.label}
                </p>
                <StatePicker
                  value={operationalStates[check.key] ?? 'OK'}
                  ariaLabel={isArabic ? check.labelAr : check.label}
                  onChange={(state) =>
                    setOperationalStates((current) => ({
                      ...current,
                      [check.key]: state,
                    }))
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={cardClass}>
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle icon={Gauge}>{t('checklist.handoverKpis')}</SectionTitle>
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-950 ring-1 ring-amber-300">
            {t('checklist.handoverKpiSelfReported')}
          </span>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {kpiDefinitions.map((definition) => (
            <label key={definition.kpiKey} className="block rounded-3xl border border-border/70 bg-muted/30 p-4">
              <span className={labelClass}>
                {isArabic ? definition.labelAr : definition.label} *
              </span>
              <span className="flex items-center gap-2">
                <Input
                  inputMode="decimal"
                  dir="ltr"
                  className="min-h-11 rounded-2xl text-center text-lg font-black tabular-nums"
                  value={kpiValues[definition.kpiKey] ?? ''}
                  onChange={(event) =>
                    setKpiValues((current) => ({
                      ...current,
                      [definition.kpiKey]: event.target.value,
                    }))
                  }
                />
                <span className="shrink-0 text-sm font-black text-muted-foreground">
                  {definition.unit}
                </span>
              </span>
              <span className="mt-1.5 block text-xs font-bold text-muted-foreground">
                {t('checklist.handoverKpiTarget', {
                  target: isArabic ? definition.targetAr : definition.target,
                })}
              </span>
            </label>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block sm:col-span-2 lg:col-span-1">
            <span className={labelClass}>{t('checklist.handoverKpiSource')} *</span>
            <Input className="min-h-11 rounded-2xl" value={kpiSourceNote} onChange={(e) => setKpiSourceNote(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverKpiPeriodStart')} *</span>
            <Input type="date" className="min-h-11 rounded-2xl" value={kpiPeriodStart} onChange={(e) => setKpiPeriodStart(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverKpiPeriodEnd')} *</span>
            <Input type="date" className="min-h-11 rounded-2xl" value={kpiPeriodEnd} onChange={(e) => setKpiPeriodEnd(e.target.value)} />
          </label>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverUndertakings')}</span>
            <Textarea className="rounded-2xl" rows={3} value={undertakings} onChange={(e) => setUndertakings(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>{t('checklist.handoverNotesRecommendations')}</span>
            <Textarea className="rounded-2xl" rows={3} value={notesRecommendations} onChange={(e) => setNotesRecommendations(e.target.value)} />
          </label>
        </div>
      </section>

      <div className="sticky bottom-24 z-20 flex gap-2 rounded-3xl border border-border/70 bg-card/95 p-3 shadow-float backdrop-blur sm:bottom-4">
        <Button
          type="button"
          variant="outline"
          className="min-h-12 rounded-2xl font-black"
          onClick={() =>
            navigate(isEdit && id ? `/checklist/handovers/${id}` : '/checklist/handovers')
          }
        >
          {t('checklist.cancel')}
        </Button>
        <Button
          type="button"
          disabled={submitMutation.isPending}
          className="min-h-12 flex-1 rounded-2xl bg-mnu-navy text-base font-black text-white hover:bg-mnu-navy/90"
          onClick={handleSubmit}
        >
          <FileSignature className="h-5 w-5" aria-hidden="true" />
          {isEdit ? t('checklist.handoverSave') : t('checklist.handoverCreateSubmit')}
        </Button>
      </div>
    </div>
  );
}
