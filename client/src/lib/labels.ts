import i18n from '@/i18n';

export function humanize(value: string): string {
  if (!value) return '';
  return value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

export function enumLabel(group: string, value: string): string {
  if (!value) return '';
  return i18n.t(`enums.${group}.${value}`, { defaultValue: humanize(value) });
}

// zero-trace-allow:start (FR-015 historical-actor label only)
/** FR-031 historical actor label: former role snapshot on kept maintenance audit rows only. */
export const HISTORICAL_ACTOR_LABEL = {
  ar: 'مسؤول المفقودات (سابقًا)',
  en: 'Lost & Found Officer (former)',
} as const;

export function historicalActorLabel(): string {
  return i18n.language === 'en' ? HISTORICAL_ACTOR_LABEL.en : HISTORICAL_ACTOR_LABEL.ar;
}

export function actorRoleLabel(role?: string | null, historical?: boolean): string {
  if (historical || role === 'LOST_FOUND_OFFICER') return historicalActorLabel();
  return role ? enumLabel('role', role) : '';
// zero-trace-allow:end (FR-015 historical-actor label only)
}
