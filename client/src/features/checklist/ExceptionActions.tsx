import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { OctagonAlert, PencilLine } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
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
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/AuthContext';
import { checklistExceptionApi } from '@/features/checklist/checklistApi';
import { cairoDateLabel } from '@/features/checklist/checkPresentation';
import { getErrorMessage } from '@/lib/api';
import {
  CHECKLIST_IMPACT_DEGREES,
  CHECKLIST_IMPACT_LABEL_KEYS,
  CHECKLIST_RESULT_STATES,
  CHECKLIST_RESULT_STATE_LABEL_KEYS,
  CHECKLIST_SHIFT_LABEL_KEYS,
  type ChecklistCorrection,
  type ChecklistImpactDegree,
  type ChecklistResultState,
  type ChecklistSubmissionDetail,
} from '@/types/checklist';

/**
 * Phase 5 exception UI (spec 003 T045): excuse/un-excuse, correction
 * request/decide, void, amendment dialogs + the manager correction
 * queue. All rules are enforced server-side; these surfaces only
 * collect the mandatory reasons and show the lawful paths per role.
 */

const selectClass =
  'min-h-11 w-full rounded-2xl border border-border bg-card px-3 text-sm font-bold text-foreground';

export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  reasonLabel,
  placeholder,
  confirmLabel,
  destructive,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  reasonLabel: string;
  placeholder?: string;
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
        <label className="block">
          <span className="mb-1.5 block text-sm font-black text-foreground">
            {reasonLabel}
          </span>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={placeholder}
            rows={3}
            className="rounded-2xl"
          />
        </label>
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
            disabled={!reason.trim() || pending}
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

interface CorrectableField {
  fieldPath: string;
  label: string;
  kind: 'state' | 'note' | 'critical' | 'impactDegree' | 'downCount' | 'value';
  current: unknown;
}

function correctableFields(
  submission: ChecklistSubmissionDetail,
  isArabic: boolean,
  t: (key: string) => string,
): CorrectableField[] {
  const fields: CorrectableField[] = [];
  for (const item of submission.itemResults) {
    const name = isArabic ? item.labelAr : item.label;
    fields.push({
      fieldPath: `item:${item.itemKey}.state`,
      label: `${name} — ${t('checklist.correctionState')}`,
      kind: 'state',
      current: item.state,
    });
    if (item.quantity !== null) {
      fields.push({
        fieldPath: `item:${item.itemKey}.downCount`,
        label: `${name} — ${t('checklist.correctionDownCount')}`,
        kind: 'downCount',
        current: item.downCount,
      });
    }
    fields.push({
      fieldPath: `item:${item.itemKey}.note`,
      label: `${name} — ${t('checklist.correctionNote')}`,
      kind: 'note',
      current: item.note,
    });
    fields.push({
      fieldPath: `item:${item.itemKey}.critical`,
      label: `${name} — ${t('checklist.correctionCritical')}`,
      kind: 'critical',
      current: item.critical,
    });
    fields.push({
      fieldPath: `item:${item.itemKey}.impactDegree`,
      label: `${name} — ${t('checklist.correctionImpact')}`,
      kind: 'impactDegree',
      current: item.impactDegree,
    });
  }
  for (const reading of submission.readings) {
    const name = isArabic ? reading.labelAr : reading.label;
    fields.push({
      fieldPath: `reading:${reading.readingKey}.value`,
      label: `${name} — ${t('checklist.correctionValue')} (${reading.unit})`,
      kind: 'value',
      current: reading.value,
    });
    fields.push({
      fieldPath: `reading:${reading.readingKey}.note`,
      label: `${name} — ${t('checklist.correctionNote')}`,
      kind: 'note',
      current: reading.note,
    });
    fields.push({
      fieldPath: `reading:${reading.readingKey}.critical`,
      label: `${name} — ${t('checklist.correctionCritical')}`,
      kind: 'critical',
      current: reading.critical,
    });
    fields.push({
      fieldPath: `reading:${reading.readingKey}.impactDegree`,
      label: `${name} — ${t('checklist.correctionImpact')}`,
      kind: 'impactDegree',
      current: reading.impactDegree,
    });
  }
  return fields;
}

export function CorrectionRequestDialog({
  submission,
  open,
  onOpenChange,
}: {
  submission: ChecklistSubmissionDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const isArabic = i18n.language === 'ar';
  const fields = useMemo(
    () => correctableFields(submission, isArabic, t),
    [submission, isArabic, t],
  );
  const [fieldPath, setFieldPath] = useState(fields[0]?.fieldPath ?? '');
  const [proposed, setProposed] = useState('');
  const [reason, setReason] = useState('');
  const field = fields.find((entry) => entry.fieldPath === fieldPath);

  const mutation = useMutation({
    mutationFn: () => {
      if (!field) throw new Error('field missing');
      let proposedValue: unknown = proposed;
      if (field.kind === 'critical') proposedValue = proposed === 'true';
      if (field.kind === 'downCount') proposedValue = Number(proposed);
      if (field.kind === 'value') {
        proposedValue = Number(proposed.replace('٫', '.').replace(',', '.'));
      }
      if (field.kind === 'impactDegree' && proposed === '') proposedValue = null;
      if (field.kind === 'note' && proposed.trim() === '') proposedValue = null;
      return checklistExceptionApi.requestCorrection(submission.id, {
        reason: reason.trim(),
        changes: [{ fieldPath: field.fieldPath, proposedValue }],
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['checklist'] });
      toast.success(t('checklist.correctionSuccess'));
      onOpenChange(false);
      setReason('');
      setProposed('');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const proposedValid =
    field !== undefined &&
    (field.kind === 'impactDegree' ||
      field.kind === 'note' ||
      proposed.trim() !== '');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('checklist.correctionTitle')}</DialogTitle>
          <DialogDescription>{t('checklist.correctionDesc')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-black">
              {t('checklist.correctionField')}
            </span>
            <select
              value={fieldPath}
              onChange={(event) => {
                setFieldPath(event.target.value);
                setProposed('');
              }}
              className={selectClass}
            >
              {fields.map((entry) => (
                <option key={entry.fieldPath} value={entry.fieldPath}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <p className="rounded-2xl bg-muted/50 p-3 text-sm font-bold text-muted-foreground">
            {t('checklist.correctionCurrent')}:{' '}
            <span className="text-foreground" dir="auto">
              {field?.current === null || field?.current === undefined
                ? '—'
                : String(field.current)}
            </span>
          </p>
          <label className="block">
            <span className="mb-1.5 block text-sm font-black">
              {t('checklist.correctionProposed')}
            </span>
            {field?.kind === 'state' ? (
              <select
                value={proposed}
                onChange={(event) => setProposed(event.target.value)}
                className={selectClass}
              >
                <option value="">—</option>
                {CHECKLIST_RESULT_STATES.map((state) => (
                  <option key={state} value={state}>
                    {t(CHECKLIST_RESULT_STATE_LABEL_KEYS[state as ChecklistResultState])}
                  </option>
                ))}
              </select>
            ) : field?.kind === 'critical' ? (
              <select
                value={proposed}
                onChange={(event) => setProposed(event.target.value)}
                className={selectClass}
              >
                <option value="">—</option>
                <option value="true">{t('checklist.correctionCritical')}</option>
                <option value="false">—</option>
              </select>
            ) : field?.kind === 'impactDegree' ? (
              <select
                value={proposed}
                onChange={(event) => setProposed(event.target.value)}
                className={selectClass}
              >
                <option value="">—</option>
                {CHECKLIST_IMPACT_DEGREES.map((degree) => (
                  <option key={degree} value={degree}>
                    {t(CHECKLIST_IMPACT_LABEL_KEYS[degree as ChecklistImpactDegree])}
                  </option>
                ))}
              </select>
            ) : field?.kind === 'note' ? (
              <Textarea
                value={proposed}
                onChange={(event) => setProposed(event.target.value)}
                rows={2}
                className="rounded-2xl"
              />
            ) : (
              <Input
                value={proposed}
                onChange={(event) => setProposed(event.target.value)}
                inputMode="decimal"
                dir="ltr"
                className="min-h-11 rounded-2xl"
              />
            )}
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-black">
              {t('checklist.correctionReason')}
            </span>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('checklist.correctionReasonPlaceholder')}
              rows={2}
              className="rounded-2xl"
            />
          </label>
        </div>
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
            disabled={!proposedValid || !reason.trim() || mutation.isPending}
            className="min-h-11 rounded-2xl bg-mnu-navy font-black text-white hover:bg-mnu-navy/90"
            onClick={() => mutation.mutate()}
          >
            {t('checklist.correctionSubmit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AmendmentDialog({
  submission,
  open,
  onOpenChange,
}: {
  submission: ChecklistSubmissionDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const isArabic = i18n.language === 'ar';
  const [text, setText] = useState('');
  const [raiseFault, setRaiseFault] = useState(false);
  const [faultDescription, setFaultDescription] = useState('');
  const [impactDegree, setImpactDegree] = useState<ChecklistImpactDegree>('MEDIUM');
  const [faultDeviceId, setFaultDeviceId] = useState('');
  const [annotation, setAnnotation] = useState<'' | 'DAILY' | 'WEEKLY'>('');
  const [annotationText, setAnnotationText] = useState('');

  const devices = submission.itemResults.filter((item) => item.deviceId);

  const mutation = useMutation({
    mutationFn: () =>
      checklistExceptionApi.addAmendment(submission.id, {
        text: text.trim(),
        ...(raiseFault
          ? {
              raiseFault: {
                description: faultDescription.trim(),
                impactDegree,
                ...(faultDeviceId ? { deviceId: faultDeviceId } : {}),
              },
            }
          : {}),
        ...(annotation
          ? {
              reportAnnotation: {
                text: annotationText.trim(),
                appliesTo: annotation,
              },
            }
          : {}),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['checklist'] });
      toast.success(t('checklist.amendmentSuccess'));
      onOpenChange(false);
      setText('');
      setFaultDescription('');
      setAnnotationText('');
      setRaiseFault(false);
      setAnnotation('');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const valid =
    text.trim() !== '' &&
    (!raiseFault || faultDescription.trim() !== '') &&
    (!annotation || annotationText.trim() !== '');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('checklist.amendmentTitle')}</DialogTitle>
          <DialogDescription>{t('checklist.amendmentDesc')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-sm font-black">
              {t('checklist.amendmentText')}
            </span>
            <Textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={3}
              className="rounded-2xl"
            />
          </label>
          <label className="flex min-h-11 items-center gap-2 rounded-2xl border border-border bg-card px-3 text-sm font-bold">
            <input
              type="checkbox"
              checked={raiseFault}
              onChange={(event) => setRaiseFault(event.target.checked)}
              className="h-5 w-5 accent-rose-600"
            />
            <OctagonAlert className="h-4 w-4 text-rose-600" aria-hidden="true" />
            {t('checklist.amendmentRaiseFault')}
          </label>
          {raiseFault ? (
            <div className="space-y-3 rounded-2xl bg-rose-50/60 p-3">
              <label className="block">
                <span className="mb-1.5 block text-sm font-black">
                  {t('checklist.amendmentFaultDescription')}
                </span>
                <Textarea
                  value={faultDescription}
                  onChange={(event) => setFaultDescription(event.target.value)}
                  rows={2}
                  className="rounded-2xl"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-sm font-black">
                    {t('checklist.correctionImpact')}
                  </span>
                  <select
                    value={impactDegree}
                    onChange={(event) =>
                      setImpactDegree(event.target.value as ChecklistImpactDegree)
                    }
                    className={selectClass}
                  >
                    {CHECKLIST_IMPACT_DEGREES.map((degree) => (
                      <option key={degree} value={degree}>
                        {t(CHECKLIST_IMPACT_LABEL_KEYS[degree])}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-black">
                    {t('checklist.devicesTitle')}
                  </span>
                  <select
                    value={faultDeviceId}
                    onChange={(event) => setFaultDeviceId(event.target.value)}
                    className={selectClass}
                  >
                    <option value="">—</option>
                    {devices.map((item) => (
                      <option key={item.itemKey} value={item.deviceId ?? ''}>
                        {isArabic ? item.labelAr : item.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          ) : null}
          <label className="block">
            <span className="mb-1.5 block text-sm font-black">
              {t('checklist.amendmentAnnotation')}
            </span>
            <select
              value={annotation}
              onChange={(event) =>
                setAnnotation(event.target.value as '' | 'DAILY' | 'WEEKLY')
              }
              className={selectClass}
            >
              <option value="">—</option>
              <option value="DAILY">{t('checklist.amendmentAnnotationDaily')}</option>
              <option value="WEEKLY">{t('checklist.amendmentAnnotationWeekly')}</option>
            </select>
          </label>
          {annotation ? (
            <Textarea
              value={annotationText}
              onChange={(event) => setAnnotationText(event.target.value)}
              rows={2}
              className="rounded-2xl"
              aria-label={t('checklist.amendmentAnnotation')}
            />
          ) : null}
        </div>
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
            disabled={!valid || mutation.isPending}
            className="min-h-11 rounded-2xl bg-mnu-navy font-black text-white hover:bg-mnu-navy/90"
            onClick={() => mutation.mutate()}
          >
            {t('checklist.amendmentSubmit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CorrectionQueueCard({ correction }: { correction: ChecklistCorrection }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [rejectOpen, setRejectOpen] = useState(false);
  const isArabic = i18n.language === 'ar';
  const submission = correction.submission;
  const mine = user?.id === correction.requestedById;

  const decide = useMutation({
    mutationFn: (input: { decision: 'APPROVED' | 'REJECTED'; reason?: string }) =>
      input.decision === 'APPROVED'
        ? checklistExceptionApi.approveCorrection(correction.id)
        : checklistExceptionApi.rejectCorrection(correction.id, input.reason ?? ''),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['checklist'] });
      toast.success(
        t(
          variables.decision === 'APPROVED'
            ? 'checklist.correctionApprovedSuccess'
            : 'checklist.correctionRejectedSuccess',
        ),
      );
      setRejectOpen(false);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  return (
    <li className="rounded-3xl border border-amber-200 bg-amber-50/50 p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <PencilLine className="h-5 w-5 text-amber-700" aria-hidden="true" />
        {submission ? (
          <Link
            to={`/checklist/history/${submission.id}`}
            className="text-sm font-black text-foreground underline-offset-4 hover:underline"
          >
            {isArabic ? submission.templateLabelAr : submission.templateLabel} ·{' '}
            <span dir="ltr" className="tabular-nums">{submission.number}</span>
          </Link>
        ) : null}
        <span className="text-xs font-bold text-muted-foreground">
          {t('checklist.correctionRequestedBy', {
            name: isArabic
              ? correction.requestedByNameAr
              : correction.requestedByName,
          })}
        </span>
      </div>
      {submission ? (
        <p className="mt-1 text-xs font-semibold text-muted-foreground">
          {cairoDateLabel(submission.serviceDate, i18n.language)} ·{' '}
          {t(CHECKLIST_SHIFT_LABEL_KEYS[submission.shift])}
        </p>
      ) : null}
      <p className="mt-2 text-sm text-foreground">{correction.reason}</p>
      <ul className="mt-2 space-y-1 text-xs font-bold text-muted-foreground">
        {correction.changes.map((change) => (
          <li key={change.fieldPath} dir="auto">
            <span dir="ltr" className="font-black">{change.fieldPath}</span>{' '}
            {t('checklist.correctionFromTo', {
              from:
                change.currentValue === null || change.currentValue === undefined
                  ? '—'
                  : String(change.currentValue),
              to:
                change.proposedValue === null ||
                change.proposedValue === undefined
                  ? '—'
                  : String(change.proposedValue),
            })}
          </li>
        ))}
      </ul>
      {!mine ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={decide.isPending}
            className="min-h-11 flex-1 rounded-2xl bg-emerald-700 font-black text-white hover:bg-emerald-800 sm:flex-none sm:px-6"
            onClick={() => decide.mutate({ decision: 'APPROVED' })}
          >
            {t('checklist.correctionApprove')}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={decide.isPending}
            className="min-h-11 flex-1 rounded-2xl border-rose-300 font-black text-rose-700 hover:bg-rose-50 sm:flex-none sm:px-6"
            onClick={() => setRejectOpen(true)}
          >
            {t('checklist.correctionReject')}
          </Button>
        </div>
      ) : null}
      <ReasonDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title={t('checklist.correctionRejectTitle')}
        description={correction.reason}
        reasonLabel={t('checklist.correctionRejectReason')}
        confirmLabel={t('checklist.correctionReject')}
        destructive
        pending={decide.isPending}
        onConfirm={(reason) => decide.mutate({ decision: 'REJECTED', reason })}
      />
    </li>
  );
}

/** Manager/admin pending-correction queue (FR-046). */
export function CorrectionQueueSection() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const enabled =
    user?.role === 'MAINTENANCE_MANAGER' || user?.role === 'SUPER_ADMIN';
  const queueQuery = useQuery({
    queryKey: ['checklist', 'corrections', 'PENDING'],
    queryFn: () => checklistExceptionApi.listCorrections('PENDING'),
    enabled,
  });
  if (!enabled) return null;
  const corrections = queueQuery.data?.data ?? [];
  if (corrections.length === 0) return null;
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-xl font-black text-foreground">
          {t('checklist.correctionQueueTitle')}{' '}
          <span className="rounded-full bg-amber-600 px-2.5 py-0.5 text-xs font-black text-white">
            {corrections.length}
          </span>
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('checklist.correctionQueueDesc')}
        </p>
      </div>
      <ul className="space-y-3">
        {corrections.map((correction) => (
          <CorrectionQueueCard key={correction.id} correction={correction} />
        ))}
      </ul>
    </section>
  );
}
