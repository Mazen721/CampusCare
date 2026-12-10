import type { HandoverStatus, Role } from '../../config/constants';
import { ApiError } from '../utils/ApiError';

/**
 * Handover approval state machine (spec 003 FR-053, data-model).
 *
 * There is no free-form status endpoint: services call the assertions here
 * before every status write. Edit/accept are pending-only self-transitions;
 * APPROVED, REJECTED and WITHDRAWN are terminal (a rejected record may be
 * cloned to a fresh pending draft — clone creates a new record, it never
 * resurrects the rejected one).
 */
export type HandoverTransitionActor = Role | 'CREATOR' | 'RECEIVER';

export interface HandoverTransitionRule {
  from: HandoverStatus;
  to: HandoverStatus;
  action: 'EDIT' | 'ACCEPT' | 'WITHDRAW' | 'APPROVE' | 'REJECT' | 'AMEND';
  actors: readonly HandoverTransitionActor[];
}

export const HANDOVER_TRANSITIONS: readonly HandoverTransitionRule[] = [
  {
    from: 'PENDING_APPROVAL',
    to: 'PENDING_APPROVAL',
    action: 'EDIT',
    actors: ['CREATOR'],
  },
  {
    from: 'PENDING_APPROVAL',
    to: 'PENDING_APPROVAL',
    action: 'ACCEPT',
    actors: ['RECEIVER'],
  },
  {
    from: 'PENDING_APPROVAL',
    to: 'WITHDRAWN',
    action: 'WITHDRAW',
    actors: ['CREATOR'],
  },
  {
    from: 'PENDING_APPROVAL',
    to: 'APPROVED',
    action: 'APPROVE',
    actors: ['MAINTENANCE_MANAGER', 'SUPER_ADMIN'],
  },
  {
    from: 'PENDING_APPROVAL',
    to: 'REJECTED',
    action: 'REJECT',
    actors: ['MAINTENANCE_MANAGER', 'SUPER_ADMIN'],
  },
  // Amendment notes append to an approved record without changing its
  // status or recorded content (FR-030).
  {
    from: 'APPROVED',
    to: 'APPROVED',
    action: 'AMEND',
    actors: ['MAINTENANCE_MANAGER', 'SUPER_ADMIN'],
  },
];

export function isHandoverTransitionAllowed(
  from: HandoverStatus,
  action: HandoverTransitionRule['action'],
  actor: HandoverTransitionActor,
): boolean {
  return HANDOVER_TRANSITIONS.some(
    (rule) =>
      rule.from === from && rule.action === action && rule.actors.includes(actor),
  );
}

/** Throws a 409 when the record's state does not allow the action. */
export function assertHandoverTransition(
  from: HandoverStatus,
  action: HandoverTransitionRule['action'],
  actor: HandoverTransitionActor,
): void {
  if (!isHandoverTransitionAllowed(from, action, actor)) {
    throw new ApiError(
      409,
      'HANDOVER_INVALID_TRANSITION',
      `Handover in state ${from} does not allow ${action.toLowerCase()} by this actor`,
      'checklistHandoverInvalidTransition',
      undefined,
      { from, action },
    );
  }
}

/** Clone is allowed from REJECTED only (Analyze amendment to FR-053). */
export function assertHandoverCloneable(from: HandoverStatus): void {
  if (from !== 'REJECTED') {
    throw new ApiError(
      409,
      'HANDOVER_NOT_CLONEABLE',
      'Only a rejected handover can be cloned to a new draft',
      'checklistHandoverNotCloneable',
      undefined,
      { from },
    );
  }
}
