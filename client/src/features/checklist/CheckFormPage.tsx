import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Minus,
  OctagonAlert,
  Plus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/AuthContext';
import {
  checklistCheckApi,
  checklistExceptionApi,
} from '@/features/checklist/checklistApi';
import {
  ChecklistHero,
  ChecklistTabs,
} from '@/features/checklist/ChecklistPages';
import {
  RESULT_STATE_STYLES,
  cairoToday,
} from '@/features/checklist/checkPresentation';
import {
  checklistDraftKey,
  clearChecklistDraft,
  loadChecklistDraft,
  saveChecklistDraft,
} from '@/features/checklist/checklistDraft';
import { ApiError, getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CHECKLIST_IMPACT_DEGREES,
  CHECKLIST_RESULT_STATES,
  CHECKLIST_SHIFT_LABEL_KEYS,
  CHECKLIST_SHIFT_WINDOWS,
  CHECKLIST_TEMPLATE_CODES,
  type ChecklistImpactDegree,
  type ChecklistResultState,
  type ChecklistShift,
  type ChecklistTemplate,
  type ChecklistTemplateCode,
} from '@/types/checklist';

/**
 * Mobile-first check form (spec 003 T025, FR-015/FR-055/FR-059): all-OK
 * fast path, per-section completion, sticky progress/submit, ≥44px
 * targets, decimal inputmode with `٫` parsing, sessionStorage drafts.
 */

interface ItemAnswerState {
  state?: ChecklistResultState;
  note: string;
  critical: boolean;
  impactDegree?: ChecklistImpactDegree;
  downCount?: number;
}

interface ReadingAnswerState {
  value: string;
  note: string;
  critical: boolean;
  impactDegree?: ChecklistImpactDegree;
}

interface DraftData {
  items: Record<string, ItemAnswerState>;
  readings: Record<string, ReadingAnswerState>;
  inspectedAtLocal: string;
  overallNote: string;
  notesActions: string;
  idempotencyKey: string;
}

const IMPACT_LABEL_KEYS: Record<ChecklistImpactDegree, string> = {
  LOW: 'checklist.impactLow',
  MEDIUM: 'checklist.impactMedium',
  HIGH: 'checklist.impactHigh',
  CRITICAL: 'checklist.impactCritical',
};

/** Cairo wall-clock (YYYY-MM-DDTHH:mm) for an instant, for datetime-local. */
function cairoLocalInputValue(instant: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = String(Number(byType.hour) % 24).padStart(2, '0');
  return `${byType.year}-${byType.month}-${byType.day}T${hour}:${byType.minute}`;
}

/** UTC instant for a Cairo wall-clock datetime-local value. */
function cairoLocalToUtc(local: string): Date {
  const [datePart, timePart] = local.split('T');
  const [year, month, day] = (datePart ?? '').split('-').map(Number);
  const [hour, minute] = (timePart ?? '').split(':').map(Number);
  const target = Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0);
  let candidate = target;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const wall = cairoLocalInputValue(new Date(candidate));
    const [wallDate, wallTime] = wall.split('T');
    const [wallYear, wallMonth, wallDay] = (wallDate ?? '').split('-').map(Number);
    const [wallHour, wallMinute] = (wallTime ?? '').split(':').map(Number);
    const wallAsUtc = Date.UTC(
      wallYear ?? 1970,
      (wallMonth ?? 1) - 1,
      wallDay ?? 1,
      wallHour ?? 0,
      wallMinute ?? 0,
    );
    const drift = target - wallAsUtc;
    if (drift === 0) break;
    candidate += drift;
  }
  return new Date(candidate);
}

/** Parses `.`, the Arabic decimal separator `٫`, and Arabic-Indic digits. */
export function parseDecimalInput(raw: string): number | null {
  const normalized = raw
    .trim()
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace('٫', '.')
    .replace(',', '.');
  if (!normalized) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function newIdempotencyKey(): string {
  return `chk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function ImpactPicker({
  value,
  onChange,
}: {
  value?: ChecklistImpactDegree;
  onChange: (value: ChecklistImpactDegree) => void;
}) {
  const { t } = useTranslation();
  return (
    <div>
      <p className="mb-1.5 text-xs font-black text-rose-700">
        {t('checklist.formImpact')} *
      </p>
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={t('checklist.formImpact')}>
        {CHECKLIST_IMPACT_DEGREES.map((degree) => (
          <button
            key={degree}
            type="button"
            role="radio"
            aria-checked={value === degree}
            onClick={() => onChange(degree)}
            className={cn(
              'min-h-11 rounded-xl border px-1 text-xs font-black transition active:scale-[0.98]',
              value === degree
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-border bg-card text-foreground hover:border-rose-400',
            )}
          >
            {t(IMPACT_LABEL_KEYS[degree])}
          </button>
        ))}
      </div>
    </div>
  );
}

function CriticalToggle({
  active,
  onToggle,
}: {
  active: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-black transition active:scale-[0.98]',
        active
          ? 'border-rose-600 bg-rose-600 text-white'
          : 'border-border bg-card text-muted-foreground hover:border-rose-400 hover:text-rose-700',
      )}
    >
      <OctagonAlert className="h-4 w-4" aria-hidden="true" />
      {t('checklist.formCritical')}
    </button>
  );
}

export function ChecklistCheckFormPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = useParams();
  const [searchParams] = useSearchParams();
  const templateCode = (
    CHECKLIST_TEMPLATE_CODES.includes(params.templateCode as ChecklistTemplateCode)
      ? params.templateCode
      : 'DC_RECEIVING'
  ) as ChecklistTemplateCode;
  const serviceDate = searchParams.get('date') ?? cairoToday();
  const shift = (searchParams.get('shift') === 'EVENING' ? 'EVENING' : 'MORNING') as ChecklistShift;
  // Manager emergency performance (FR-043): same form, distinct stamp,
  // mandatory reason, admin notified server-side.
  const emergency = searchParams.get('emergency') === '1';
  const [emergencyReason, setEmergencyReason] = useState('');
  const isArabic = i18n.language === 'ar';

  const templateQuery = useQuery({
    queryKey: ['checklist', 'template', templateCode],
    queryFn: () => checklistCheckApi.getTemplate(templateCode),
  });
  const template: ChecklistTemplate | undefined = templateQuery.data?.template;

  const draftKey = template && user
    ? checklistDraftKey({
        userId: user.id,
        areaCode: template.areaCode,
        templateCode,
        serviceDate,
        shift,
      })
    : null;

  const [items, setItems] = useState<Record<string, ItemAnswerState>>({});
  const [readings, setReadings] = useState<Record<string, ReadingAnswerState>>({});
  const [inspectedAtLocal, setInspectedAtLocal] = useState(() =>
    cairoLocalInputValue(new Date()),
  );
  const [overallNote, setOverallNote] = useState('');
  const [notesActions, setNotesActions] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [showErrors, setShowErrors] = useState(false);
  const draftRestoredFor = useRef<string | null>(null);

  // Restore the session draft once the template (and its area) is known.
  useEffect(() => {
    if (!draftKey || draftRestoredFor.current === draftKey) return;
    draftRestoredFor.current = draftKey;
    const draft = loadChecklistDraft<DraftData>(draftKey);
    if (draft) {
      setItems(draft.items ?? {});
      setReadings(draft.readings ?? {});
      if (draft.inspectedAtLocal) setInspectedAtLocal(draft.inspectedAtLocal);
      setOverallNote(draft.overallNote ?? '');
      setNotesActions(draft.notesActions ?? '');
      if (draft.idempotencyKey) setIdempotencyKey(draft.idempotencyKey);
      toast.info(t('checklist.formDraftRestored'));
    }
  }, [draftKey, t]);

  // Persist the draft on every change; expiry = shift end, or the late
  // cutoff when the form is opened after the shift (FR-055).
  useEffect(() => {
    if (!draftKey || draftRestoredFor.current !== draftKey) return;
    const window = CHECKLIST_SHIFT_WINDOWS[shift];
    const endDate = new Date(`${serviceDate}T00:00:00Z`);
    if (window.endHour === 24) endDate.setUTCDate(endDate.getUTCDate() + 1);
    const shiftEnd = cairoLocalToUtc(
      `${endDate.toISOString().slice(0, 10)}T${String(window.endHour % 24).padStart(2, '0')}:00`,
    ).getTime();
    const cutoffDate = new Date(`${serviceDate}T00:00:00Z`);
    cutoffDate.setUTCDate(cutoffDate.getUTCDate() + 2);
    const cutoff = cairoLocalToUtc(`${cutoffDate.toISOString().slice(0, 10)}T00:00`).getTime();
    const expiresAt = Date.now() < shiftEnd ? shiftEnd : cutoff;
    saveChecklistDraft<DraftData>(
      draftKey,
      { items, readings, inspectedAtLocal, overallNote, notesActions, idempotencyKey },
      expiresAt,
    );
  }, [draftKey, items, readings, inspectedAtLocal, overallNote, notesActions, idempotencyKey, serviceDate, shift]);

  const allItemKeys = useMemo(
    () =>
      template
        ? [
            ...template.deviceItems.map((item) => item.itemKey),
            ...template.facilityItems.map((item) => item.itemKey),
          ]
        : [],
    [template],
  );

  function itemComplete(itemKey: string): boolean {
    if (!template) return false;
    const answer = items[itemKey];
    if (!answer?.state) return false;
    const device = template.deviceItems.find((item) => item.itemKey === itemKey);
    if (device?.granularity === 'ROLLUP' && answer.downCount === undefined) return false;
    const findingCritical = answer.critical || answer.state === 'DOWN';
    if ((answer.state !== 'OK' || answer.critical) && !answer.note.trim()) return false;
    if (findingCritical && !answer.impactDegree) return false;
    return true;
  }

  function readingComplete(readingKey: string): boolean {
    if (!template) return false;
    const definition = template.readings.find((reading) => reading.readingKey === readingKey);
    const answer = readings[readingKey];
    if (!definition || !answer) return false;
    const value = parseDecimalInput(answer.value);
    if (value === null || value < definition.bandMin || value > definition.bandMax) return false;
    const inRange =
      definition.allowedMin === undefined ||
      definition.allowedMax === undefined ||
      (value >= definition.allowedMin && value <= definition.allowedMax);
    if ((!inRange || answer.critical) && !answer.note.trim()) return false;
    if ((!inRange || answer.critical) && !answer.impactDegree) return false;
    return true;
  }

  const totalCount = template ? allItemKeys.length + template.readings.length : 0;
  const doneCount = template
    ? allItemKeys.filter(itemComplete).length +
      template.readings.filter((reading) => readingComplete(reading.readingKey)).length
    : 0;
  const isComplete = totalCount > 0 && doneCount === totalCount;

  function markAllOk() {
    if (!template) return;
    setItems((current) => {
      const next = { ...current };
      for (const device of template.deviceItems) {
        next[device.itemKey] = {
          ...next[device.itemKey],
          state: 'OK',
          note: next[device.itemKey]?.note ?? '',
          critical: false,
          impactDegree: undefined,
          downCount: device.granularity === 'ROLLUP' ? 0 : undefined,
        };
      }
      for (const facility of template.facilityItems) {
        next[facility.itemKey] = {
          ...next[facility.itemKey],
          state: 'OK',
          note: next[facility.itemKey]?.note ?? '',
          critical: false,
          impactDegree: undefined,
        };
      }
      return next;
    });
  }

  const submitMutation = useMutation({
    mutationFn: () => {
      if (!template) throw new Error('template missing');
      const payload = {
        areaCode: template.areaCode,
        templateCode,
        serviceDate,
        shift,
        inspectedAt: cairoLocalToUtc(inspectedAtLocal).toISOString(),
        templateVersion: template.templateVersion,
        registryFingerprint: template.registryFingerprint,
        idempotencyKey,
        itemResults: allItemKeys.map((itemKey) => {
          const answer = items[itemKey];
          return {
            itemKey,
            state: answer?.state ?? 'OK',
            note: answer?.note.trim() || undefined,
            downCount: answer?.downCount,
            critical: answer?.critical || undefined,
            impactDegree: answer?.impactDegree,
          };
        }),
        readings: template.readings.map((definition) => {
          const answer = readings[definition.readingKey];
          return {
            readingKey: definition.readingKey,
            value: parseDecimalInput(answer?.value ?? '') ?? Number.NaN,
            note: answer?.note.trim() || undefined,
            critical: answer?.critical || undefined,
            impactDegree: answer?.impactDegree,
          };
        }),
        overallNote: overallNote.trim() || undefined,
        notesActions: notesActions.trim() || undefined,
      };
      return emergency
        ? checklistExceptionApi.submitEmergency({
            ...payload,
            emergencyReason: emergencyReason.trim(),
          })
        : checklistCheckApi.submit(payload);
    },
    onSuccess: (result) => {
      if (draftKey) clearChecklistDraft(draftKey);
      void queryClient.invalidateQueries({ queryKey: ['checklist'] });
      toast.success(
        result.ownSubmission
          ? t('checklist.formOwnSubmission')
          : result.faultNumbers.length > 0
            ? t('checklist.formSubmitSuccessFaults', {
                code: result.submission.number,
                faults: result.faultNumbers.join('، '),
              })
            : t('checklist.formSubmitSuccess', { code: result.submission.number }),
      );
      navigate(`/checklist/history/${result.submission.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'TEMPLATE_STALE') {
        // Draft is cleared and the form reloads against the current
        // template (FR-051/FR-055); answers are never silently remapped.
        if (draftKey) clearChecklistDraft(draftKey);
        draftRestoredFor.current = null;
        setItems({});
        setReadings({});
        setIdempotencyKey(newIdempotencyKey());
        void templateQuery.refetch();
      }
      toast.error(getErrorMessage(error));
    },
  });

  if (templateQuery.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-40 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    );
  }
  if (templateQuery.isError || !template) {
    return (
      <ErrorState
        title={t('checklist.formLoadError')}
        message={getErrorMessage(templateQuery.error)}
        onRetry={() => void templateQuery.refetch()}
      />
    );
  }

  const sectionItems = (sectionKey: string) => ({
    devices: template.deviceItems.filter((item) => item.sectionKey === sectionKey),
    facility: template.facilityItems.filter((item) => item.sectionKey === sectionKey),
    readings: template.readings.filter((reading) => reading.sectionKey === sectionKey),
  });

  return (
    <div className="space-y-5 pb-28">
      <ChecklistHero
        title={isArabic ? template.labelAr : template.label}
        subtitle={`${isArabic ? template.areaLabelAr : template.areaLabel} · ${t(CHECKLIST_SHIFT_LABEL_KEYS[shift])} · ${serviceDate}`}
        icon={ClipboardCheck}
        stats={[
          {
            value: `${doneCount}/${totalCount}`,
            label: t('checklist.formProgress', { done: doneCount, total: totalCount }),
          },
        ]}
      />
      <ChecklistTabs active="today" />

      {emergency ? (
        <section className="space-y-3 rounded-3xl border border-violet-300 bg-violet-50/70 p-4 shadow-card sm:p-5">
          <p className="text-sm font-black text-violet-900">
            {t('checklist.emergencyBanner')}
          </p>
          <label className="block">
            <span className="mb-1.5 block text-sm font-black text-violet-900">
              {t('checklist.emergencyReason')}
            </span>
            <Textarea
              value={emergencyReason}
              onChange={(event) => setEmergencyReason(event.target.value)}
              placeholder={t('checklist.emergencyReasonPlaceholder')}
              rows={2}
              className="rounded-2xl bg-white"
            />
          </label>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
        <div className="min-w-0 flex-1">
          <label htmlFor="inspected-at" className="text-sm font-black text-foreground">
            {t('checklist.formInspectedAt')}
          </label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t('checklist.formInspectedHint')}
          </p>
        </div>
        <Input
          id="inspected-at"
          type="datetime-local"
          dir="ltr"
          value={inspectedAtLocal}
          onChange={(event) => setInspectedAtLocal(event.target.value)}
          className="min-h-11 w-full rounded-2xl text-base font-bold sm:w-64"
        />
        <Button
          type="button"
          onClick={markAllOk}
          className="min-h-11 w-full rounded-2xl bg-emerald-600 font-black text-white hover:bg-emerald-700 sm:w-auto"
        >
          <CheckCheck className="h-5 w-5" aria-hidden="true" />
          {t('checklist.formMarkAllOk')}
        </Button>
      </div>

      {template.sections.map((section) => {
        const grouped = sectionItems(section.sectionKey);
        const sectionKeys = [
          ...grouped.devices.map((item) => item.itemKey),
          ...grouped.facility.map((item) => item.itemKey),
        ];
        const sectionTotal = sectionKeys.length + grouped.readings.length;
        const sectionDone =
          sectionKeys.filter(itemComplete).length +
          grouped.readings.filter((reading) => readingComplete(reading.readingKey)).length;
        if (sectionTotal === 0) return null;
        return (
          <section
            key={section.sectionKey}
            className="space-y-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5"
          >
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-base font-black text-foreground sm:text-lg">
                {isArabic ? section.labelAr : section.label}
              </h2>
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black tabular-nums',
                  sectionDone === sectionTotal
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                {sectionDone === sectionTotal ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : null}
                {t('checklist.formSectionProgress', {
                  done: sectionDone,
                  total: sectionTotal,
                })}
              </span>
            </header>

            {[...grouped.devices, ...grouped.facility].map((item) => {
              const answer = items[item.itemKey] ?? { note: '', critical: false };
              const device = grouped.devices.find((entry) => entry.itemKey === item.itemKey);
              const findingCritical = answer.critical || answer.state === 'DOWN';
              const showNote = answer.state !== undefined && answer.state !== 'OK' || answer.critical || Boolean(answer.note);
              const invalid = showErrors && !itemComplete(item.itemKey);
              return (
                <article
                  key={item.itemKey}
                  className={cn(
                    'space-y-3 rounded-2xl border p-3.5 sm:p-4',
                    invalid
                      ? 'border-rose-300 bg-rose-50/50'
                      : answer.state === 'DOWN'
                        ? 'border-rose-200 bg-rose-50/40'
                        : answer.state === 'PARTIAL'
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-border/60',
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-foreground">
                        {isArabic ? item.labelAr : item.label}
                      </h3>
                      {device ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {isArabic ? device.categoryAr : device.category}
                          {device.granularity === 'ROLLUP'
                            ? ` · ${t('checklist.formQuantity', { quantity: device.quantity })}`
                            : ''}
                        </p>
                      ) : null}
                    </div>
                    <CriticalToggle
                      active={answer.critical}
                      onToggle={() =>
                        setItems((current) => ({
                          ...current,
                          [item.itemKey]: { ...answer, critical: !answer.critical },
                        }))
                      }
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={isArabic ? item.labelAr : item.label}>
                    {CHECKLIST_RESULT_STATES.map((state) => (
                      <button
                        key={state}
                        type="button"
                        role="radio"
                        aria-checked={answer.state === state}
                        onClick={() =>
                          setItems((current) => ({
                            ...current,
                            [item.itemKey]: { ...answer, state },
                          }))
                        }
                        className={cn(
                          'flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-1 text-[11px] font-black leading-tight transition active:scale-[0.98] sm:text-xs',
                          answer.state === state
                            ? cn('ring-1', RESULT_STATE_STYLES[state].chip, 'border-transparent')
                            : 'border-border bg-card text-muted-foreground hover:border-mnu-gold',
                        )}
                      >
                        <span
                          className={cn('h-2 w-2 shrink-0 rounded-full', RESULT_STATE_STYLES[state].dot)}
                          aria-hidden="true"
                        />
                        {t(RESULT_STATE_STYLES[state].labelKey)}
                      </button>
                    ))}
                  </div>

                  {device?.granularity === 'ROLLUP' ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-foreground">
                        {t('checklist.formDownCount')}
                      </span>
                      <div className="flex items-center gap-1.5" dir="ltr">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="min-h-11 min-w-11 rounded-full"
                          aria-label="-"
                          onClick={() => {
                            const downCount = Math.max(0, (answer.downCount ?? 0) - 1);
                            setItems((current) => ({
                              ...current,
                              [item.itemKey]: {
                                ...answer,
                                downCount,
                                state:
                                  downCount === 0
                                    ? 'OK'
                                    : downCount >= device.quantity
                                      ? 'DOWN'
                                      : 'PARTIAL',
                              },
                            }));
                          }}
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Input
                          inputMode="numeric"
                          dir="ltr"
                          aria-label={t('checklist.formDownCount')}
                          value={answer.downCount ?? ''}
                          onChange={(event) => {
                            const parsed = parseDecimalInput(event.target.value);
                            const downCount =
                              parsed === null
                                ? undefined
                                : Math.min(device.quantity, Math.max(0, Math.trunc(parsed)));
                            setItems((current) => ({
                              ...current,
                              [item.itemKey]: {
                                ...answer,
                                downCount,
                                state:
                                  downCount === undefined
                                    ? answer.state
                                    : downCount === 0
                                      ? 'OK'
                                      : downCount >= device.quantity
                                        ? 'DOWN'
                                        : 'PARTIAL',
                              },
                            }));
                          }}
                          className="min-h-11 w-20 rounded-xl text-center text-base font-black tabular-nums"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="min-h-11 min-w-11 rounded-full"
                          aria-label="+"
                          onClick={() => {
                            const downCount = Math.min(
                              device.quantity,
                              (answer.downCount ?? 0) + 1,
                            );
                            setItems((current) => ({
                              ...current,
                              [item.itemKey]: {
                                ...answer,
                                downCount,
                                state:
                                  downCount === 0
                                    ? 'OK'
                                    : downCount >= device.quantity
                                      ? 'DOWN'
                                      : 'PARTIAL',
                              },
                            }));
                          }}
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                      <span className="text-xs font-bold text-muted-foreground">
                        {t('checklist.formDownCountOf', { quantity: device.quantity })}
                      </span>
                    </div>
                  ) : null}

                  {showNote ? (
                    <div>
                      <label className="mb-1 block text-xs font-black text-foreground">
                        {t('checklist.formNote')}
                        {answer.state !== 'OK' || answer.critical ? ' *' : ''}
                      </label>
                      <Textarea
                        value={answer.note}
                        onChange={(event) =>
                          setItems((current) => ({
                            ...current,
                            [item.itemKey]: { ...answer, note: event.target.value },
                          }))
                        }
                        placeholder={t('checklist.formNotePlaceholder')}
                        className="min-h-11 rounded-xl"
                        rows={2}
                      />
                    </div>
                  ) : null}

                  {findingCritical ? (
                    <ImpactPicker
                      value={answer.impactDegree}
                      onChange={(impactDegree) =>
                        setItems((current) => ({
                          ...current,
                          [item.itemKey]: { ...answer, impactDegree },
                        }))
                      }
                    />
                  ) : null}
                </article>
              );
            })}

            {grouped.readings.map((definition) => {
              const answer = readings[definition.readingKey] ?? {
                value: '',
                note: '',
                critical: false,
              };
              const value = parseDecimalInput(answer.value);
              const inBand =
                value !== null && value >= definition.bandMin && value <= definition.bandMax;
              const inRange =
                definition.allowedMin === undefined ||
                definition.allowedMax === undefined ||
                (value !== null &&
                  value >= definition.allowedMin &&
                  value <= definition.allowedMax);
              const findingCritical = answer.critical || (inBand && !inRange);
              const invalid = showErrors && !readingComplete(definition.readingKey);
              return (
                <article
                  key={definition.readingKey}
                  className={cn(
                    'space-y-3 rounded-2xl border p-3.5 sm:p-4',
                    invalid
                      ? 'border-rose-300 bg-rose-50/50'
                      : inBand && !inRange
                        ? 'border-rose-200 bg-rose-50/40'
                        : 'border-border/60',
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-foreground">
                        {isArabic ? definition.labelAr : definition.label}
                      </h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {definition.allowedMin !== undefined &&
                        definition.allowedMax !== undefined
                          ? t('checklist.formAllowedRange', {
                              min: definition.allowedMin,
                              max: definition.allowedMax,
                              unit: definition.unit,
                            })
                          : t('checklist.formBandRange', {
                              min: definition.bandMin,
                              max: definition.bandMax,
                              unit: definition.unit,
                            })}
                      </p>
                    </div>
                    <CriticalToggle
                      active={answer.critical}
                      onToggle={() =>
                        setReadings((current) => ({
                          ...current,
                          [definition.readingKey]: {
                            ...answer,
                            critical: !answer.critical,
                          },
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      inputMode="decimal"
                      dir="ltr"
                      aria-label={isArabic ? definition.labelAr : definition.label}
                      value={answer.value}
                      onChange={(event) =>
                        setReadings((current) => ({
                          ...current,
                          [definition.readingKey]: {
                            ...answer,
                            value: event.target.value,
                          },
                        }))
                      }
                      placeholder="0.0"
                      className="min-h-11 w-36 rounded-xl text-center text-lg font-black tabular-nums"
                    />
                    <span className="text-sm font-black text-muted-foreground" dir="ltr">
                      {definition.unit}
                    </span>
                    {value !== null && inBand ? (
                      <span
                        className={cn(
                          'rounded-full px-2.5 py-1 text-[11px] font-black',
                          inRange
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-600 text-white',
                        )}
                      >
                        {t(inRange ? 'checklist.formInRange' : 'checklist.formOutOfRange')}
                      </span>
                    ) : null}
                  </div>
                  {findingCritical || answer.note ? (
                    <div>
                      <label className="mb-1 block text-xs font-black text-foreground">
                        {t('checklist.formNote')} *
                      </label>
                      <Textarea
                        value={answer.note}
                        onChange={(event) =>
                          setReadings((current) => ({
                            ...current,
                            [definition.readingKey]: {
                              ...answer,
                              note: event.target.value,
                            },
                          }))
                        }
                        placeholder={t('checklist.formNotePlaceholder')}
                        className="min-h-11 rounded-xl"
                        rows={2}
                      />
                    </div>
                  ) : null}
                  {findingCritical ? (
                    <ImpactPicker
                      value={answer.impactDegree}
                      onChange={(impactDegree) =>
                        setReadings((current) => ({
                          ...current,
                          [definition.readingKey]: { ...answer, impactDegree },
                        }))
                      }
                    />
                  ) : null}
                </article>
              );
            })}
          </section>
        );
      })}

      <section className="space-y-4 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
        <div>
          <label htmlFor="notes-actions" className="mb-1 block text-sm font-black text-foreground">
            {t('checklist.formNotesActions')}
          </label>
          <Textarea
            id="notes-actions"
            value={notesActions}
            onChange={(event) => setNotesActions(event.target.value)}
            placeholder={t('checklist.formNotesActionsPlaceholder')}
            className="min-h-11 rounded-xl"
            rows={3}
          />
        </div>
        <div>
          <label htmlFor="overall-note" className="mb-1 block text-sm font-black text-foreground">
            {t('checklist.formOverallNote')}
          </label>
          <Textarea
            id="overall-note"
            value={overallNote}
            onChange={(event) => setOverallNote(event.target.value)}
            className="min-h-11 rounded-xl"
            rows={2}
          />
        </div>
        <p className="text-xs font-semibold text-muted-foreground">
          {t('checklist.formLockedNote')}
        </p>
      </section>

      <div className="sticky bottom-24 z-30 rounded-3xl border border-mnu-gold/60 bg-mnu-navy p-3 shadow-hero sm:bottom-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black text-white tabular-nums">
              {t('checklist.formProgress', { done: doneCount, total: totalCount })}
            </p>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/15"
              role="progressbar"
              aria-valuenow={doneCount}
              aria-valuemin={0}
              aria-valuemax={totalCount}
            >
              <div
                className="h-full rounded-full bg-mnu-gold transition-all duration-300"
                style={{
                  width: totalCount ? `${(doneCount / totalCount) * 100}%` : '0%',
                }}
              />
            </div>
          </div>
          <Button
            type="button"
            disabled={submitMutation.isPending}
            onClick={() => {
              if (emergency && !emergencyReason.trim()) {
                toast.error(t('checklist.emergencyReason'));
                return;
              }
              if (!isComplete) {
                setShowErrors(true);
                toast.error(t('checklist.formIncomplete'));
                return;
              }
              submitMutation.mutate();
            }}
            className="min-h-12 shrink-0 rounded-2xl bg-mnu-gold px-5 font-black text-mnu-navy hover:bg-mnu-gold/90"
          >
            {submitMutation.isPending
              ? t('checklist.formSubmitting')
              : t('checklist.formSubmit')}
          </Button>
        </div>
      </div>

      <Button asChild variant="ghost" className="min-h-11 rounded-2xl font-black">
        <Link to="/checklist/today">{t('checklist.formBackToBoard')}</Link>
      </Button>
    </div>
  );
}
