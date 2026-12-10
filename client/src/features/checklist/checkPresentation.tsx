import { AlertTriangle, CheckCircle2, Clock3, OctagonAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type {
  ChecklistExpectedState,
  ChecklistResultState,
} from '@/types/checklist';

/** Shared alive status presentation for checklist surfaces (Phase 3). */

export const RESULT_STATE_STYLES: Record<
  ChecklistResultState,
  { chip: string; dot: string; labelKey: string }
> = {
  OK: {
    chip: 'bg-emerald-100 text-emerald-800 ring-emerald-600/20',
    dot: 'bg-emerald-500',
    labelKey: 'checklist.resultStateOk',
  },
  PARTIAL: {
    chip: 'bg-amber-100 text-amber-900 ring-amber-600/25',
    dot: 'bg-amber-500',
    labelKey: 'checklist.resultStatePartial',
  },
  DOWN: {
    chip: 'bg-rose-100 text-rose-800 ring-rose-600/25',
    dot: 'bg-rose-500',
    labelKey: 'checklist.resultStateDown',
  },
};

export function ResultStateChip({ state }: { state: ChecklistResultState }) {
  const { t } = useTranslation();
  const style = RESULT_STATE_STYLES[state];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black ring-1',
        style.chip,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', style.dot)} aria-hidden="true" />
      {t(style.labelKey)}
    </span>
  );
}

const EXPECTED_STATE_STYLES: Record<
  ChecklistExpectedState,
  { chip: string; labelKey: string }
> = {
  DONE: { chip: 'bg-emerald-600 text-white', labelKey: 'checklist.stateDone' },
  PENDING: { chip: 'bg-mnu-gold text-mnu-navy', labelKey: 'checklist.statePending' },
  MISSED: { chip: 'bg-rose-600 text-white', labelKey: 'checklist.stateMissed' },
  EXCUSED: { chip: 'bg-slate-500 text-white', labelKey: 'checklist.stateExcused' },
  NOT_EXPECTED: { chip: 'bg-slate-200 text-slate-600', labelKey: 'checklist.stateNotExpected' },
};

export function ExpectedStateChip({ state }: { state: ChecklistExpectedState }) {
  const { t } = useTranslation();
  const style = EXPECTED_STATE_STYLES[state];
  const Icon =
    state === 'DONE'
      ? CheckCircle2
      : state === 'MISSED'
        ? OctagonAlert
        : state === 'PENDING'
          ? Clock3
          : AlertTriangle;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black',
        style.chip,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {t(style.labelKey)}
    </span>
  );
}

/** Cairo wall-clock HH:mm for an instant, Western digits. */
export function cairoTimeLabel(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

export function cairoDateLabel(serviceDate: string, language: string): string {
  const [year, month, day] = serviceDate.split('-').map(Number);
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)));
}

export function addDays(serviceDate: string, days: number): string {
  const [year, month, day] = serviceDate.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function cairoToday(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

/** YYYY-MM-DD HH:mm in Africa/Cairo, Western digits (print stamps, FR-058). */
export function cairoDateTimeLabel(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = String(Number(byType.hour) % 24).padStart(2, '0');
  return `${byType.year}-${byType.month}-${byType.day} ${hour}:${byType.minute}`;
}
