import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  OctagonAlert,
  Plus,
  Repeat2,
  RotateCcw,
  Siren,
  Printer,
} from 'lucide-react';
import { useMemo, useState } from 'react';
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
import {
  checklistApi,
  checklistFaultApi,
} from '@/features/checklist/checklistApi';
import { cairoTimeLabel } from '@/features/checklist/checkPresentation';
import { requestsApi } from '@/features/maintenance/requests/requestsApi';
import { ApiError, getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CHECKLIST_ACTION_KINDS,
  CHECKLIST_AREA_CODES,
  CHECKLIST_AREA_LABEL_KEYS,
  CHECKLIST_FAULT_FINAL_STATUSES,
  CHECKLIST_FAULT_STATUS_LABEL_KEYS,
  CHECKLIST_FAULT_TYPE_LABEL_KEYS,
  CHECKLIST_FAULT_TYPES,
  CHECKLIST_IMPACT_DEGREES,
  CHECKLIST_IMPACT_LABEL_KEYS,
  type ChecklistActionKind,
  type ChecklistAreaCode,
  type ChecklistFault,
  type ChecklistFaultFinalStatus,
  type ChecklistFaultType,
  type ChecklistImpactDegree,
  type CreateManualFaultInput,
} from '@/types/checklist';

const selectClass =
  'min-h-11 w-full rounded-2xl border border-border bg-card px-3 text-sm font-bold text-foreground';
const labelClass = 'text-xs font-black text-muted-foreground';

const STATUS_STYLES: Record<ChecklistFaultFinalStatus, string> = {
  IN_QUEUE: 'bg-amber-100 text-amber-900',
  IN_PROGRESS: 'bg-sky-100 text-sky-900',
  RESOLVED: 'bg-emerald-100 text-emerald-900',
  ESCALATED: 'bg-rose-600 text-white',
  CLOSED: 'bg-slate-200 text-slate-700',
  CREATED_IN_ERROR: 'bg-violet-100 text-violet-900',
};

const IMPACT_STYLES: Record<ChecklistImpactDegree, string> = {
  LOW: 'bg-emerald-100 text-emerald-900',
  MEDIUM: 'bg-amber-100 text-amber-900',
  HIGH: 'bg-orange-100 text-orange-900',
  CRITICAL: 'bg-rose-600 text-white',
};

export function FaultStatusChip({ status }: { status: ChecklistFaultFinalStatus }) {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black',
        STATUS_STYLES[status],
      )}
    >
      {status === 'ESCALATED' ? (
        <Siren className="h-3.5 w-3.5" aria-hidden="true" />
      ) : null}
      {t(CHECKLIST_FAULT_STATUS_LABEL_KEYS[status])}
    </span>
  );
}

function ImpactChip({ degree }: { degree: ChecklistImpactDegree }) {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2.5 py-1 text-[11px] font-black',
        IMPACT_STYLES[degree],
      )}
    >
      {t('checklist.faultImpact')}: {t(CHECKLIST_IMPACT_LABEL_KEYS[degree])}
    </span>
  );
}

export function FaultRow({ fault }: { fault: ChecklistFault }) {
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language === 'ar';
  const Chevron = isArabic ? ChevronLeft : ChevronRight;
  return (
    <li>
      <Link
        to={`/checklist/faults/${fault.id}`}
        className="flex min-w-0 items-center gap-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card transition hover:border-mnu-gold/70 active:scale-[0.995] sm:p-5"
      >
        <span
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
            fault.derivedStatus === 'ESCALATED'
              ? 'bg-rose-600 text-white'
              : fault.isOpen
                ? 'bg-mnu-navy text-mnu-gold'
                : 'bg-slate-200 text-slate-600',
          )}
        >
          <OctagonAlert className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black text-foreground sm:text-base">
              {isArabic ? fault.subjectLabelAr : fault.subjectLabel}
            </span>
            <FaultStatusChip status={fault.derivedStatus} />
            <ImpactChip degree={fault.impactDegree} />
            {fault.occurrenceCount > 1 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-black text-rose-800">
                <Repeat2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('checklist.faultOccurrencesCount', {
                  count: fault.occurrenceCount,
                })}
              </span>
            ) : null}
          </span>
          <span className="mt-1 block truncate text-xs font-semibold text-muted-foreground">
            {isArabic ? fault.areaLabelAr : fault.areaLabel} ·{' '}
            {t(CHECKLIST_FAULT_TYPE_LABEL_KEYS[fault.faultType])} ·{' '}
            {isArabic ? fault.reporter.nameAr : fault.reporter.name}
          </span>
          <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
            <span dir="ltr" className="font-black tabular-nums">
              {fault.number}
            </span>
            {fault.request ? (
              <span dir="ltr" className="font-bold tabular-nums">
                {fault.request.requestNumber}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 font-bold">
              <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('checklist.faultAgeHours', { count: fault.ageHours })}
            </span>
          </span>
        </span>
        <Chevron className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** Linked-fault list reused by check detail + device history (FR-026). */
export function LinkedFaultsSection({ faults }: { faults: ChecklistFault[] }) {
  const { t } = useTranslation();
  if (faults.length === 0) return null;
  return (
    <section className="space-y-3 rounded-3xl border border-rose-200/80 bg-rose-50/40 p-4 shadow-card sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-black text-foreground sm:text-lg">
        <OctagonAlert className="h-5 w-5 text-rose-600" aria-hidden="true" />
        {t('checklist.faultLinkedTitle')}
      </h2>
      <ul className="space-y-3">
        {faults.map((fault) => (
          <FaultRow key={fault.id} fault={fault} />
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Manual fault dialog (FR-024/FR-054)
// ---------------------------------------------------------------------------

interface OpenFaultWarning {
  id: string;
  number: string;
  occurrenceCount: number;
}

function ManualFaultDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isArabic = i18n.language === 'ar';
  const [areaCode, setAreaCode] = useState<ChecklistAreaCode>('DATA_CENTER');
  const [deviceId, setDeviceId] = useState('');
  const [faultType, setFaultType] = useState<ChecklistFaultType>('OTHER');
  const [description, setDescription] = useState('');
  const [occurredAt, setOccurredAt] = useState(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16),
  );
  const [impactDegree, setImpactDegree] = useState<ChecklistImpactDegree>('MEDIUM');
  const [affectedServices, setAffectedServices] = useState('');
  const [affectedUsers, setAffectedUsers] = useState('');
  const [actionKinds, setActionKinds] = useState<ChecklistActionKind[]>([]);
  const [warning, setWarning] = useState<OpenFaultWarning | null>(null);

  const devicesQuery = useQuery({
    queryKey: ['checklist', 'devices', areaCode, 'fault-form'],
    queryFn: () => checklistApi.listDevices({ areaCode, limit: 100 }),
    enabled: open,
  });

  const createMutation = useMutation({
    mutationFn: (confirmOccurrenceAppend: boolean) => {
      const input: CreateManualFaultInput = {
        areaCode,
        deviceId: deviceId || undefined,
        faultType,
        description: description.trim(),
        occurredAt: new Date(occurredAt).toISOString(),
        impactDegree,
        affectedServices: affectedServices.trim() || undefined,
        affectedUsers: affectedUsers ? Number(affectedUsers) : undefined,
        actionsTaken: actionKinds.map((kind) => ({ kind })),
        confirmOccurrenceAppend: confirmOccurrenceAppend || undefined,
      };
      return checklistFaultApi.createFault(input);
    },
    onSuccess: async (result) => {
      toast.success(
        t(
          result.appended
            ? 'checklist.faultAppendedSuccess'
            : 'checklist.faultCreatedSuccess',
          { code: result.fault.number },
        ),
      );
      await queryClient.invalidateQueries({ queryKey: ['checklist', 'faults'] });
      onOpenChange(false);
      navigate(`/checklist/faults/${result.fault.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'OPEN_FAULT_EXISTS') {
        const details = error.details as { fault?: OpenFaultWarning } | undefined;
        if (details?.fault) {
          setWarning(details.fault);
          return;
        }
      }
      toast.error(getErrorMessage(error));
    },
  });

  const canSubmit =
    description.trim().length > 0 && occurredAt && !createMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('checklist.faultManualTitle')}</DialogTitle>
          <DialogDescription>
            {t('checklist.faultManualSubtitle')}
            {user?.role === 'MAINTENANCE_MANAGER'
              ? ` ${t('checklist.faultManagerSelfFiledNote')}`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className={labelClass}>{t('checklist.deviceArea')}</span>
              <select
                className={selectClass}
                value={areaCode}
                onChange={(event) => {
                  setAreaCode(event.target.value as ChecklistAreaCode);
                  setDeviceId('');
                  setWarning(null);
                }}
              >
                {CHECKLIST_AREA_CODES.map((code) => (
                  <option key={code} value={code}>
                    {t(CHECKLIST_AREA_LABEL_KEYS[code])}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className={labelClass}>{t('checklist.faultDevice')}</span>
              <select
                className={selectClass}
                value={deviceId}
                onChange={(event) => {
                  setDeviceId(event.target.value);
                  setWarning(null);
                }}
              >
                <option value="">{t('checklist.faultNoDevice')}</option>
                {(devicesQuery.data?.data ?? []).map((device) => (
                  <option key={device.id} value={device.id}>
                    {isArabic ? device.nameAr : device.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className={labelClass}>{t('checklist.faultType')}</span>
              <select
                className={selectClass}
                value={faultType}
                onChange={(event) =>
                  setFaultType(event.target.value as ChecklistFaultType)
                }
              >
                {CHECKLIST_FAULT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(CHECKLIST_FAULT_TYPE_LABEL_KEYS[type])}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className={labelClass}>{t('checklist.formImpact')}</span>
              <select
                className={selectClass}
                value={impactDegree}
                onChange={(event) =>
                  setImpactDegree(event.target.value as ChecklistImpactDegree)
                }
              >
                {CHECKLIST_IMPACT_DEGREES.map((degree) => (
                  <option key={degree} value={degree}>
                    {t(CHECKLIST_IMPACT_LABEL_KEYS[degree])}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className={labelClass}>{t('checklist.faultDescription')}</span>
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t('checklist.faultDescriptionPlaceholder')}
              className="min-h-24 rounded-2xl"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className={labelClass}>{t('checklist.faultOccurredAt')}</span>
              <Input
                type="datetime-local"
                value={occurredAt}
                onChange={(event) => setOccurredAt(event.target.value)}
                className="min-h-11 rounded-2xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className={labelClass}>{t('checklist.faultAffectedUsers')}</span>
              <Input
                type="number"
                min={0}
                inputMode="numeric"
                value={affectedUsers}
                onChange={(event) => setAffectedUsers(event.target.value)}
                placeholder={t('checklist.faultNotAssessedPlaceholder')}
                className="min-h-11 rounded-2xl"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className={labelClass}>{t('checklist.faultAffectedServices')}</span>
            <Input
              value={affectedServices}
              onChange={(event) => setAffectedServices(event.target.value)}
              className="min-h-11 rounded-2xl"
            />
          </label>

          <fieldset className="space-y-2">
            <legend className={labelClass}>{t('checklist.faultActionsTaken')}</legend>
            <div className="flex flex-wrap gap-2">
              {CHECKLIST_ACTION_KINDS.map((kind) => {
                const active = actionKinds.includes(kind);
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setActionKinds((current) =>
                        active
                          ? current.filter((entry) => entry !== kind)
                          : [...current, kind],
                      )
                    }
                    className={cn(
                      'min-h-11 rounded-full border px-3.5 text-xs font-black transition active:scale-[0.98]',
                      active
                        ? 'border-mnu-navy bg-mnu-navy text-white'
                        : 'border-border bg-card text-foreground hover:border-mnu-gold',
                    )}
                  >
                    {t(`checklist.faultAction${kind}`)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {warning ? (
            <div
              role="alert"
              className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-900"
            >
              <p>
                {t('checklist.faultOpenExistsWarning', {
                  code: warning.number,
                  count: warning.occurrenceCount,
                })}
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 rounded-2xl font-black"
                disabled={createMutation.isPending}
                onClick={() => createMutation.mutate(true)}
              >
                {t('checklist.faultConfirmAppend')}
              </Button>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 rounded-2xl font-black"
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            className="min-h-11 rounded-2xl font-black"
            disabled={!canSubmit}
            onClick={() => createMutation.mutate(false)}
          >
            {t('checklist.faultManualSubmit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Faults list page
// ---------------------------------------------------------------------------

export function ChecklistFaultsPage() {
  const { t } = useTranslation();
  const [areaCode, setAreaCode] = useState<'ALL' | ChecklistAreaCode>('ALL');
  const [derivedStatus, setDerivedStatus] = useState<
    'ALL' | ChecklistFaultFinalStatus
  >('ALL');
  const [manualOpen, setManualOpen] = useState(false);

  const faultsQuery = useQuery({
    queryKey: ['checklist', 'faults', areaCode, derivedStatus],
    queryFn: () =>
      checklistFaultApi.listFaults({
        areaCode: areaCode === 'ALL' ? undefined : areaCode,
        derivedStatus: derivedStatus === 'ALL' ? undefined : derivedStatus,
        limit: 50,
      }),
  });
  const faults = useMemo(
    () => faultsQuery.data?.data ?? [],
    [faultsQuery.data],
  );
  const openCount = faults.filter((fault) => fault.isOpen).length;
  const escalatedCount = faults.filter(
    (fault) => fault.derivedStatus === 'ESCALATED',
  ).length;

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={t('checklist.faultsTitle')}
        subtitle={t('checklist.faultsSubtitle')}
        icon={OctagonAlert}
        stats={[
          { value: String(faults.length), label: t('checklist.faultsStatTotal') },
          { value: String(openCount), label: t('checklist.faultsStatOpen') },
          {
            value: String(escalatedCount),
            label: t('checklist.faultStatusEscalated'),
          },
        ]}
      />
      <ChecklistTabs active="faults" />

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t('checklist.deviceArea')}
          className="min-h-11 rounded-2xl border border-border bg-card px-3 text-sm font-bold"
          value={areaCode}
          onChange={(event) =>
            setAreaCode(event.target.value as 'ALL' | ChecklistAreaCode)
          }
        >
          <option value="ALL">{t('checklist.devicesAllAreas')}</option>
          {CHECKLIST_AREA_CODES.map((code) => (
            <option key={code} value={code}>
              {t(CHECKLIST_AREA_LABEL_KEYS[code])}
            </option>
          ))}
        </select>
        <select
          aria-label={t('checklist.faultStatus')}
          className="min-h-11 rounded-2xl border border-border bg-card px-3 text-sm font-bold"
          value={derivedStatus}
          onChange={(event) =>
            setDerivedStatus(
              event.target.value as 'ALL' | ChecklistFaultFinalStatus,
            )
          }
        >
          <option value="ALL">{t('checklist.historyFilterAll')}</option>
          {CHECKLIST_FAULT_FINAL_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(CHECKLIST_FAULT_STATUS_LABEL_KEYS[status])}
            </option>
          ))}
        </select>
        <Button
          type="button"
          className="ms-auto min-h-11 rounded-2xl font-black"
          onClick={() => setManualOpen(true)}
        >
          <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
          {t('checklist.faultManualTitle')}
        </Button>
      </div>

      {faultsQuery.isLoading ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-24 rounded-3xl" />
          <Skeleton className="h-24 rounded-3xl" />
          <Skeleton className="h-24 rounded-3xl" />
        </div>
      ) : faultsQuery.isError ? (
        <ErrorState
          title={t('checklist.faultsLoadError')}
          message={getErrorMessage(faultsQuery.error)}
          onRetry={() => void faultsQuery.refetch()}
        />
      ) : faults.length === 0 ? (
        <EmptyState
          title={t('checklist.faultsEmptyTitle')}
          description={t('checklist.faultsEmptyDesc')}
        />
      ) : (
        <ul className="space-y-3">
          {faults.map((fault) => (
            <FaultRow key={fault.id} fault={fault} />
          ))}
        </ul>
      )}

      <ManualFaultDialog open={manualOpen} onOpenChange={setManualOpen} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fault detail page
// ---------------------------------------------------------------------------

function DetailField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-bold text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-black text-foreground">
        {children}
      </dd>
    </div>
  );
}

export function ChecklistFaultDetailPage() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isArabic = i18n.language === 'ar';
  const [escalationNote, setEscalationNote] = useState('');
  const [reopenReason, setReopenReason] = useState('');
  const [downtime, setDowntime] = useState('');
  const [workImpact, setWorkImpact] = useState('');
  const [affectedUsers, setAffectedUsers] = useState('');
  const [assessImpact, setAssessImpact] = useState('');

  const faultQuery = useQuery({
    queryKey: ['checklist', 'fault', id],
    queryFn: () => checklistFaultApi.getFault(id ?? ''),
    enabled: Boolean(id),
  });
  const fault = faultQuery.data?.fault;

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['checklist', 'fault', id] });
    await queryClient.invalidateQueries({ queryKey: ['checklist', 'faults'] });
  };
  const assessMutation = useMutation({
    mutationFn: () =>
      checklistFaultApi.assessFault(id ?? '', {
        expectedDowntime: downtime
          ? (downtime as 'LT_1H' | 'H1_4' | 'GT_4H')
          : undefined,
        workImpact: workImpact
          ? (workImpact as 'NONE' | 'MINOR' | 'MEDIUM' | 'MAJOR')
          : undefined,
        affectedUsers: affectedUsers ? Number(affectedUsers) : undefined,
        impactDegree: assessImpact
          ? (assessImpact as ChecklistImpactDegree)
          : undefined,
      }),
    onSuccess: async () => {
      toast.success(t('checklist.faultAssessedSuccess'));
      await invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const escalateMutation = useMutation({
    mutationFn: () => checklistFaultApi.escalateFault(id ?? '', escalationNote.trim()),
    onSuccess: async () => {
      toast.success(t('checklist.faultEscalatedSuccess'));
      setEscalationNote('');
      await invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const clearMutation = useMutation({
    mutationFn: () => checklistFaultApi.clearEscalation(id ?? ''),
    onSuccess: async () => {
      toast.success(t('checklist.faultEscalationClearedSuccess'));
      await invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const confirmMutation = useMutation({
    mutationFn: () => requestsApi.confirm(fault?.maintenanceRequestId ?? ''),
    onSuccess: async () => {
      toast.success(t('requests.requestClosedSuccess'));
      await invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
  const reopenMutation = useMutation({
    mutationFn: () =>
      requestsApi.reopen(fault?.maintenanceRequestId ?? '', reopenReason.trim()),
    onSuccess: async () => {
      toast.success(t('checklist.faultReopenedSuccess'));
      setReopenReason('');
      await invalidate();
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (faultQuery.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-40 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    );
  }
  if (faultQuery.isError || !fault) {
    return (
      <ErrorState
        title={t('checklist.faultLoadError')}
        message={getErrorMessage(faultQuery.error)}
        onRetry={() => void faultQuery.refetch()}
      />
    );
  }

  const isManagerOrAdmin =
    user?.role === 'MAINTENANCE_MANAGER' || user?.role === 'SUPER_ADMIN';
  const isReporter = user?.id === fault.reporter.userId;
  const canConfirmOrReopen =
    fault.request?.status === 'COMPLETED' && (isReporter || isManagerOrAdmin);
  const notAssessed = t('checklist.faultNotAssessed');

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={isArabic ? fault.subjectLabelAr : fault.subjectLabel}
        subtitle={`${fault.documentCode} · ${fault.number} · ${isArabic ? fault.areaLabelAr : fault.areaLabel}`}
        icon={OctagonAlert}
        stats={[
          {
            value: String(fault.occurrenceCount),
            label: t('checklist.faultOccurrences'),
          },
          { value: String(fault.ageHours), label: t('checklist.faultAgeLabel') },
          {
            value: fault.request?.requestNumber ?? '—',
            label: t('checklist.faultQueueRequest'),
          },
        ]}
      />
      <ChecklistTabs active="faults" />

      <section className="space-y-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <FaultStatusChip status={fault.derivedStatus} />
          <ImpactChip degree={fault.impactDegree} />
          <span className="rounded-full bg-mnu-navy/5 px-2.5 py-1 text-[11px] font-black text-mnu-navy">
            {t(`checklist.faultSource${fault.source}`)}
          </span>
          {fault.awaitingConfirmation ? (
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-black text-emerald-900">
              {t('checklist.faultAwaitingConfirmation')}
            </span>
          ) : null}
        </div>

        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
          {fault.description}
        </p>

        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <DetailField label={t('checklist.faultReporter')}>
            {isArabic ? fault.reporter.nameAr : fault.reporter.name}
            {fault.reporter.departmentAr || fault.reporter.department
              ? ` · ${isArabic ? (fault.reporter.departmentAr ?? fault.reporter.department) : fault.reporter.department}`
              : ''}
            {fault.reporter.internalPhone
              ? ` · ${fault.reporter.internalPhone}`
              : ''}
            {fault.reporter.email ? ` · ${fault.reporter.email}` : ''}
          </DetailField>
          <DetailField label={t('checklist.faultType')}>
            {t(CHECKLIST_FAULT_TYPE_LABEL_KEYS[fault.faultType])}
          </DetailField>
          <DetailField label={t('checklist.faultOccurredAt')}>
            <span dir="ltr" className="tabular-nums">
              {cairoTimeLabel(fault.occurredAt)}
            </span>
          </DetailField>
          <DetailField label={t('checklist.faultAffectedServices')}>
            {fault.affectedServices ?? notAssessed}
          </DetailField>
          <DetailField label={t('checklist.faultAffectedUsers')}>
            {fault.impact.affectedUsers ?? notAssessed}
          </DetailField>
          <DetailField label={t('checklist.faultExpectedDowntime')}>
            {fault.impact.expectedDowntime
              ? t(`checklist.faultDowntime${fault.impact.expectedDowntime}`)
              : notAssessed}
          </DetailField>
          <DetailField label={t('checklist.faultWorkImpact')}>
            {fault.impact.workImpact
              ? t(`checklist.faultWorkImpact${fault.impact.workImpact}`)
              : notAssessed}
          </DetailField>
          <DetailField label={t('checklist.faultActionsTaken')}>
            {fault.actionsTaken.length > 0
              ? fault.actionsTaken
                  .map(
                    (action) =>
                      `${t(`checklist.faultAction${action.kind}`)}${action.note ? `: ${action.note}` : ''}`,
                  )
                  .join(' · ')
              : notAssessed}
          </DetailField>
          <DetailField label={t('checklist.faultQueueRequest')}>
            {fault.request
              ? `${fault.request.requestNumber} · ${fault.request.status}`
              : '—'}
            {fault.workOrder
              ? ` · ${fault.workOrder.workOrderNumber} (${fault.workOrder.status})`
              : ''}
          </DetailField>
        </dl>

        {fault.impact.assessedAt ? (
          <p className="text-xs font-bold text-muted-foreground">
            {t('checklist.faultAssessedBy', {
              name: fault.impact.assessedByName ?? '',
              time: cairoTimeLabel(fault.impact.assessedAt),
            })}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
            <Link to={`/checklist/print/fault/${fault.id}`}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              {t('checklist.reportPrint')}
            </Link>
          </Button>
          {fault.checklistSubmissionId ? (
            <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
              <Link to={`/checklist/history/${fault.checklistSubmissionId}`}>
                {t('checklist.faultOriginatingCheck')}
              </Link>
            </Button>
          ) : null}
          {fault.deviceId ? (
            <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
              <Link to={`/checklist/devices/${fault.deviceId}`}>
                {t('checklist.faultDeviceHistory')}
              </Link>
            </Button>
          ) : null}
          {fault.previousFaultReportId ? (
            <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
              <Link to={`/checklist/faults/${fault.previousFaultReportId}`}>
                {t('checklist.faultPrevious')}
              </Link>
            </Button>
          ) : null}
          {isManagerOrAdmin ? (
            <Button asChild variant="outline" className="min-h-11 rounded-2xl font-black">
              <Link to={`/maintenance/requests/${fault.maintenanceRequestId}`}>
                {t('checklist.faultOpenRequest')}
              </Link>
            </Button>
          ) : null}
        </div>
        <p className="text-xs font-semibold text-muted-foreground">
          {t('checklist.faultFeedbackExcludedNote')}
        </p>
      </section>

      {fault.escalation ? (
        <section
          role="alert"
          className="space-y-2 rounded-3xl border border-rose-300 bg-rose-50 p-4 shadow-card sm:p-5"
        >
          <h2 className="flex items-center gap-2 text-base font-black text-rose-900">
            <Siren className="h-5 w-5" aria-hidden="true" />
            {t('checklist.faultStatusEscalated')}
          </h2>
          <p className="text-sm font-bold text-rose-900">
            {fault.escalation.note}
          </p>
          <p className="text-xs font-bold text-rose-800/80">
            {isArabic
              ? fault.escalation.escalatedByNameAr
              : fault.escalation.escalatedByName}{' '}
            · {cairoTimeLabel(fault.escalation.escalatedAt)}
          </p>
          {isManagerOrAdmin ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-2xl font-black"
              disabled={clearMutation.isPending}
              onClick={() => clearMutation.mutate()}
            >
              {t('checklist.faultClearEscalation')}
            </Button>
          ) : null}
        </section>
      ) : null}

      <section className="space-y-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
        <h2 className="text-base font-black text-foreground sm:text-lg">
          {t('checklist.faultOccurrences')} ({fault.occurrenceCount})
        </h2>
        <ol className="space-y-3">
          {fault.occurrences.map((occurrence, index) => (
            <li
              key={index}
              className="rounded-2xl border border-border/60 p-3.5"
            >
              <p className="text-sm font-bold text-foreground">{occurrence.note}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs font-bold text-muted-foreground">
                <span>
                  {isArabic
                    ? occurrence.reportedByNameAr
                    : occurrence.reportedByName}
                </span>
                <span dir="ltr" className="tabular-nums">
                  {cairoTimeLabel(occurrence.at)}
                </span>
                {occurrence.stateSnapshot ? (
                  <span>{occurrence.stateSnapshot}</span>
                ) : null}
                {occurrence.readingSnapshot ? (
                  <span dir="ltr">{occurrence.readingSnapshot}</span>
                ) : null}
                {occurrence.checklistSubmissionId ? (
                  <Link
                    className="text-mnu-navy underline"
                    to={`/checklist/history/${occurrence.checklistSubmissionId}`}
                  >
                    {t('checklist.faultOriginatingCheck')}
                  </Link>
                ) : null}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {canConfirmOrReopen ? (
        <section className="space-y-3 rounded-3xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-card sm:p-5">
          <h2 className="text-base font-black text-foreground">
            {t('checklist.faultFollowThroughTitle')}
          </h2>
          <p className="text-sm font-semibold text-muted-foreground">
            {t('checklist.faultFollowThroughDesc')}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <Button
              type="button"
              className="min-h-11 rounded-2xl bg-emerald-600 font-black text-white hover:bg-emerald-700"
              disabled={confirmMutation.isPending}
              onClick={() => confirmMutation.mutate()}
            >
              <CheckCircle2 className="me-1.5 h-4 w-4" aria-hidden="true" />
              {t('requests.confirmResolution')}
            </Button>
            <label className="min-w-56 flex-1 space-y-1.5">
              <span className={labelClass}>{t('checklist.faultReopenReason')}</span>
              <Input
                value={reopenReason}
                onChange={(event) => setReopenReason(event.target.value)}
                className="min-h-11 rounded-2xl bg-card"
              />
            </label>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-2xl font-black"
              disabled={!reopenReason.trim() || reopenMutation.isPending}
              onClick={() => reopenMutation.mutate()}
            >
              <RotateCcw className="me-1.5 h-4 w-4" aria-hidden="true" />
              {t('requests.reopenRequest')}
            </Button>
          </div>
        </section>
      ) : null}

      {isManagerOrAdmin ? (
        <section className="space-y-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
          <h2 className="text-base font-black text-foreground">
            {t('checklist.faultAssessTitle')}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1.5">
              <span className={labelClass}>
                {t('checklist.faultExpectedDowntime')}
              </span>
              <select
                className={selectClass}
                value={downtime}
                onChange={(event) => setDowntime(event.target.value)}
              >
                <option value="">{notAssessed}</option>
                <option value="LT_1H">{t('checklist.faultDowntimeLT_1H')}</option>
                <option value="H1_4">{t('checklist.faultDowntimeH1_4')}</option>
                <option value="GT_4H">{t('checklist.faultDowntimeGT_4H')}</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className={labelClass}>{t('checklist.faultWorkImpact')}</span>
              <select
                className={selectClass}
                value={workImpact}
                onChange={(event) => setWorkImpact(event.target.value)}
              >
                <option value="">{notAssessed}</option>
                <option value="NONE">{t('checklist.faultWorkImpactNONE')}</option>
                <option value="MINOR">{t('checklist.faultWorkImpactMINOR')}</option>
                <option value="MEDIUM">{t('checklist.faultWorkImpactMEDIUM')}</option>
                <option value="MAJOR">{t('checklist.faultWorkImpactMAJOR')}</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className={labelClass}>
                {t('checklist.faultAffectedUsers')}
              </span>
              <Input
                type="number"
                min={0}
                inputMode="numeric"
                value={affectedUsers}
                onChange={(event) => setAffectedUsers(event.target.value)}
                className="min-h-11 rounded-2xl"
              />
            </label>
            <label className="space-y-1.5">
              <span className={labelClass}>{t('checklist.formImpact')}</span>
              <select
                className={selectClass}
                value={assessImpact}
                onChange={(event) => setAssessImpact(event.target.value)}
              >
                <option value="">{t('checklist.faultKeepImpact')}</option>
                {CHECKLIST_IMPACT_DEGREES.map((degree) => (
                  <option key={degree} value={degree}>
                    {t(CHECKLIST_IMPACT_LABEL_KEYS[degree])}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Button
            type="button"
            className="min-h-11 rounded-2xl font-black"
            disabled={
              assessMutation.isPending ||
              (!downtime && !workImpact && !affectedUsers && !assessImpact)
            }
            onClick={() => assessMutation.mutate()}
          >
            {t('checklist.faultAssessSubmit')}
          </Button>

          {!fault.escalation && fault.isOpen && !fault.awaitingConfirmation ? (
            <div className="space-y-2 border-t border-border/60 pt-4">
              <label className="block space-y-1.5">
                <span className={labelClass}>
                  {t('checklist.faultEscalationNote')}
                </span>
                <Textarea
                  value={escalationNote}
                  onChange={(event) => setEscalationNote(event.target.value)}
                  className="min-h-20 rounded-2xl"
                />
              </label>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 rounded-2xl border-rose-300 font-black text-rose-700 hover:bg-rose-50"
                disabled={!escalationNote.trim() || escalateMutation.isPending}
                onClick={() => escalateMutation.mutate()}
              >
                <Siren className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t('checklist.faultEscalate')}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      <Button asChild variant="ghost" className="min-h-11 rounded-2xl font-black">
        <Link to="/checklist/faults">
          <ArrowLeft className="me-1.5 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t('checklist.faultBackToList')}
        </Link>
      </Button>
    </div>
  );
}
