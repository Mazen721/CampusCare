import type { ClientSession, Types } from 'mongoose';
import {
  CHECKLIST_TEMPLATE_LABELS,
  type ChecklistAreaCode,
  type ChecklistExpectedState,
  type ChecklistResultState,
  type ChecklistShift,
  type ChecklistTemplateCode,
  type Role,
} from '../../config/constants';
import { logActivity } from '../../shared/services/activityLog.service';
import { notify } from '../../shared/services/notification.service';
import { User } from '../auth/user.model';
import { computeOverdueSlots } from './overdue';
import { nextNumber } from '../../shared/services/counter.service';
import { ApiError } from '../../shared/utils/ApiError';
import {
  cairoDateString,
  hasShiftEnded,
  hasShiftStarted,
  isLateInspection,
  isPastLateCutoff,
  lateCutoff,
  shiftWindow,
} from '../../shared/utils/cairoTime';
import { paginate, parsePagination } from '../../shared/utils/paginate';
import { withTransaction } from '../../shared/utils/withTransaction';
import { ChecklistArea } from './area.model';
import {
  evaluateFaultAgeNotifications,
  linkedFaultSummaries,
  raiseFaultsForSubmission,
} from './fault.service';
import type { ChecklistActor } from './checklist.service';
import { ChecklistDevice } from './device.model';
import { ChecklistExcusedSlot } from './excused-slot.model';
import {
  ChecklistSubmission,
  type IChecklistItemResult,
  type IChecklistReadingResult,
  type IChecklistSubmission,
} from './submission.model';
import {
  CHECKLIST_TEMPLATES,
  deriveOverallState,
  isCriticalFinding,
  isWorseOrEqualState,
  mergeTemplate,
  rollupDerivedState,
  type MergedTemplate,
} from './templates';
import type {
  CreateSubmissionInput,
  ListSubmissionsQuery,
  TodayBoardQuery,
} from './checklist.validation';

/**
 * Phase 3 checklist service (spec 003 T019–T024): template reads, locked
 * submission with exact-set/stale/duplicate/idempotency semantics, the
 * derived 5-slot today board, and team history/detail with role stripping.
 * Phase 4 (T030) fills the critical-finding hook inside the same
 * transaction: every critical finding creates/appends its fault report
 * and manager-queue ticket atomically with the submission (FR-022).
 */

type SubmissionDocument = IChecklistSubmission & { _id: Types.ObjectId };

export {
  EXPECTED_DAILY_SLOTS,
  isExpectedSlot,
  slotKey,
  type ExpectedSlotIdentity,
} from './slots';
import {
  EXPECTED_DAILY_SLOTS,
  isExpectedSlot,
  slotKey,
  type ExpectedSlotIdentity,
} from './slots';

// ---------------------------------------------------------------------------
// Serialization (field-by-field; amendments/correction originals stripped
// for engineers on every payload, FR-048)
// ---------------------------------------------------------------------------

function serializeItemResult(item: IChecklistItemResult) {
  return {
    itemKey: item.itemKey,
    kind: item.kind,
    deviceId: item.deviceId ? item.deviceId.toString() : null,
    label: item.label,
    labelAr: item.labelAr,
    state: item.state,
    note: item.note ?? null,
    quantity: item.quantity ?? null,
    downCount: item.downCount ?? null,
    critical: item.critical,
    isCriticalFinding: isCriticalFinding({ state: item.state, critical: item.critical }),
    impactDegree: item.impactDegree ?? null,
    faultReportId: item.faultReportId ? item.faultReportId.toString() : null,
  };
}

function serializeReadingResult(reading: IChecklistReadingResult) {
  return {
    readingKey: reading.readingKey,
    label: reading.label,
    labelAr: reading.labelAr,
    value: reading.value,
    unit: reading.unit,
    allowedMin: reading.allowedMin ?? null,
    allowedMax: reading.allowedMax ?? null,
    inRange: reading.inRange,
    note: reading.note ?? null,
    critical: reading.critical,
    isCriticalFinding: isCriticalFinding({ inRange: reading.inRange, critical: reading.critical }),
    impactDegree: reading.impactDegree ?? null,
    faultReportId: reading.faultReportId ? reading.faultReportId.toString() : null,
  };
}

/**
 * Applies approved correction overlays for reporting/display (FR-046):
 * originals stay stored untouched; reads see corrected values. Field
 * paths follow the data-model amendment (item:<key>.<field> /
 * reading:<key>.<field>).
 */
export function effectiveAnswers(submission: IChecklistSubmission): {
  itemResults: IChecklistItemResult[];
  readings: IChecklistReadingResult[];
} {
  // Mongoose subdocuments do not spread into plain fields; toObject first.
  const plain = <T,>(value: T): T =>
    typeof (value as { toObject?: unknown })?.toObject === 'function'
      ? ((value as { toObject: () => T }).toObject())
      : { ...value };
  const itemResults = submission.itemResults.map((item) => plain(item));
  const readings = submission.readings.map((reading) => plain(reading));
  for (const correction of submission.corrections) {
    const match = /^(item|reading):(.+)\.(\w+)$/.exec(correction.fieldPath);
    if (!match) continue;
    const [, kind, key, field] = match;
    const target =
      kind === 'item'
        ? itemResults.find((item) => item.itemKey === key)
        : readings.find((reading) => reading.readingKey === key);
    if (target && field) {
      (target as unknown as Record<string, unknown>)[field] = correction.correctedValue;
    }
  }
  // Reading in-range follows the corrected value.
  for (const reading of readings) {
    if (reading.allowedMin !== undefined && reading.allowedMax !== undefined) {
      reading.inRange =
        reading.value >= reading.allowedMin && reading.value <= reading.allowedMax;
    }
  }
  return { itemResults, readings };
}

export function criticalCount(submission: IChecklistSubmission): number {
  const effective = effectiveAnswers(submission);
  const items = effective.itemResults.filter((item) =>
    isCriticalFinding({ state: item.state, critical: item.critical }),
  ).length;
  const readings = effective.readings.filter((reading) =>
    isCriticalFinding({ inRange: reading.inRange, critical: reading.critical }),
  ).length;
  return items + readings;
}

export function serializeSubmissionSummary(submission: SubmissionDocument) {
  return {
    id: submission._id.toString(),
    number: submission.number,
    areaCode: submission.areaCode,
    templateCode: submission.templateCode,
    templateLabel: CHECKLIST_TEMPLATE_LABELS[submission.templateCode].en,
    templateLabelAr: CHECKLIST_TEMPLATE_LABELS[submission.templateCode].ar,
    serviceDate: submission.serviceDate,
    shift: submission.shift,
    performerId: submission.performerId.toString(),
    performerName: submission.performerName,
    performerNameAr: submission.performerNameAr,
    performerRole: submission.performerRole,
    emergency: submission.emergency,
    inspectedAt: submission.inspectedAt,
    submittedAt: submission.submittedAt,
    late: submission.late,
    submittedLate: submission.submittedLate,
    overallState: submission.overallState,
    criticalCount: criticalCount(submission),
    seeded: submission.seeded,
    voided: submission.voided
      ? {
          byName: submission.voided.byName,
          at: submission.voided.at,
          reason: submission.voided.reason,
        }
      : null,
    hasCorrections: submission.corrections.length > 0,
    voidReplacement: Boolean(submission.voidExceptionOf),
  };
}

export function serializeSubmission(
  submission: SubmissionDocument,
  viewerRole: Role,
) {
  const canSeeAmendments = viewerRole === 'MAINTENANCE_MANAGER' || viewerRole === 'SUPER_ADMIN';
  return {
    ...serializeSubmissionSummary(submission),
    templateVersion: submission.templateVersion,
    emergencyReason: submission.emergencyReason ?? null,
    overallNote: submission.overallNote ?? null,
    notesActions: submission.notesActions ?? null,
    affectedServices: submission.affectedServices ?? null,
    affectedUsers: submission.affectedUsers ?? null,
    actionsTakenKinds: submission.actionsTakenKinds ?? [],
    itemResults: effectiveAnswers(submission).itemResults.map(serializeItemResult),
    readings: effectiveAnswers(submission).readings.map(serializeReadingResult),
    voidExceptionOf: submission.voidExceptionOf
      ? submission.voidExceptionOf.toString()
      : null,
    corrections: submission.corrections.map((correction) => ({
      fieldPath: correction.fieldPath,
      // Originals are manager/admin-only (FR-048 amendment).
      ...(canSeeAmendments ? { originalValue: correction.originalValue } : {}),
      correctedValue: correction.correctedValue,
      at: correction.at,
    })),
    ...(canSeeAmendments
      ? {
          amendments: submission.amendments.map((amendment) => ({
            authorName: amendment.authorName,
            authorNameAr: amendment.authorNameAr ?? amendment.authorName,
            authorRole: amendment.authorRole,
            at: amendment.at,
            text: amendment.text,
            raisedFaultReportId: amendment.raisedFaultReportId
              ? amendment.raisedFaultReportId.toString()
              : null,
            reportAnnotation: amendment.reportAnnotation ?? null,
          })),
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Template read
// ---------------------------------------------------------------------------

async function loadMergedTemplate(
  code: ChecklistTemplateCode,
  session?: ClientSession,
): Promise<MergedTemplate> {
  const definition = CHECKLIST_TEMPLATES[code];
  const devices = await ChecklistDevice.find({
    areaCode: definition.areaCode,
    isActive: true,
  })
    .sort({ sortOrder: 1, name: 1 })
    .session(session ?? null);
  return mergeTemplate(code, devices);
}

export async function getTemplate(code: ChecklistTemplateCode) {
  const template = await loadMergedTemplate(code);
  return { template };
}

// ---------------------------------------------------------------------------
// Submission
// ---------------------------------------------------------------------------

function checklistError(
  status: number,
  code: string,
  message: string,
  messageKey: string,
  params?: Record<string, string | number>,
  details?: unknown,
): ApiError {
  return new ApiError(status, code, message, messageKey, params, details);
}

function incompleteCheck(message: string, details: unknown): ApiError {
  return checklistError(400, 'INCOMPLETE_CHECK', message, 'checklistIncomplete', undefined, details);
}

interface ValidatedAnswers {
  itemResults: IChecklistItemResult[];
  readings: IChecklistReadingResult[];
  overallState: ChecklistResultState;
}

function exactSetProblems(
  expectedKeys: string[],
  submittedKeys: string[],
): { missing: string[]; extra: string[]; duplicated: string[] } {
  const expected = new Set(expectedKeys);
  const seen = new Set<string>();
  const duplicated: string[] = [];
  const extra: string[] = [];
  for (const key of submittedKeys) {
    if (seen.has(key)) duplicated.push(key);
    seen.add(key);
    if (!expected.has(key)) extra.push(key);
  }
  const missing = expectedKeys.filter((key) => !seen.has(key));
  return { missing, extra, duplicated };
}

function validateAnswers(
  template: MergedTemplate,
  input: CreateSubmissionInput,
): ValidatedAnswers {
  const deviceByKey = new Map(template.deviceItems.map((item) => [item.itemKey, item]));
  const facilityByKey = new Map(template.facilityItems.map((item) => [item.itemKey, item]));
  const expectedItemKeys = [...deviceByKey.keys(), ...facilityByKey.keys()];
  const itemProblems = exactSetProblems(
    expectedItemKeys,
    input.itemResults.map((item) => item.itemKey),
  );
  const readingByKey = new Map(template.readings.map((reading) => [reading.readingKey, reading]));
  const readingProblems = exactSetProblems(
    [...readingByKey.keys()],
    input.readings.map((reading) => reading.readingKey),
  );
  if (
    itemProblems.missing.length + itemProblems.extra.length + itemProblems.duplicated.length > 0 ||
    readingProblems.missing.length + readingProblems.extra.length + readingProblems.duplicated.length > 0
  ) {
    throw incompleteCheck('Check answers do not match the template exactly', {
      items: itemProblems,
      readings: readingProblems,
    });
  }

  const itemResults: IChecklistItemResult[] = input.itemResults.map((answer) => {
    const device = deviceByKey.get(answer.itemKey);
    const facility = facilityByKey.get(answer.itemKey);
    const label = device?.label ?? facility?.label ?? answer.itemKey;
    const labelAr = device?.labelAr ?? facility?.labelAr ?? answer.itemKey;

    let quantity: number | undefined;
    let downCount: number | undefined;
    if (device?.granularity === 'ROLLUP') {
      quantity = device.quantity;
      if (answer.downCount === undefined) {
        throw incompleteCheck(`downCount is required for roll-up item ${label}`, {
          itemKey: answer.itemKey,
          field: 'downCount',
        });
      }
      downCount = answer.downCount;
      if (downCount < 0 || downCount > quantity) {
        throw incompleteCheck(`downCount must be between 0 and ${quantity} for ${label}`, {
          itemKey: answer.itemKey,
          field: 'downCount',
        });
      }
      // Engineer may mark worse than the derived state, never better (FR-060).
      const derived = rollupDerivedState(downCount, quantity);
      if (!isWorseOrEqualState(answer.state, derived)) {
        throw incompleteCheck(
          `State for ${label} cannot be better than the down-count implies (${derived})`,
          { itemKey: answer.itemKey, field: 'state', derivedState: derived },
        );
      }
    } else if (answer.downCount !== undefined && answer.downCount !== 0) {
      throw incompleteCheck(`downCount does not apply to item ${label}`, {
        itemKey: answer.itemKey,
        field: 'downCount',
      });
    }

    const critical = answer.critical === true;
    const findingIsCritical = isCriticalFinding({ state: answer.state, critical });
    if ((answer.state !== 'OK' || critical) && !answer.note?.trim()) {
      throw incompleteCheck(`A note is required for item ${label}`, {
        itemKey: answer.itemKey,
        field: 'note',
      });
    }
    if (findingIsCritical && !answer.impactDegree) {
      throw incompleteCheck(`Impact degree is required for critical item ${label}`, {
        itemKey: answer.itemKey,
        field: 'impactDegree',
      });
    }

    return {
      itemKey: answer.itemKey,
      kind: device ? 'DEVICE' : 'FACILITY',
      ...(device ? { deviceId: device.deviceId as unknown as Types.ObjectId } : {}),
      label,
      labelAr,
      state: answer.state,
      note: answer.note?.trim() || undefined,
      quantity,
      downCount,
      critical,
      impactDegree: answer.impactDegree,
    };
  });

  const readings: IChecklistReadingResult[] = input.readings.map((answer) => {
    const definition = readingByKey.get(answer.readingKey);
    if (!definition) {
      throw incompleteCheck(`Unknown reading ${answer.readingKey}`, {
        readingKey: answer.readingKey,
      });
    }
    if (!Number.isFinite(answer.value) || answer.value < definition.bandMin || answer.value > definition.bandMax) {
      throw incompleteCheck(
        `${definition.label} must be between ${definition.bandMin} and ${definition.bandMax} ${definition.unit}`,
        { readingKey: answer.readingKey, field: 'value', bandMin: definition.bandMin, bandMax: definition.bandMax },
      );
    }
    const inRange =
      definition.allowedMin === undefined ||
      definition.allowedMax === undefined ||
      (answer.value >= definition.allowedMin && answer.value <= definition.allowedMax);
    const critical = answer.critical === true;
    if ((!inRange || critical) && !answer.note?.trim()) {
      throw incompleteCheck(`A note is required for reading ${definition.label}`, {
        readingKey: answer.readingKey,
        field: 'note',
      });
    }
    if (isCriticalFinding({ inRange, critical }) && !answer.impactDegree) {
      throw incompleteCheck(`Impact degree is required for critical reading ${definition.label}`, {
        readingKey: answer.readingKey,
        field: 'impactDegree',
      });
    }
    return {
      readingKey: answer.readingKey,
      label: definition.label,
      labelAr: definition.labelAr,
      value: answer.value,
      unit: definition.unit,
      allowedMin: definition.allowedMin,
      allowedMax: definition.allowedMax,
      inRange,
      note: answer.note?.trim() || undefined,
      critical,
      impactDegree: answer.impactDegree,
    };
  });

  return {
    itemResults,
    readings,
    overallState: deriveOverallState(
      itemResults.map((item) => item.state),
      readings.map((reading) => reading.inRange),
    ),
  };
}

function payloadFingerprint(input: CreateSubmissionInput): string {
  return JSON.stringify({
    areaCode: input.areaCode,
    templateCode: input.templateCode,
    serviceDate: input.serviceDate,
    shift: input.shift,
    inspectedAt: new Date(input.inspectedAt).toISOString(),
    itemResults: input.itemResults
      .map((item) => ({
        itemKey: item.itemKey,
        state: item.state,
        note: item.note?.trim() || undefined,
        downCount: item.downCount,
        critical: item.critical === true,
        impactDegree: item.impactDegree,
      }))
      .sort((a, b) => a.itemKey.localeCompare(b.itemKey)),
    readings: input.readings
      .map((reading) => ({
        readingKey: reading.readingKey,
        value: reading.value,
        note: reading.note?.trim() || undefined,
        critical: reading.critical === true,
        impactDegree: reading.impactDegree,
      }))
      .sort((a, b) => a.readingKey.localeCompare(b.readingKey)),
    overallNote: input.overallNote ?? null,
    notesActions: input.notesActions ?? null,
  });
}

function storedPayloadFingerprint(submission: IChecklistSubmission): string {
  return JSON.stringify({
    areaCode: submission.areaCode,
    templateCode: submission.templateCode,
    serviceDate: submission.serviceDate,
    shift: submission.shift,
    inspectedAt: new Date(submission.inspectedAt).toISOString(),
    itemResults: submission.itemResults
      .map((item) => ({
        itemKey: item.itemKey,
        state: item.state,
        note: item.note,
        downCount: item.downCount,
        critical: item.critical,
        impactDegree: item.impactDegree,
      }))
      .sort((a, b) => a.itemKey.localeCompare(b.itemKey)),
    readings: submission.readings
      .map((reading) => ({
        readingKey: reading.readingKey,
        value: reading.value,
        note: reading.note,
        critical: reading.critical,
        impactDegree: reading.impactDegree,
      }))
      .sort((a, b) => a.readingKey.localeCompare(b.readingKey)),
    overallNote: submission.overallNote ?? null,
    notesActions: submission.notesActions ?? null,
  });
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}

function duplicateCheckError(winner: SubmissionDocument): ApiError {
  return checklistError(
    409,
    'DUPLICATE_CHECK',
    `This check was already performed by ${winner.performerName}`,
    'checklistDuplicate',
    { name: winner.performerNameAr || winner.performerName },
    {
      submissionId: winner._id.toString(),
      number: winner.number,
      performerName: winner.performerName,
      performerNameAr: winner.performerNameAr,
      submittedAt: winner.submittedAt,
    },
  );
}

/**
 * Phase 4 fault hook (T030): runs inside the submission transaction and
 * creates/appends a fault report + queue ticket per critical finding.
 */
async function runCriticalFaultHook(
  session: ClientSession,
  submission: SubmissionDocument,
  actor: ChecklistActor,
  now: Date,
): Promise<string[]> {
  return raiseFaultsForSubmission(session, submission, actor, now);
}

/**
 * Concurrent critical submissions for the same device (different slots)
 * race on the openFaultKey partial unique index: the loser retries the
 * whole transaction and then appends an occurrence to the winner's fault
 * instead of failing the check (FR-047 concurrency).
 */
function isOpenFaultRaceError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as {
    code?: unknown;
    keyPattern?: Record<string, unknown>;
    message?: string;
  };
  if (candidate.code === 112) return true; // WriteConflict
  if (candidate.code !== 11000) return false;
  return (
    candidate.keyPattern?.openFaultKey !== undefined ||
    (candidate.message?.includes('openFaultKey') ?? false)
  );
}

export interface SubmitCheckResult {
  status: 200 | 201;
  body: {
    submission: ReturnType<typeof serializeSubmission>;
    ownSubmission: boolean;
    payloadDiffers: boolean;
    faultNumbers: string[];
  };
}

export interface SubmitCheckOptions {
  /** Manager emergency submission (FR-043): reason mandatory, stamped. */
  emergencyReason?: string;
}

export async function submitCheck(
  actor: ChecklistActor,
  input: CreateSubmissionInput,
  now: Date = new Date(),
  options: SubmitCheckOptions = {},
): Promise<SubmitCheckResult> {
  const emergency = options.emergencyReason !== undefined;
  const slot: ExpectedSlotIdentity = {
    areaCode: input.areaCode,
    templateCode: input.templateCode,
    shift: input.shift,
  };
  const definition = CHECKLIST_TEMPLATES[input.templateCode];
  if (definition.areaCode !== input.areaCode || !isExpectedSlot(slot)) {
    throw checklistError(
      400, 'SLOT_NOT_EXPECTED',
      'This area/template/shift combination is not an expected check slot',
      'checklistSlotNotExpected',
    );
  }
  if (input.serviceDate > cairoDateString(now)) {
    throw checklistError(
      400, 'FUTURE_SERVICE_DATE',
      'Service date cannot be in the future',
      'checklistFutureDate',
    );
  }

  const area = await ChecklistArea.findOne({ code: input.areaCode }).select('moduleStartDate');
  if (!area) {
    throw checklistError(
      400, 'SLOT_NOT_EXPECTED',
      'Checklist area is not set up yet; run the checklist bootstrap',
      'checklistAreaNotBootstrapped',
    );
  }
  if (input.serviceDate < area.moduleStartDate) {
    throw checklistError(
      400, 'SLOT_NOT_EXPECTED',
      'This slot predates the checklist module start date',
      'checklistSlotNotExpected',
    );
  }

  const window = shiftWindow(input.serviceDate, input.shift);
  if (!hasShiftStarted(input.serviceDate, input.shift, now)) {
    throw checklistError(
      409, 'SHIFT_NOT_STARTED',
      'This shift has not started yet (Africa/Cairo)',
      'checklistShiftNotStarted',
    );
  }
  // Void-and-replace past the cutoff is the single stated exception to
  // FR-044: a voided submission for this slot (and no live one) lets the
  // replacement in, stamped with real times and flagged voidExceptionOf.
  let voidExceptionOf: Types.ObjectId | undefined;
  if (isPastLateCutoff(input.serviceDate, now)) {
    const voided = await ChecklistSubmission.findOne({
      areaCode: input.areaCode,
      templateCode: input.templateCode,
      serviceDate: input.serviceDate,
      shift: input.shift,
      isVoided: true,
    })
      .sort({ submittedAt: -1 })
      .select('_id');
    if (!voided) {
      throw checklistError(
        400, 'LATE_CUTOFF_PASSED',
        'The late-submission cutoff (end of next Cairo day) has passed',
        'checklistLateCutoff',
      );
    }
    voidExceptionOf = voided._id;
  }

  const inspectedAt = new Date(input.inspectedAt);
  const inspectedUpperBound = voidExceptionOf
    ? now
    : new Date(Math.min(now.getTime(), lateCutoff(input.serviceDate).getTime()));
  if (
    Number.isNaN(inspectedAt.getTime()) ||
    inspectedAt.getTime() < window.start.getTime() ||
    inspectedAt.getTime() > inspectedUpperBound.getTime()
  ) {
    throw checklistError(
      400, 'INSPECTED_AT_OUT_OF_RANGE',
      'Inspected-at must lie within the shift and not in the future',
      'checklistInspectedAtRange',
    );
  }

  // Idempotency / own-slot resubmission resolves before stale/exact-set
  // checks: a retry of an already-recorded check returns the record even
  // if the registry changed since (FR-051).
  const byKey = await ChecklistSubmission.findOne({
    performerId: actor.id,
    idempotencyKey: input.idempotencyKey,
  });
  if (byKey) {
    if (payloadFingerprint(input) !== storedPayloadFingerprint(byKey)) {
      throw checklistError(
        409, 'IDEMPOTENCY_KEY_REUSED',
        'This idempotency key was already used with a different payload',
        'checklistIdempotencyReused',
      );
    }
    return {
      status: 200,
      body: {
        submission: serializeSubmission(byKey, actor.role),
        ownSubmission: true,
        payloadDiffers: false,
        faultNumbers: [],
      },
    };
  }

  const existingSlot = await ChecklistSubmission.findOne({
    areaCode: input.areaCode,
    templateCode: input.templateCode,
    serviceDate: input.serviceDate,
    shift: input.shift,
    isVoided: false,
  });
  if (existingSlot) {
    if (existingSlot.performerId.toString() === actor.id) {
      return {
        status: 200,
        body: {
          submission: serializeSubmission(existingSlot, actor.role),
          ownSubmission: true,
          payloadDiffers: payloadFingerprint(input) !== storedPayloadFingerprint(existingSlot),
          faultNumbers: [],
        },
      };
    }
    throw duplicateCheckError(existingSlot);
  }

  const excused = await ChecklistExcusedSlot.findOne({
    areaCode: input.areaCode,
    templateCode: input.templateCode,
    serviceDate: input.serviceDate,
    shift: input.shift,
    unexcused: { $exists: false },
  }).select('_id');
  if (excused) {
    throw checklistError(
      409, 'SLOT_EXCUSED',
      'This slot was excused by management and accepts no submission',
      'checklistSlotExcused',
    );
  }

  const template = await loadMergedTemplate(input.templateCode);
  if (
    input.templateVersion !== template.templateVersion ||
    input.registryFingerprint !== template.registryFingerprint
  ) {
    throw checklistError(
      409, 'TEMPLATE_STALE',
      'The template or device registry changed since the form was loaded; reload the form',
      'checklistTemplateStale',
    );
  }

  const answers = validateAnswers(template, input);
  const submittedAt = now;

  const runSubmissionTransaction = () =>
    withTransaction(async (session) => {
      const number = await nextNumber('CHK', session);
      const [created] = await ChecklistSubmission.create(
        [
          {
            number,
            areaCode: input.areaCode,
            templateCode: input.templateCode,
            templateVersion: template.templateVersion,
            registryFingerprint: template.registryFingerprint,
            serviceDate: input.serviceDate,
            shift: input.shift,
            performerId: actor.id,
            performerName: actor.name,
            performerNameAr: actor.nameAr ?? actor.name,
            performerRole: emergency ? 'MAINTENANCE_MANAGER' : 'ENGINEER',
            emergency,
            emergencyReason: options.emergencyReason?.trim() || undefined,
            voidExceptionOf,
            inspectedAt,
            submittedAt,
            late: isLateInspection(input.templateCode, input.serviceDate, input.shift, inspectedAt),
            submittedLate: submittedAt.getTime() >= window.end.getTime(),
            overallState: answers.overallState,
            overallNote: input.overallNote?.trim() || undefined,
            itemResults: answers.itemResults,
            readings: answers.readings,
            notesActions: input.notesActions?.trim() || undefined,
            affectedServices: input.affectedServices?.trim() || undefined,
            affectedUsers: input.affectedUsers,
            actionsTakenKinds: input.actionsTakenKinds,
            idempotencyKey: input.idempotencyKey,
            seeded: false,
            corrections: [],
            amendments: [],
          },
        ],
        { session },
      );
      if (!created) throw new Error('Unable to create checklist submission');

      const faults = await runCriticalFaultHook(session, created, actor, now);

      await logActivity(
        {
          actorId: actor.id,
          actorName: actor.name,
          actorNameAr: actor.nameAr,
          actorRole: actor.role,
          action: emergency
            ? 'CHECKLIST_EMERGENCY_SUBMISSION_CREATED'
            : 'CHECKLIST_SUBMISSION_CREATED',
          entityType: 'ChecklistSubmission',
          entityId: created._id,
          description: `Submitted ${input.templateCode} check ${number} for ${input.serviceDate} ${input.shift}`,
          descriptionKey: 'checklistSubmissionCreated',
          params: { code: number },
          metadata: {
            areaCode: input.areaCode,
            templateCode: input.templateCode,
            serviceDate: input.serviceDate,
            shift: input.shift,
            overallState: answers.overallState,
            criticalCount: criticalCount(created),
            ...(emergency ? { emergencyReason: options.emergencyReason } : {}),
            ...(voidExceptionOf
              ? { voidExceptionOf: voidExceptionOf.toString() }
              : {}),
          },
        },
        session,
      );
      if (emergency) {
        // Admin is notified of every emergency performance (FR-043).
        const admins = await User.find({ role: 'SUPER_ADMIN', isActive: true })
          .select('_id')
          .session(session);
        await notify(
          admins.map((admin) => admin._id),
          {
            type: 'CHECKLIST_EMERGENCY_CHECK',
            title: 'Emergency checklist performed by manager',
            message: `${number} · ${input.templateCode} ${input.serviceDate} ${input.shift} was performed by the manager (emergency)`,
            titleKey: 'checklistEmergencyCheck',
            messageKey: 'checklistEmergencyCheckMsg',
            params: { code: number },
            relatedEntityType: 'ChecklistSubmission',
            relatedEntityId: created._id,
            linkUrl: `/checklist/history/${created._id.toString()}`,
          },
          session,
        );
      }
      return { submission: created, faultNumbers: faults };
    });

  try {
    let result: Awaited<ReturnType<typeof runSubmissionTransaction>> | undefined;
    for (let attempt = 0; attempt < 3 && !result; attempt += 1) {
      try {
        result = await runSubmissionTransaction();
      } catch (error) {
        if (!isOpenFaultRaceError(error) || attempt === 2) throw error;
      }
    }
    const { submission, faultNumbers } = result as NonNullable<typeof result>;

    return {
      status: 201,
      body: {
        submission: serializeSubmission(submission, actor.role),
        ownSubmission: false,
        payloadDiffers: false,
        faultNumbers,
      },
    };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      // Race loser: the winner is looked up outside the aborted
      // transaction (FR-051). Same-performer races resolve as own retry.
      const winnerByKey = await ChecklistSubmission.findOne({
        performerId: actor.id,
        idempotencyKey: input.idempotencyKey,
      });
      if (winnerByKey) {
        return {
          status: 200,
          body: {
            submission: serializeSubmission(winnerByKey, actor.role),
            ownSubmission: true,
            payloadDiffers: payloadFingerprint(input) !== storedPayloadFingerprint(winnerByKey),
            faultNumbers: [],
          },
        };
      }
      const winner = await ChecklistSubmission.findOne({
        areaCode: input.areaCode,
        templateCode: input.templateCode,
        serviceDate: input.serviceDate,
        shift: input.shift,
        isVoided: false,
      });
      if (winner) {
        if (winner.performerId.toString() === actor.id) {
          return {
            status: 200,
            body: {
              submission: serializeSubmission(winner, actor.role),
              ownSubmission: true,
              payloadDiffers: payloadFingerprint(input) !== storedPayloadFingerprint(winner),
              faultNumbers: [],
            },
          };
        }
        throw duplicateCheckError(winner);
      }
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Today board (derived, FR-017)
// ---------------------------------------------------------------------------

export interface TodaySlot {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  templateLabel: string;
  templateLabelAr: string;
  shift: ChecklistShift;
  serviceDate: string;
  state: ChecklistExpectedState;
  emergency: boolean;
  submission: ReturnType<typeof serializeSubmissionSummary> | null;
  excusedReason: string | null;
  canSubmit: boolean;
}

export async function getTodayBoard(
  query: TodayBoardQuery,
  now: Date = new Date(),
  actor?: ChecklistActor,
) {
  // Age notifications evaluate on manager/admin board read (FR-047/FR-050).
  if (actor) {
    await evaluateFaultAgeNotifications(actor, now);
  }
  const serviceDate = query.date ?? cairoDateString(now);
  const [areas, submissions, excusedSlots] = await Promise.all([
    ChecklistArea.find({}).select('code moduleStartDate'),
    ChecklistSubmission.find({ serviceDate, isVoided: false }),
    ChecklistExcusedSlot.find({ serviceDate, unexcused: { $exists: false } }),
  ]);
  const moduleStartByArea = new Map(areas.map((area) => [area.code, area.moduleStartDate]));
  const submissionBySlot = new Map(
    submissions.map((submission) => [
      slotKey(submission),
      submission as SubmissionDocument,
    ]),
  );
  const excusedBySlot = new Map(excusedSlots.map((slot) => [slotKey(slot), slot]));

  const slots: TodaySlot[] = EXPECTED_DAILY_SLOTS.map((slot) => {
    const labels = CHECKLIST_TEMPLATE_LABELS[slot.templateCode];
    const submission = submissionBySlot.get(slotKey(slot));
    const excused = excusedBySlot.get(slotKey(slot));
    const moduleStart = moduleStartByArea.get(slot.areaCode);

    let state: ChecklistExpectedState;
    if (!moduleStart || serviceDate < moduleStart) {
      state = 'NOT_EXPECTED';
    } else if (submission) {
      state = 'DONE';
    } else if (excused) {
      state = 'EXCUSED';
    } else if (hasShiftEnded(serviceDate, slot.shift, now)) {
      state = 'MISSED';
    } else {
      state = 'PENDING';
    }

    return {
      ...slot,
      templateLabel: labels.en,
      templateLabelAr: labels.ar,
      serviceDate,
      state,
      emergency: submission?.emergency ?? false,
      submission: submission ? serializeSubmissionSummary(submission) : null,
      excusedReason: excused?.reason ?? null,
      canSubmit:
        (state === 'PENDING' || state === 'MISSED') &&
        hasShiftStarted(serviceDate, slot.shift, now) &&
        !isPastLateCutoff(serviceDate, now),
    };
  });

  const overdue =
    actor &&
    (actor.role === 'MAINTENANCE_MANAGER' || actor.role === 'SUPER_ADMIN')
      ? await computeOverdueSlots(now)
      : null;

  return {
    serviceDate,
    generatedAt: now,
    slots,
    overdue,
    summary: {
      expected: slots.filter((slot) => slot.state !== 'NOT_EXPECTED').length,
      done: slots.filter((slot) => slot.state === 'DONE').length,
      pending: slots.filter((slot) => slot.state === 'PENDING').length,
      missed: slots.filter((slot) => slot.state === 'MISSED').length,
      excused: slots.filter((slot) => slot.state === 'EXCUSED').length,
      notExpected: slots.filter((slot) => slot.state === 'NOT_EXPECTED').length,
      criticalCount: slots.reduce(
        (sum, slot) => sum + (slot.submission?.criticalCount ?? 0),
        0,
      ),
    },
  };
}

// ---------------------------------------------------------------------------
// History / detail (FR-040)
// ---------------------------------------------------------------------------

export async function listSubmissions(
  actor: ChecklistActor,
  query: ListSubmissionsQuery,
) {
  const { page, limit } = parsePagination(query);
  const canSeeVoided = actor.role === 'MAINTENANCE_MANAGER' || actor.role === 'SUPER_ADMIN';
  const filter: Record<string, unknown> = {};
  if (query.areaCode) filter.areaCode = query.areaCode;
  if (query.templateCode) filter.templateCode = query.templateCode;
  if (query.shift) filter.shift = query.shift;
  if (query.performerId) filter.performerId = query.performerId;
  if (query.deviceId) filter['itemResults.deviceId'] = query.deviceId;
  if (query.from || query.to) {
    filter.serviceDate = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }
  if (!(canSeeVoided && query.includeVoided === true)) {
    filter.voided = { $exists: false };
  }

  // hasCritical is judged post-correction (T024): corrections overlay
  // values, so the filter runs over the serialized critical count of the
  // candidate set rather than a stored flag.
  if (query.hasCritical !== undefined) {
    const candidates = await ChecklistSubmission.find(filter).sort({
      serviceDate: -1,
      submittedAt: -1,
    });
    const filtered = candidates.filter(
      (submission) => (criticalCount(submission) > 0) === query.hasCritical,
    );
    const pageItems = filtered.slice((page - 1) * limit, page * limit);
    return paginate(
      pageItems.map((submission) => serializeSubmissionSummary(submission as SubmissionDocument)),
      page,
      limit,
      filtered.length,
    );
  }

  const [documents, total] = await Promise.all([
    ChecklistSubmission.find(filter)
      .sort({ serviceDate: -1, submittedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ChecklistSubmission.countDocuments(filter),
  ]);
  return paginate(
    documents.map((submission) => serializeSubmissionSummary(submission as SubmissionDocument)),
    page,
    limit,
    total,
  );
}

export async function getSubmission(actor: ChecklistActor, id: string) {
  const submission = await ChecklistSubmission.findById(id);
  if (!submission) {
    throw ApiError.notFound('Checklist submission not found', 'checklistSubmissionNotFound');
  }
  // Linked fault tickets with derived status + occurrences (FR-026).
  const faultIds = [
    ...submission.itemResults
      .map((item) => item.faultReportId)
      .filter((faultId): faultId is Types.ObjectId => Boolean(faultId)),
    ...submission.readings
      .map((reading) => reading.faultReportId)
      .filter((faultId): faultId is Types.ObjectId => Boolean(faultId)),
    ...submission.amendments
      .map((amendment) => amendment.raisedFaultReportId)
      .filter((faultId): faultId is Types.ObjectId => Boolean(faultId)),
  ];
  const linkedFaults = await linkedFaultSummaries(faultIds, actor);
  return {
    submission: {
      ...serializeSubmission(submission as SubmissionDocument, actor.role),
      linkedFaults,
    },
  };
}
