/**
 * Client-only check drafts (spec 003 FR-055): sessionStorage only, keyed by
 * user + area + template + serviceDate + shift, expiring at shift end /
 * late cutoff, cleared on submit success, logout, auth change and user
 * switch. Drafts are never server records and never counted.
 */
const DRAFT_PREFIX = 'campuscare.checklist-draft.';

export interface ChecklistDraftKeyParts {
  userId: string;
  areaCode: string;
  templateCode: string;
  serviceDate: string;
  shift: string;
}

export function checklistDraftKey(parts: ChecklistDraftKeyParts): string {
  return [
    DRAFT_PREFIX,
    parts.userId,
    parts.areaCode,
    parts.templateCode,
    parts.serviceDate,
    parts.shift,
  ].join('|');
}

export interface StoredChecklistDraft<T> {
  savedAt: string;
  /** Epoch ms after which the draft must not be restored. */
  expiresAt: number;
  data: T;
}

export function saveChecklistDraft<T>(key: string, data: T, expiresAt: number): void {
  try {
    const draft: StoredChecklistDraft<T> = {
      savedAt: new Date().toISOString(),
      expiresAt,
      data,
    };
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage full/blocked: the form still works without a draft.
  }
}

export function loadChecklistDraft<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw) as StoredChecklistDraft<T>;
    if (!draft || typeof draft.expiresAt !== 'number' || Date.now() > draft.expiresAt) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    return draft.data;
  } catch {
    return null;
  }
}

export function clearChecklistDraft(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** Clears every checklist draft (logout / auth change / user switch). */
export function clearAllChecklistDrafts(): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index);
      if (key?.startsWith(DRAFT_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // ignore
  }
}
