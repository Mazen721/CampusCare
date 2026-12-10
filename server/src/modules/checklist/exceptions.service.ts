import { Types, type ClientSession, type HydratedDocument } from 'mongoose';
import {
  CHECKLIST_IMPACT_DEGREES,
  CHECKLIST_RESULT_STATES,
  type ChecklistImpactDegree,
  type ChecklistResultState,
} from '../../config/constants';
import { logActivity } from '../../shared/services/activityLog.service';
import { notify } from '../../shared/services/notification.service';
import { ApiError } from '../../shared/utils/ApiError';
import {
  isPastLateCutoff,
  weekStartSaturday,
} from '../../shared/utils/cairoTime';
import { paginate, parsePagination } from '../../shared/utils/paginate';
import { withTransaction } from '../../shared/utils/withTransaction';
import { User } from '../auth/user.model';
import { ChecklistArea } from './area.model';
import type { ChecklistActor } from './checklist.service';
import {
  ChecklistCorrectionRequest,
  type IChecklistCorrectionRequest,
} from './correction.model';
import { ChecklistExcusedSlot } from './excused-slot.model';
import { FaultReport, type IFaultReport } from './fault.model';
import {
  annotateFaultOccurrenceRemoved,
  autoCloseFaultCreatedInError,
  raiseFaultFromAmendment,
  raiseFaultsDetailed,
} from './fault.service';
import { computeOverdueSlots } from './overdue';
import { ChecklistOverdueAcknowledgement } from './overdue-ack.model';
import { isExpectedSlot, type ExpectedSlotIdentity } from './slots';
import {
  ChecklistSubmission,
  type IChecklistItemResult,
  type IChecklistReadingResult,
  type IChecklistSubmission,
} from './submission.model';
import {
  effectiveAnswers,
  serializeSubmission,
  serializeSubmissionSummary,
} from './submission.service';
import {
  CHECKLIST_TEMPLATES,
  deriveOverallState,
  isCriticalFinding,
  isWorseOrEqualState,
  rollupDerivedState,
} from './templates';
import type {
  AcknowledgeOverdueInput,
  CreateAmendmentInput,
  CreateCorrectionInput,
  ExcuseSlotInput,
  ListCorrectionsQuery,
  UnexcuseSlotInput,
} from './checklist.validation';

/**
 * Phase 5 absence/error paths (spec 003 T039–T044): excused slots,
 * correction workflow with overlay + ticket effects, void-and-replace,
 * manager/admin amendments, overdue acknowledgement. Every write is
 * transactional and audited (FR-056); originals are never mutated.
 */

type SubmissionDocument = HydratedDocument<IChecklistSubmission>;
type CorrectionDocument = HydratedDocument<IChecklistCorrectionRequest>;
type FaultDocument = HydratedDocument<IFaultReport>;

function exceptionError(
  status: number,
  code: string,
  message: string,
  messageKey: string,
  details?: unknown,
): ApiError {
  return new ApiError(status, code, message, messageKey, undefined, details);
}

async function managerAndAdminIds(
  session: ClientSession,
  excludeUserId?: string,
): Promise<Types.ObjectId[]> {
  const users = await User.find({
    role: { $in: ['MAINTENANCE_MANAGER', 'SUPER_ADMIN'] },
    isActive: true,
  })
    .select('_id')
    .session(session);
  return users
    .map((user) => user._id)
    .filter((id) => id.toString() !== excludeUserId);
}

async function assertExpectedSlot(
  slot: ExpectedSlotIdentity & { serviceDate: string },
): Promise<void> {
  const definition = CHECKLIST_TEMPLATES[slot.templateCode];
  if (definition.areaCode !== slot.areaCode || !isExpectedSlot(slot)) {
    throw exceptionError(
      400,
      'SLOT_NOT_EXPECTED',
      'This area/template/shift combination is not an expected check slot',
      'checklistSlotNotExpected',
    );
  }
  const area = await ChecklistArea.findOne({ code: slot.areaCode }).select(
    'moduleStartDate',
  );
  if (!area || slot.serviceDate < area.moduleStartDate) {
    throw exceptionError(
      400,
      'SLOT_NOT_EXPECTED',
      'This slot predates the checklist module start date',
      'checklistSlotNotExpected',
    );
  }
}

function serializeExcusedSlot(slot: {
  areaCode: string;
  templateCode: string;
  serviceDate: string;
  shift: string;
  reason: string;
  excusedByName: string;
  excusedByRole: string;
  excusedAt: Date;
  unexcused?: { byName: string; at: Date; reason: string };
}) {
  return {
    areaCode: slot.areaCode,
    templateCode: slot.templateCode,
    serviceDate: slot.serviceDate,
    shift: slot.shift,
    reason: slot.reason,
    excusedByName: slot.excusedByName,
    excusedByRole: slot.excusedByRole,
    excusedAt: slot.excusedAt,
    unexcused: slot.unexcused
      ? {
          byName: slot.unexcused.byName,
          at: slot.unexcused.at,
          reason: slot.unexcused.reason,
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Excused slots (T039, FR-042)
// ---------------------------------------------------------------------------

export async function excuseSlot(
  actor: ChecklistActor,
  input: ExcuseSlotInput,
  now: Date = new Date(),
) {
  await assertExpectedSlot(input);
  const slot = await withTransaction(async (session) => {
    const done = await ChecklistSubmission.findOne({
      areaCode: input.areaCode,
      templateCode: input.templateCode,
      serviceDate: input.serviceDate,
      shift: input.shift,
      isVoided: false,
    })
      .select('_id number')
      .session(session);
    if (done) {
      throw exceptionError(
        409,
        'SLOT_ALREADY_DONE',
        'A check was already submitted for this slot; it cannot be excused',
        'checklistSlotAlreadyDone',
        { number: done.number },
      );
    }
    const existing = await ChecklistExcusedSlot.findOne({
      areaCode: input.areaCode,
      templateCode: input.templateCode,
      serviceDate: input.serviceDate,
      shift: input.shift,
    }).session(session);
    if (existing && !existing.unexcused) {
      throw exceptionError(
        409,
        'SLOT_ALREADY_EXCUSED',
        'This slot is already excused',
        'checklistSlotAlreadyExcused',
        { reason: existing.reason },
      );
    }
    let record;
    if (existing) {
      // Re-excuse after an un-excuse updates the same row; the trail
      // lives in the audit log (one decision row per slot, data-model).
      existing.reason = input.reason;
      existing.excusedBy = new Types.ObjectId(actor.id);
      existing.excusedByName = actor.nameAr ?? actor.name;
      existing.excusedByRole = actor.role;
      existing.excusedAt = now;
      existing.unexcused = undefined;
      record = await existing.save({ session });
    } else {
      const [created] = await ChecklistExcusedSlot.create(
        [
          {
            areaCode: input.areaCode,
            templateCode: input.templateCode,
            serviceDate: input.serviceDate,
            shift: input.shift,
            reason: input.reason,
            excusedBy: actor.id,
            excusedByName: actor.nameAr ?? actor.name,
            excusedByRole: actor.role,
            excusedAt: now,
            seeded: false,
          },
        ],
        { session },
      );
      record = created;
    }
    if (!record) throw new Error('Unable to excuse slot');
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_SLOT_EXCUSED',
        entityType: 'ChecklistExcusedSlot',
        entityId: record._id,
        description: `Excused ${input.templateCode} ${input.serviceDate} ${input.shift}: ${input.reason}`,
        descriptionKey: 'checklistSlotExcusedAudit',
        params: { code: input.templateCode },
        metadata: { ...input },
      },
      session,
    );
    return record;
  });
  return { slot: serializeExcusedSlot(slot) };
}

export async function unexcuseSlot(
  actor: ChecklistActor,
  input: UnexcuseSlotInput,
  now: Date = new Date(),
) {
  await assertExpectedSlot(input);
  if (isPastLateCutoff(input.serviceDate, now)) {
    throw exceptionError(
      400,
      'LATE_CUTOFF_PASSED',
      'An excused slot can only be un-excused before the late cutoff',
      'checklistLateCutoff',
    );
  }
  const slot = await withTransaction(async (session) => {
    const existing = await ChecklistExcusedSlot.findOne({
      areaCode: input.areaCode,
      templateCode: input.templateCode,
      serviceDate: input.serviceDate,
      shift: input.shift,
    }).session(session);
    if (!existing || existing.unexcused) {
      throw exceptionError(
        409,
        'SLOT_NOT_EXCUSED',
        'This slot is not currently excused',
        'checklistSlotNotExcused',
      );
    }
    existing.unexcused = {
      byId: new Types.ObjectId(actor.id),
      byName: actor.nameAr ?? actor.name,
      at: now,
      reason: input.reason,
    };
    const record = await existing.save({ session });
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_SLOT_UNEXCUSED',
        entityType: 'ChecklistExcusedSlot',
        entityId: record._id,
        description: `Un-excused ${input.templateCode} ${input.serviceDate} ${input.shift}: ${input.reason}`,
        descriptionKey: 'checklistSlotUnexcusedAudit',
        params: { code: input.templateCode },
        metadata: { ...input },
      },
      session,
    );
    return record;
  });
  return { slot: serializeExcusedSlot(slot) };
}

// ---------------------------------------------------------------------------
// Correction workflow (T041, FR-046)
// ---------------------------------------------------------------------------

const FIELDS_FOR_ITEM = ['state', 'note', 'critical', 'impactDegree', 'downCount'];
const FIELDS_FOR_READING = ['value', 'note', 'critical', 'impactDegree'];

interface ParsedChange {
  fieldPath: string;
  kind: 'item' | 'reading';
  key: string;
  field: string;
  proposedValue: unknown;
}

function parseChange(change: {
  fieldPath: string;
  proposedValue?: unknown;
}): ParsedChange {
  const match = /^(item|reading):(.+)\.(\w+)$/.exec(change.fieldPath);
  if (!match) {
    throw exceptionError(
      400,
      'CORRECTION_FIELD_INVALID',
      `Field path ${change.fieldPath} is not a correctable field`,
      'checklistCorrectionFieldInvalid',
      { fieldPath: change.fieldPath },
    );
  }
  const [, kind, key, field] = match as unknown as [
    string,
    'item' | 'reading',
    string,
    string,
  ];
  const allowed = kind === 'item' ? FIELDS_FOR_ITEM : FIELDS_FOR_READING;
  if (!allowed.includes(field)) {
    throw exceptionError(
      400,
      'CORRECTION_FIELD_INVALID',
      `Field ${field} cannot be corrected on a ${kind}`,
      'checklistCorrectionFieldInvalid',
      { fieldPath: change.fieldPath },
    );
  }
  return { fieldPath: change.fieldPath, kind, key, field, proposedValue: change.proposedValue };
}

function validateProposedValue(change: ParsedChange): void {
  const value = change.proposedValue;
  const invalid = (message: string) =>
    exceptionError(400, 'CORRECTION_VALUE_INVALID', message, 'checklistCorrectionValueInvalid', {
      fieldPath: change.fieldPath,
    });
  switch (change.field) {
    case 'state':
      if (!CHECKLIST_RESULT_STATES.includes(value as ChecklistResultState)) {
        throw invalid('Corrected state must be OK, PARTIAL or DOWN');
      }
      break;
    case 'critical':
      if (typeof value !== 'boolean') throw invalid('Corrected critical flag must be a boolean');
      break;
    case 'impactDegree':
      if (
        value !== null &&
        !CHECKLIST_IMPACT_DEGREES.includes(value as ChecklistImpactDegree)
      ) {
        throw invalid('Corrected impact degree is not a known value');
      }
      break;
    case 'note':
      if (value !== null && (typeof value !== 'string' || value.length > 2000)) {
        throw invalid('Corrected note must be text up to 2000 characters');
      }
      break;
    case 'downCount':
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
        throw invalid('Corrected down count must be a non-negative integer');
      }
      break;
    case 'value':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw invalid('Corrected reading value must be a number');
      }
      break;
    default:
      throw invalid('Unknown correction field');
  }
}

type EffectiveAnswers = ReturnType<typeof effectiveAnswers>;

function applyChanges(
  answers: EffectiveAnswers,
  changes: ParsedChange[],
): EffectiveAnswers {
  const itemResults = answers.itemResults.map((item) => ({ ...item }));
  const readings = answers.readings.map((reading) => ({ ...reading }));
  for (const change of changes) {
    const target =
      change.kind === 'item'
        ? itemResults.find((item) => item.itemKey === change.key)
        : readings.find((reading) => reading.readingKey === change.key);
    if (!target) {
      throw exceptionError(
        400,
        'CORRECTION_FIELD_INVALID',
        `Finding ${change.key} does not exist on this check`,
        'checklistCorrectionFieldInvalid',
        { fieldPath: change.fieldPath },
      );
    }
    const value =
      change.field === 'note' && typeof change.proposedValue === 'string'
        ? change.proposedValue.trim() || undefined
        : change.field === 'impactDegree' && change.proposedValue === null
          ? undefined
          : change.proposedValue;
    (target as unknown as Record<string, unknown>)[change.field] = value;
  }
  for (const reading of readings) {
    if (reading.allowedMin !== undefined && reading.allowedMax !== undefined) {
      reading.inRange =
        reading.value >= reading.allowedMin && reading.value <= reading.allowedMax;
    }
  }
  return { itemResults, readings };
}

function currentValueOf(
  answers: EffectiveAnswers,
  change: ParsedChange,
): unknown {
  const target =
    change.kind === 'item'
      ? answers.itemResults.find((item) => item.itemKey === change.key)
      : answers.readings.find((reading) => reading.readingKey === change.key);
  if (!target) {
    throw exceptionError(
      400,
      'CORRECTION_FIELD_INVALID',
      `Finding ${change.key} does not exist on this check`,
      'checklistCorrectionFieldInvalid',
      { fieldPath: change.fieldPath },
    );
  }
  return (target as unknown as Record<string, unknown>)[change.field] ?? null;
}

/** Same bands/note+impact validation as submission (FR-046 amended). */
function revalidateAnswers(
  submission: IChecklistSubmission,
  answers: EffectiveAnswers,
): void {
  const definition = CHECKLIST_TEMPLATES[submission.templateCode];
  const fail = (message: string, details: unknown) =>
    exceptionError(400, 'INCOMPLETE_CHECK', message, 'checklistIncomplete', details);
  for (const item of answers.itemResults) {
    if (item.quantity !== undefined && item.downCount !== undefined) {
      if (item.downCount > item.quantity) {
        throw fail(`downCount must be between 0 and ${item.quantity} for ${item.label}`, {
          itemKey: item.itemKey,
          field: 'downCount',
        });
      }
      const derived = rollupDerivedState(item.downCount, item.quantity);
      if (!isWorseOrEqualState(item.state, derived)) {
        throw fail(
          `State for ${item.label} cannot be better than the down-count implies (${derived})`,
          { itemKey: item.itemKey, field: 'state', derivedState: derived },
        );
      }
    }
    if ((item.state !== 'OK' || item.critical) && !item.note?.trim()) {
      throw fail(`A note is required for item ${item.label}`, {
        itemKey: item.itemKey,
        field: 'note',
      });
    }
    if (
      isCriticalFinding({ state: item.state, critical: item.critical }) &&
      !item.impactDegree
    ) {
      throw fail(`Impact degree is required for critical item ${item.label}`, {
        itemKey: item.itemKey,
        field: 'impactDegree',
      });
    }
  }
  for (const reading of answers.readings) {
    const readingDefinition = definition.readings.find(
      (entry) => entry.readingKey === reading.readingKey,
    );
    if (
      readingDefinition &&
      (reading.value < readingDefinition.bandMin ||
        reading.value > readingDefinition.bandMax)
    ) {
      throw fail(
        `${reading.label} must be between ${readingDefinition.bandMin} and ${readingDefinition.bandMax} ${reading.unit}`,
        { readingKey: reading.readingKey, field: 'value' },
      );
    }
    if ((!reading.inRange || reading.critical) && !reading.note?.trim()) {
      throw fail(`A note is required for reading ${reading.label}`, {
        readingKey: reading.readingKey,
        field: 'note',
      });
    }
    if (
      isCriticalFinding({ inRange: reading.inRange, critical: reading.critical }) &&
      !reading.impactDegree
    ) {
      throw fail(`Impact degree is required for critical reading ${reading.label}`, {
        readingKey: reading.readingKey,
        field: 'impactDegree',
      });
    }
  }
}

function serializeCorrection(
  correction: CorrectionDocument,
  submission?: SubmissionDocument | null,
) {
  return {
    id: correction._id.toString(),
    submissionId: correction.submissionId.toString(),
    submission: submission ? serializeSubmissionSummary(submission) : null,
    requestedById: correction.requestedBy.toString(),
    requestedByName: correction.requestedByName,
    requestedByNameAr: correction.requestedByNameAr ?? correction.requestedByName,
    requestedByRole: correction.requestedByRole,
    reason: correction.reason,
    changes: correction.changes.map((change) => ({
      fieldPath: change.fieldPath,
      currentValue: change.currentValue ?? null,
      proposedValue: change.proposedValue ?? null,
    })),
    status: correction.status,
    decidedByName: correction.decidedByName ?? null,
    decidedAt: correction.decidedAt ?? null,
    decisionReason: correction.decisionReason ?? null,
    appliedAt: correction.appliedAt ?? null,
    effects: correction.effects
      ? {
          autoClosedFaultIds: correction.effects.autoClosedFaultIds.map((id) =>
            id.toString(),
          ),
          createdFaultIds: correction.effects.createdFaultIds.map((id) =>
            id.toString(),
          ),
          annotatedFaultIds: correction.effects.annotatedFaultIds.map((id) =>
            id.toString(),
          ),
        }
      : null,
    createdAt: correction.createdAt,
  };
}

export async function requestCorrection(
  actor: ChecklistActor,
  submissionId: string,
  input: CreateCorrectionInput,
  now: Date = new Date(),
) {
  const changes = input.changes.map(parseChange);
  changes.forEach(validateProposedValue);
  const seen = new Set<string>();
  for (const change of changes) {
    if (seen.has(change.fieldPath)) {
      throw exceptionError(
        400,
        'CORRECTION_FIELD_INVALID',
        `Field ${change.fieldPath} appears twice in one correction`,
        'checklistCorrectionFieldInvalid',
        { fieldPath: change.fieldPath },
      );
    }
    seen.add(change.fieldPath);
  }

  const correction = await withTransaction(async (session) => {
    const submission = (await ChecklistSubmission.findById(
      submissionId,
    ).session(session)) as SubmissionDocument | null;
    if (!submission) {
      throw ApiError.notFound(
        'Checklist submission not found',
        'checklistSubmissionNotFound',
      );
    }
    if (submission.isVoided) {
      throw exceptionError(
        409,
        'SUBMISSION_VOIDED',
        'A voided check cannot be corrected; submit a replacement instead',
        'checklistSubmissionVoided',
      );
    }
    // Manager correction requests apply to emergency checks he performed
    // (FR-048); engineers may request for any team check.
    if (
      actor.role === 'MAINTENANCE_MANAGER' &&
      !(submission.emergency && submission.performerId.toString() === actor.id)
    ) {
      throw ApiError.forbidden(
        'Managers may only request corrections on emergency checks they performed',
        'checklistCorrectionForbidden',
      );
    }
    const before = effectiveAnswers(submission);
    const storedChanges = changes.map((change) => {
      const currentValue = currentValueOf(before, change);
      const proposed =
        change.field === 'note' && typeof change.proposedValue === 'string'
          ? change.proposedValue.trim() || null
          : change.proposedValue;
      if (JSON.stringify(currentValue ?? null) === JSON.stringify(proposed ?? null)) {
        throw exceptionError(
          400,
          'CORRECTION_NO_CHANGE',
          `Field ${change.fieldPath} already has the proposed value`,
          'checklistCorrectionNoChange',
          { fieldPath: change.fieldPath },
        );
      }
      return { fieldPath: change.fieldPath, currentValue, proposedValue: proposed };
    });
    revalidateAnswers(submission, applyChanges(before, changes));

    const pendingClash = await ChecklistCorrectionRequest.findOne({
      submissionId: submission._id,
      status: 'PENDING',
      'changes.fieldPath': { $in: changes.map((change) => change.fieldPath) },
    })
      .select('_id')
      .session(session);
    if (pendingClash) {
      throw exceptionError(
        409,
        'CORRECTION_PENDING_EXISTS',
        'A pending correction already covers one of these fields',
        'checklistCorrectionPendingExists',
      );
    }

    const [created] = await ChecklistCorrectionRequest.create(
      [
        {
          submissionId: submission._id,
          requestedBy: actor.id,
          requestedByName: actor.name,
          requestedByNameAr: actor.nameAr,
          requestedByRole: actor.role,
          reason: input.reason,
          changes: storedChanges,
          status: 'PENDING',
        },
      ],
      { session },
    );
    if (!created) throw new Error('Unable to create correction request');

    const recipients = await managerAndAdminIds(session, actor.id);
    await notify(
      recipients,
      {
        type: 'CHECKLIST_CORRECTION_REQUESTED',
        title: 'Checklist correction requested',
        message: `A correction was requested on check ${submission.number}`,
        titleKey: 'checklistCorrectionRequested',
        messageKey: 'checklistCorrectionRequestedMsg',
        params: { code: submission.number },
        relatedEntityType: 'ChecklistCorrectionRequest',
        relatedEntityId: created._id,
        linkUrl: `/checklist/history/${submission._id.toString()}`,
      },
      session,
    );
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_CORRECTION_REQUESTED',
        entityType: 'ChecklistCorrectionRequest',
        entityId: created._id,
        description: `Requested correction on check ${submission.number}: ${input.reason}`,
        descriptionKey: 'checklistCorrectionRequested',
        params: { code: submission.number },
        metadata: {
          submissionId: submission._id.toString(),
          fields: changes.map((change) => change.fieldPath),
        },
      },
      session,
    );
    return { correction: created as CorrectionDocument, submission };
  });
  return {
    correction: serializeCorrection(correction.correction, correction.submission),
  };
}

export async function listCorrections(query: ListCorrectionsQuery) {
  const { page, limit } = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (query.status) filter.status = query.status;
  if (query.submissionId) filter.submissionId = query.submissionId;
  const [documents, total] = await Promise.all([
    ChecklistCorrectionRequest.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ChecklistCorrectionRequest.countDocuments(filter),
  ]);
  const submissionIds = documents.map((doc) => doc.submissionId);
  const submissions = (await ChecklistSubmission.find({
    _id: { $in: submissionIds },
  })) as SubmissionDocument[];
  const byId = new Map(submissions.map((sub) => [sub._id.toString(), sub]));
  return paginate(
    documents.map((doc) =>
      serializeCorrection(
        doc as CorrectionDocument,
        byId.get(doc.submissionId.toString()) ?? null,
      ),
    ),
    page,
    limit,
    total,
  );
}

interface FindingCriticality {
  key: string;
  kind: 'item' | 'reading';
  critical: boolean;
  faultReportId?: Types.ObjectId;
}

function findingCriticality(answers: EffectiveAnswers): FindingCriticality[] {
  return [
    ...answers.itemResults.map((item) => ({
      key: item.itemKey,
      kind: 'item' as const,
      critical: isCriticalFinding({ state: item.state, critical: item.critical }),
      faultReportId: item.faultReportId,
    })),
    ...answers.readings.map((reading) => ({
      key: reading.readingKey,
      kind: 'reading' as const,
      critical: isCriticalFinding({
        inRange: reading.inRange,
        critical: reading.critical,
      }),
      faultReportId: reading.faultReportId,
    })),
  ];
}

/**
 * Ticket effects when criticality is removed (correction approval or
 * void): the creating finding auto-closes its ticket created-in-error;
 * an occurrence-only finding annotates the fault instead (FR-046).
 */
async function removeCriticalityEffects(
  session: ClientSession,
  submission: SubmissionDocument,
  actor: ChecklistActor,
  now: Date,
  removed: FindingCriticality[],
  correctionId?: Types.ObjectId,
): Promise<{ autoClosed: Types.ObjectId[]; annotated: Types.ObjectId[] }> {
  const autoClosed: Types.ObjectId[] = [];
  const annotated: Types.ObjectId[] = [];
  for (const finding of removed) {
    if (!finding.faultReportId) continue;
    const fault = (await FaultReport.findById(finding.faultReportId).session(
      session,
    )) as FaultDocument | null;
    if (!fault || fault.createdInError) continue;
    const isCreatingFinding =
      fault.checklistSubmissionId?.toString() === submission._id.toString() &&
      fault.occurrences[0]?.checklistSubmissionId?.toString() ===
        submission._id.toString();
    if (isCreatingFinding) {
      const closed = await autoCloseFaultCreatedInError(
        session,
        fault,
        actor,
        now,
        correctionId,
      );
      if (closed) {
        autoClosed.push(fault._id);
        continue;
      }
      // COMPLETED/closed tickets are left for the manager (FR-046).
      annotated.push(fault._id);
    } else {
      await annotateFaultOccurrenceRemoved(
        session,
        fault,
        actor,
        now,
        `Occurrence from check ${submission.number} no longer stands (corrected or voided)`,
      );
      annotated.push(fault._id);
    }
  }
  return { autoClosed, annotated };
}

export async function decideCorrection(
  actor: ChecklistActor,
  correctionId: string,
  decision: 'APPROVED' | 'REJECTED',
  reason: string | undefined,
  now: Date = new Date(),
) {
  const result = await withTransaction(async (session) => {
    const correction = (await ChecklistCorrectionRequest.findById(
      correctionId,
    ).session(session)) as CorrectionDocument | null;
    if (!correction) {
      throw ApiError.notFound(
        'Correction request not found',
        'checklistCorrectionNotFound',
      );
    }
    if (correction.status !== 'PENDING') {
      throw exceptionError(
        409,
        'CORRECTION_ALREADY_DECIDED',
        'This correction was already decided',
        'checklistCorrectionAlreadyDecided',
      );
    }
    if (correction.requestedBy.toString() === actor.id) {
      throw ApiError.forbidden(
        'The correction decider cannot be the requester',
        'checklistCorrectionDeciderIsRequester',
      );
    }
    const submission = (await ChecklistSubmission.findById(
      correction.submissionId,
    ).session(session)) as SubmissionDocument | null;
    if (!submission) {
      throw ApiError.notFound(
        'Checklist submission not found',
        'checklistSubmissionNotFound',
      );
    }

    correction.status = decision;
    correction.decidedBy = new Types.ObjectId(actor.id);
    correction.decidedByName = actor.nameAr ?? actor.name;
    correction.decidedAt = now;
    correction.decisionReason = reason;

    if (decision === 'APPROVED') {
      if (submission.isVoided) {
        throw exceptionError(
          409,
          'SUBMISSION_VOIDED',
          'A voided check cannot be corrected',
          'checklistSubmissionVoided',
        );
      }
      const changes = correction.changes.map((change) =>
        parseChange({
          fieldPath: change.fieldPath,
          proposedValue: change.proposedValue,
        }),
      );
      const before = effectiveAnswers(submission);
      const after = applyChanges(before, changes);
      revalidateAnswers(submission, after);

      for (const change of changes) {
        submission.corrections.push({
          correctionId: correction._id,
          fieldPath: change.fieldPath,
          originalValue: currentValueOf(before, change),
          correctedValue:
            change.field === 'note' &&
            typeof change.proposedValue === 'string'
              ? change.proposedValue.trim() || null
              : change.proposedValue,
          approvedBy: new Types.ObjectId(actor.id),
          at: now,
        });
      }
      submission.overallState = deriveOverallState(
        after.itemResults.map((item) => item.state),
        after.readings.map((reading) => reading.inRange),
      );
      await submission.save({ session });

      const beforeCritical = new Map(
        findingCriticality(before).map((finding) => [
          `${finding.kind}:${finding.key}`,
          finding,
        ]),
      );
      const afterCritical = findingCriticality(after);
      const removed = afterCritical.filter((finding) => {
        const prior = beforeCritical.get(`${finding.kind}:${finding.key}`);
        return prior?.critical && !finding.critical;
      }).map((finding) => beforeCritical.get(`${finding.kind}:${finding.key}`) as FindingCriticality);
      const added = afterCritical.filter((finding) => {
        const prior = beforeCritical.get(`${finding.kind}:${finding.key}`);
        return !prior?.critical && finding.critical;
      });

      const { autoClosed, annotated } = await removeCriticalityEffects(
        session,
        submission,
        actor,
        now,
        removed,
        correction._id,
      );

      let createdFaultIds: Types.ObjectId[] = [];
      if (added.length > 0) {
        const raised = await raiseFaultsDetailed(session, submission, actor, now, {
          source: 'CORRECTION',
          onlyItemKeys: new Set(
            added.filter((f) => f.kind === 'item').map((f) => f.key),
          ),
          onlyReadingKeys: new Set(
            added.filter((f) => f.kind === 'reading').map((f) => f.key),
          ),
          answers: after,
        });
        createdFaultIds = raised.createdFaultIds;
      }

      correction.appliedAt = now;
      correction.effects = {
        autoClosedFaultIds: autoClosed,
        createdFaultIds,
        annotatedFaultIds: annotated,
      };
    }

    await correction.save({ session });

    if (correction.requestedBy.toString() !== actor.id) {
      await notify(
        [correction.requestedBy],
        {
          type:
            decision === 'APPROVED'
              ? 'CHECKLIST_CORRECTION_APPROVED'
              : 'CHECKLIST_CORRECTION_REJECTED',
          title: `Correction ${decision.toLowerCase()} on check ${submission.number}`,
          message:
            decision === 'APPROVED'
              ? `Your correction on check ${submission.number} was approved and applied`
              : `Your correction on check ${submission.number} was rejected: ${reason ?? ''}`,
          titleKey:
            decision === 'APPROVED'
              ? 'checklistCorrectionApproved'
              : 'checklistCorrectionRejected',
          messageKey:
            decision === 'APPROVED'
              ? 'checklistCorrectionApprovedMsg'
              : 'checklistCorrectionRejectedMsg',
          params: { code: submission.number },
          relatedEntityType: 'ChecklistCorrectionRequest',
          relatedEntityId: correction._id,
          linkUrl: `/checklist/history/${submission._id.toString()}`,
        },
        session,
      );
    }
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action:
          decision === 'APPROVED'
            ? 'CHECKLIST_CORRECTION_APPROVED'
            : 'CHECKLIST_CORRECTION_REJECTED',
        entityType: 'ChecklistCorrectionRequest',
        entityId: correction._id,
        description: `${decision === 'APPROVED' ? 'Approved' : 'Rejected'} correction on check ${submission.number}${reason ? `: ${reason}` : ''}`,
        descriptionKey:
          decision === 'APPROVED'
            ? 'checklistCorrectionApproved'
            : 'checklistCorrectionRejected',
        params: { code: submission.number },
        metadata: {
          submissionId: submission._id.toString(),
          fields: correction.changes.map((change) => change.fieldPath),
          effects: correction.effects
            ? {
                autoClosed: correction.effects.autoClosedFaultIds.length,
                created: correction.effects.createdFaultIds.length,
                annotated: correction.effects.annotatedFaultIds.length,
              }
            : undefined,
        },
      },
      session,
    );
    return { correction, submission };
  });
  return {
    correction: serializeCorrection(result.correction, result.submission),
    submission: serializeSubmission(result.submission, actor.role),
  };
}

// ---------------------------------------------------------------------------
// Void-and-replace (T042, FR-046)
// ---------------------------------------------------------------------------

export async function voidSubmission(
  actor: ChecklistActor,
  submissionId: string,
  reason: string,
  now: Date = new Date(),
) {
  const submission = await withTransaction(async (session) => {
    const found = (await ChecklistSubmission.findById(submissionId).session(
      session,
    )) as SubmissionDocument | null;
    if (!found) {
      throw ApiError.notFound(
        'Checklist submission not found',
        'checklistSubmissionNotFound',
      );
    }
    if (found.isVoided) {
      throw exceptionError(
        409,
        'SUBMISSION_ALREADY_VOIDED',
        'This check is already voided',
        'checklistSubmissionAlreadyVoided',
      );
    }
    const critical = findingCriticality(effectiveAnswers(found)).filter(
      (finding) => finding.critical,
    );
    found.isVoided = true;
    found.voided = {
      byId: new Types.ObjectId(actor.id),
      byName: actor.nameAr ?? actor.name,
      at: now,
      reason,
    };
    await found.save({ session });

    const { autoClosed, annotated } = await removeCriticalityEffects(
      session,
      found,
      actor,
      now,
      critical,
    );

    // Pending corrections on a voided check can no longer apply.
    const pending = await ChecklistCorrectionRequest.find({
      submissionId: found._id,
      status: 'PENDING',
    }).session(session);
    for (const correction of pending) {
      correction.status = 'REJECTED';
      correction.decidedBy = new Types.ObjectId(actor.id);
      correction.decidedByName = actor.nameAr ?? actor.name;
      correction.decidedAt = now;
      correction.decisionReason = 'Submission voided';
      await correction.save({ session });
    }

    const recipients = await managerAndAdminIds(session, actor.id);
    if (found.performerId.toString() !== actor.id) {
      recipients.push(found.performerId);
    }
    await notify(
      recipients,
      {
        type: 'CHECKLIST_SUBMISSION_VOIDED',
        title: 'Checklist check voided',
        message: `Check ${found.number} was voided: ${reason}. The slot is free for a replacement.`,
        titleKey: 'checklistSubmissionVoided',
        messageKey: 'checklistSubmissionVoidedMsg',
        params: { code: found.number },
        relatedEntityType: 'ChecklistSubmission',
        relatedEntityId: found._id,
        linkUrl: `/checklist/history/${found._id.toString()}`,
      },
      session,
    );
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_SUBMISSION_VOIDED',
        entityType: 'ChecklistSubmission',
        entityId: found._id,
        description: `Voided check ${found.number}: ${reason}`,
        descriptionKey: 'checklistSubmissionVoided',
        params: { code: found.number },
        metadata: {
          reason,
          autoClosedFaults: autoClosed.length,
          annotatedFaults: annotated.length,
          pendingCorrectionsRejected: pending.length,
          pastCutoff: isPastLateCutoff(found.serviceDate, now),
        },
      },
      session,
    );
    return found;
  });
  return { submission: serializeSubmission(submission, actor.role) };
}

// ---------------------------------------------------------------------------
// Amendments (T043, FR-020/FR-052)
// ---------------------------------------------------------------------------

export async function addAmendment(
  actor: ChecklistActor,
  submissionId: string,
  input: CreateAmendmentInput,
  now: Date = new Date(),
) {
  const submission = await withTransaction(async (session) => {
    const found = (await ChecklistSubmission.findById(submissionId).session(
      session,
    )) as SubmissionDocument | null;
    if (!found) {
      throw ApiError.notFound(
        'Checklist submission not found',
        'checklistSubmissionNotFound',
      );
    }
    let raisedFaultReportId: Types.ObjectId | undefined;
    if (input.raiseFault) {
      const fault = await raiseFaultFromAmendment(
        session,
        found,
        actor,
        input.raiseFault,
        now,
      );
      raisedFaultReportId = fault._id;
    }
    found.amendments.push({
      authorId: new Types.ObjectId(actor.id),
      authorName: actor.name,
      authorNameAr: actor.nameAr,
      authorRole: actor.role,
      at: now,
      text: input.text,
      raisedFaultReportId,
      reportAnnotation: input.reportAnnotation
        ? {
            text: input.reportAnnotation.text,
            appliesTo: input.reportAnnotation.appliesTo,
            periodKey:
              input.reportAnnotation.appliesTo === 'DAILY'
                ? found.serviceDate
                : weekStartSaturday(found.serviceDate),
          }
        : undefined,
    });
    await found.save({ session });
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_AMENDMENT_CREATED',
        entityType: 'ChecklistSubmission',
        entityId: found._id,
        description: `Amendment on check ${found.number}: ${input.text}`,
        descriptionKey: 'checklistAmendmentCreated',
        params: { code: found.number },
        metadata: {
          raisedFaultReportId: raisedFaultReportId?.toString(),
          reportAnnotation: input.reportAnnotation
            ? {
                appliesTo: input.reportAnnotation.appliesTo,
                periodKey:
                  input.reportAnnotation.appliesTo === 'DAILY'
                    ? found.serviceDate
                    : weekStartSaturday(found.serviceDate),
              }
            : undefined,
        },
      },
      session,
    );
    return found;
  });
  return { submission: serializeSubmission(submission, actor.role) };
}

// ---------------------------------------------------------------------------
// Overdue acknowledgement (T044, FR-050)
// ---------------------------------------------------------------------------

export async function acknowledgeOverdue(
  actor: ChecklistActor,
  input: AcknowledgeOverdueInput,
  now: Date = new Date(),
) {
  const overdue = await computeOverdueSlots(now, Number.MAX_SAFE_INTEGER);
  const targets = overdue.slots.filter((slot) => {
    if (input.date) return slot.serviceDate === input.date;
    return (
      slot.areaCode === input.areaCode &&
      slot.templateCode === input.templateCode &&
      slot.serviceDate === input.serviceDate &&
      slot.shift === input.shift
    );
  });
  if (targets.length === 0) {
    throw exceptionError(
      409,
      'SLOT_NOT_OVERDUE',
      'No unacknowledged overdue slot fits this acknowledgement',
      'checklistSlotNotOverdue',
    );
  }
  await withTransaction(async (session) => {
    for (const slot of targets) {
      await ChecklistOverdueAcknowledgement.updateOne(
        {
          areaCode: slot.areaCode,
          templateCode: slot.templateCode,
          serviceDate: slot.serviceDate,
          shift: slot.shift,
        },
        {
          $setOnInsert: {
            areaCode: slot.areaCode,
            templateCode: slot.templateCode,
            serviceDate: slot.serviceDate,
            shift: slot.shift,
            ackedBy: actor.id,
            ackedByName: actor.nameAr ?? actor.name,
            ackedByRole: actor.role,
            ackedAt: now,
          },
        },
        { upsert: true, session },
      );
    }
    const first = targets[0] as (typeof targets)[number];
    const anchor = await ChecklistOverdueAcknowledgement.findOne({
      areaCode: first.areaCode,
      templateCode: first.templateCode,
      serviceDate: first.serviceDate,
      shift: first.shift,
    })
      .select('_id')
      .session(session);
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_OVERDUE_ACKNOWLEDGED',
        entityType: 'ChecklistOverdueAcknowledgement',
        entityId: anchor?._id as Types.ObjectId,
        description: `Acknowledged ${targets.length} overdue checklist slot(s)${input.date ? ` for ${input.date}` : ''}`,
        descriptionKey: 'checklistOverdueAcknowledged',
        params: { count: targets.length },
        metadata: {
          date: input.date ?? input.serviceDate,
          slots: targets.map(
            (slot) => `${slot.serviceDate}|${slot.templateCode}|${slot.shift}`,
          ),
        },
      },
      session,
    );
    return true;
  });
  const remaining = await computeOverdueSlots(now);
  return { acknowledged: targets.length, overdue: remaining };
}
