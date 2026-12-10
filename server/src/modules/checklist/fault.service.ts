import { Types, type ClientSession, type HydratedDocument } from 'mongoose';
import {
  CHECKLIST_AREA_LABELS,
  CHECKLIST_FAULT_TYPE_LABELS,
  CHECKLIST_RESULT_STATE_LABELS,
  type ChecklistActionKind,
  type ChecklistAreaCode,
  type ChecklistFaultFinalStatus,
  type ChecklistFaultSource,
  type ChecklistFaultType,
  type ChecklistImpactDegree,
  type MaintenanceCategory,
  type Priority,
  type RequestStatus,
  type Role,
} from '../../config/constants';
import { logActivity } from '../../shared/services/activityLog.service';
import { nextNumber } from '../../shared/services/counter.service';
import { notify } from '../../shared/services/notification.service';
import { ApiError } from '../../shared/utils/ApiError';
import { paginate, parsePagination } from '../../shared/utils/paginate';
import { withTransaction } from '../../shared/utils/withTransaction';
import {
  CREATED_IN_ERROR_FROM_STATUSES,
  assertCreatedInErrorTransition,
} from '../../shared/state-machines/request.sm';
import { User } from '../auth/user.model';
import {
  MaintenanceRequest,
  type IMaintenanceRequest,
} from '../maintenance/requests/maintenanceRequest.model';
import { WorkOrder, type IWorkOrder } from '../maintenance/work-orders/workOrder.model';
import { ChecklistArea } from './area.model';
import type { ChecklistActor } from './checklist.service';
import { ChecklistDevice } from './device.model';
import {
  FaultReport,
  type IFaultActionTaken,
  type IFaultEscalationEvent,
  type IFaultImpact,
  type IFaultReport,
  type IFaultReporter,
} from './fault.model';
import type { IChecklistSubmission } from './submission.model';
import {
  CHECKLIST_TEMPLATES,
  deviceFaultMapping,
  isCriticalFinding,
  type FaultMapping,
} from './templates';
import type {
  AssessFaultInput,
  CreateManualFaultInput,
  ListFaultsQuery,
} from './checklist.validation';

/**
 * Phase 4 fault service (spec 003 T029–T034): critical findings become
 * MNU-DC-F-01 fault reports + manager-queue maintenance requests inside
 * the submission transaction, or occurrences on the already-open fault
 * for the same device/facility item (FR-022/FR-047). Final status is
 * derived on read from the linked request (FR-064) — never stored.
 * Impact fields that nobody assessed stay null (FR-063): this service
 * never fabricates affected users, downtime or work impact.
 */

type FaultDocument = HydratedDocument<IFaultReport>;
type RequestDocument = HydratedDocument<IMaintenanceRequest>;
type WorkOrderDocument = HydratedDocument<IWorkOrder>;

/** Request statuses that keep a fault open for occurrence appends (FR-047). */
export const OPEN_FAULT_REQUEST_STATUSES: RequestStatus[] = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'IN_PROGRESS',
  'REOPENED',
  // COMPLETED awaiting requester confirmation still counts as open.
  'COMPLETED',
];

const PRIORITY_BY_IMPACT: Record<ChecklistImpactDegree, Priority> = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
};

const CATEGORY_BY_FAULT_TYPE: Record<ChecklistFaultType, MaintenanceCategory> = {
  SERVER: 'Hardware',
  STORAGE: 'Hardware',
  NETWORK: 'Network',
  FIREWALL: 'Network',
  BACKUP: 'Software',
  COOLING: 'Air Conditioning',
  UPS: 'Electrical',
  OTHER: 'General Maintenance',
};

function faultError(
  status: number,
  code: string,
  message: string,
  messageKey: string,
  details?: unknown,
): ApiError {
  return new ApiError(status, code, message, messageKey, undefined, details);
}

// ---------------------------------------------------------------------------
// Derived status + escalation (FR-064)
// ---------------------------------------------------------------------------

export function currentEscalation(
  fault: Pick<IFaultReport, 'escalations'>,
): IFaultEscalationEvent | null {
  let open: IFaultEscalationEvent | null = null;
  for (const event of fault.escalations) {
    open = event.action === 'ESCALATED' ? event : null;
  }
  return open;
}

export function deriveFaultFinalStatus(
  fault: Pick<IFaultReport, 'createdInError' | 'escalations'>,
  requestStatus: RequestStatus | undefined,
): ChecklistFaultFinalStatus {
  if (fault.createdInError) return 'CREATED_IN_ERROR';
  let base: ChecklistFaultFinalStatus;
  switch (requestStatus) {
    case 'SUBMITTED':
    case 'UNDER_REVIEW':
      base = 'IN_QUEUE';
      break;
    case 'APPROVED':
    case 'IN_PROGRESS':
    case 'REOPENED':
      base = 'IN_PROGRESS';
      break;
    case 'COMPLETED':
      base = 'RESOLVED';
      break;
    case 'CLOSED':
    case 'REJECTED':
    default:
      base = 'CLOSED';
      break;
  }
  // Escalation overlays the derived status only while the fault is open.
  if (
    (base === 'IN_QUEUE' || base === 'IN_PROGRESS') &&
    currentEscalation(fault)
  ) {
    return 'ESCALATED';
  }
  return base;
}

function isOpenRequestStatus(status: RequestStatus | undefined): boolean {
  return status !== undefined && OPEN_FAULT_REQUEST_STATUSES.includes(status);
}

// ---------------------------------------------------------------------------
// Serialization (reporter contact stripped for other engineers, FR-048)
// ---------------------------------------------------------------------------

export function serializeFault(
  fault: FaultDocument,
  request: RequestDocument | null,
  workOrder: WorkOrderDocument | null,
  viewer: ChecklistActor,
  now: Date = new Date(),
) {
  const escalation = currentEscalation(fault);
  const canSeeContact =
    viewer.role !== 'ENGINEER' ||
    fault.reporter.userId.toString() === viewer.id;
  const derivedStatus = deriveFaultFinalStatus(fault, request?.status);
  return {
    id: fault._id.toString(),
    number: fault.number,
    documentCode: fault.documentCode,
    source: fault.source,
    areaCode: fault.areaCode ?? null,
    areaLabel: fault.areaCode ? CHECKLIST_AREA_LABELS[fault.areaCode].en : null,
    areaLabelAr: fault.areaCode ? CHECKLIST_AREA_LABELS[fault.areaCode].ar : null,
    deviceId: fault.deviceId ? fault.deviceId.toString() : null,
    facilityItemKey: fault.facilityItemKey ?? null,
    subjectLabel: fault.subjectLabel,
    subjectLabelAr: fault.subjectLabelAr,
    checklistSubmissionId: fault.checklistSubmissionId
      ? fault.checklistSubmissionId.toString()
      : null,
    previousFaultReportId: fault.previousFaultReportId
      ? fault.previousFaultReportId.toString()
      : null,
    maintenanceRequestId: fault.maintenanceRequestId.toString(),
    request: request
      ? {
          id: request._id.toString(),
          requestNumber: request.requestNumber,
          title: request.title,
          titleAr: request.titleAr ?? null,
          status: request.status,
          priority: request.priority,
          category: request.category,
          originType: request.originType,
          requesterId: request.requesterId.toString(),
          currentWorkOrderId: request.currentWorkOrderId
            ? request.currentWorkOrderId.toString()
            : null,
          reopenCount: request.reopenCount,
        }
      : null,
    workOrder: workOrder
      ? {
          id: workOrder._id.toString(),
          workOrderNumber: workOrder.workOrderNumber,
          status: workOrder.status,
          assignedTechnicianId: workOrder.assignedTechnicianId
            ? workOrder.assignedTechnicianId.toString()
            : null,
        }
      : null,
    derivedStatus,
    isOpen: Boolean(fault.openFaultKey),
    awaitingConfirmation: request?.status === 'COMPLETED',
    occurrenceCount: fault.occurrences.length,
    ageHours: Math.max(
      0,
      Math.floor((now.getTime() - new Date(fault.createdAt).getTime()) / 3_600_000),
    ),
    reporter: {
      userId: fault.reporter.userId.toString(),
      name: fault.reporter.name,
      nameAr: fault.reporter.nameAr,
      role: fault.reporter.role,
      department: fault.reporter.department ?? null,
      departmentAr: fault.reporter.departmentAr ?? null,
      // Stripped entirely (not nulled) for engineers other than the reporter.
      ...(canSeeContact
        ? {
            internalPhone: fault.reporter.internalPhone ?? null,
            email: fault.reporter.email ?? null,
          }
        : {}),
    },
    faultType: fault.faultType,
    faultTypeLabel: CHECKLIST_FAULT_TYPE_LABELS[fault.faultType].en,
    faultTypeLabelAr: CHECKLIST_FAULT_TYPE_LABELS[fault.faultType].ar,
    description: fault.description,
    occurredAt: fault.occurredAt,
    reportedAt: fault.createdAt,
    impactDegree: fault.impactDegree,
    affectedServices: fault.affectedServices ?? null,
    actionsTaken: fault.actionsTaken.map((action) => ({
      kind: action.kind,
      note: action.note ?? null,
    })),
    impact: {
      affectedUsers: fault.impact.affectedUsers,
      expectedDowntime: fault.impact.expectedDowntime,
      workImpact: fault.impact.workImpact,
      assessedByName: fault.impact.assessedByName ?? null,
      assessedAt: fault.impact.assessedAt ?? null,
    },
    occurrences: fault.occurrences.map((occurrence) => ({
      at: occurrence.at,
      checklistSubmissionId: occurrence.checklistSubmissionId
        ? occurrence.checklistSubmissionId.toString()
        : null,
      note: occurrence.note,
      stateSnapshot: occurrence.stateSnapshot ?? null,
      readingSnapshot: occurrence.readingSnapshot ?? null,
      reportedByName: occurrence.reportedByName,
      reportedByNameAr: occurrence.reportedByNameAr ?? occurrence.reportedByName,
    })),
    escalation: escalation
      ? {
          escalatedByName: escalation.byName,
          escalatedByNameAr: escalation.byNameAr ?? escalation.byName,
          escalatedByRole: escalation.byRole,
          escalatedAt: escalation.at,
          note: escalation.note ?? null,
        }
      : null,
    escalations: fault.escalations.map((event) => ({
      action: event.action,
      byName: event.byName,
      byNameAr: event.byNameAr ?? event.byName,
      byRole: event.byRole,
      at: event.at,
      note: event.note ?? null,
    })),
    createdInError: fault.createdInError
      ? { at: fault.createdInError.at }
      : null,
    seeded: fault.seeded,
    createdAt: fault.createdAt,
    updatedAt: fault.updatedAt,
  };
}

export type SerializedFault = ReturnType<typeof serializeFault>;

async function loadFaultContext(faults: FaultDocument[]): Promise<{
  requestById: Map<string, RequestDocument>;
  workOrderById: Map<string, WorkOrderDocument>;
}> {
  const requestIds = faults.map((fault) => fault.maintenanceRequestId);
  const requests = (await MaintenanceRequest.find({
    _id: { $in: requestIds },
  })) as RequestDocument[];
  const requestById = new Map(requests.map((r) => [r._id.toString(), r]));
  const workOrderIds = requests
    .map((request) => request.currentWorkOrderId)
    .filter((id): id is Types.ObjectId => Boolean(id));
  const workOrders = workOrderIds.length
    ? ((await WorkOrder.find({ _id: { $in: workOrderIds } })) as WorkOrderDocument[])
    : [];
  return {
    requestById,
    workOrderById: new Map(workOrders.map((wo) => [wo._id.toString(), wo])),
  };
}

function serializeWithContext(
  fault: FaultDocument,
  context: Awaited<ReturnType<typeof loadFaultContext>>,
  viewer: ChecklistActor,
  now: Date = new Date(),
): SerializedFault {
  const request = context.requestById.get(fault.maintenanceRequestId.toString()) ?? null;
  const workOrder = request?.currentWorkOrderId
    ? (context.workOrderById.get(request.currentWorkOrderId.toString()) ?? null)
    : null;
  return serializeFault(fault, request, workOrder, viewer, now);
}

/** Linked-fault summaries for submission/device views (FR-026). */
export async function linkedFaultSummaries(
  faultIds: Array<Types.ObjectId | string>,
  viewer: ChecklistActor,
): Promise<SerializedFault[]> {
  const unique = [...new Set(faultIds.map((id) => id.toString()))];
  if (unique.length === 0) return [];
  const faults = (await FaultReport.find({
    _id: { $in: unique },
  }).sort({ createdAt: -1 })) as FaultDocument[];
  const context = await loadFaultContext(faults);
  return faults.map((fault) => serializeWithContext(fault, context, viewer));
}

/** Occurrence count/age for the manager queue rows (T031). */
export async function faultQueueSummaries(
  requestIds: Array<Types.ObjectId | string>,
): Promise<
  Map<
    string,
    {
      faultReportId: string;
      faultNumber: string;
      occurrenceCount: number;
      ageHours: number;
      derivedStatus: ChecklistFaultFinalStatus;
    }
  >
> {
  const unique = [...new Set(requestIds.map((id) => id.toString()))];
  const result = new Map<
    string,
    {
      faultReportId: string;
      faultNumber: string;
      occurrenceCount: number;
      ageHours: number;
      derivedStatus: ChecklistFaultFinalStatus;
    }
  >();
  if (unique.length === 0) return result;
  const faults = (await FaultReport.find({
    maintenanceRequestId: { $in: unique },
  })) as FaultDocument[];
  const context = await loadFaultContext(faults);
  const now = new Date();
  for (const fault of faults) {
    const request = context.requestById.get(fault.maintenanceRequestId.toString());
    result.set(fault.maintenanceRequestId.toString(), {
      faultReportId: fault._id.toString(),
      faultNumber: fault.number,
      occurrenceCount: fault.occurrences.length,
      ageHours: Math.max(
        0,
        Math.floor((now.getTime() - new Date(fault.createdAt).getTime()) / 3_600_000),
      ),
      derivedStatus: deriveFaultFinalStatus(fault, request?.status),
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Core create-or-append (shared by submission hook and manual faults)
// ---------------------------------------------------------------------------

export interface FaultSubject {
  areaCode?: ChecklistAreaCode;
  deviceId?: Types.ObjectId;
  facilityItemKey?: string;
  /** Null when the finding has no dedupe subject (subject-less manual fault). */
  openFaultKey: string | null;
  subjectLabel: string;
  subjectLabelAr: string;
}

export function deviceOpenFaultKey(deviceId: Types.ObjectId | string): string {
  return `device:${deviceId.toString()}`;
}

export function facilityOpenFaultKey(
  areaCode: ChecklistAreaCode,
  facilityItemKey: string,
  isReading = false,
): string {
  return `facility:${areaCode}:${isReading ? 'reading:' : ''}${facilityItemKey}`;
}

interface CreateOrAppendInput {
  actor: ChecklistActor;
  reporter: IFaultReporter;
  source: ChecklistFaultSource;
  subject: FaultSubject;
  checklistSubmissionId?: Types.ObjectId;
  faultType: ChecklistFaultType;
  category: MaintenanceCategory;
  description: string;
  descriptionEn: string;
  occurredAt: Date;
  impactDegree: ChecklistImpactDegree;
  affectedServices?: string;
  actionsTaken: IFaultActionTaken[];
  impact: IFaultImpact;
  locationId: Types.ObjectId;
  occurrenceNote: string;
  stateSnapshot?: string;
  readingSnapshot?: string;
  now: Date;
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

async function findPreviousClosedFault(
  session: ClientSession,
  subject: FaultSubject,
): Promise<FaultDocument | null> {
  const filter: Record<string, unknown> = {};
  if (subject.deviceId) {
    filter.deviceId = subject.deviceId;
  } else if (subject.facilityItemKey && subject.areaCode) {
    filter.facilityItemKey = subject.facilityItemKey;
    filter.areaCode = subject.areaCode;
  } else {
    return null;
  }
  const candidates = (await FaultReport.find(filter)
    .sort({ createdAt: -1 })
    .limit(10)
    .session(session)) as FaultDocument[];
  for (const candidate of candidates) {
    if (candidate.createdInError) continue;
    const request = await MaintenanceRequest.findById(candidate.maintenanceRequestId)
      .select('status')
      .session(session);
    if (request && (request.status === 'CLOSED' || request.status === 'REJECTED')) {
      return candidate;
    }
  }
  return null;
}

export async function createOrAppendFault(
  session: ClientSession,
  input: CreateOrAppendInput,
): Promise<{ fault: FaultDocument; created: boolean }> {
  const { actor, subject, now } = input;

  if (subject.openFaultKey) {
    const existing = (await FaultReport.findOne({
      openFaultKey: subject.openFaultKey,
    }).session(session)) as FaultDocument | null;
    if (existing) {
      const linked = await MaintenanceRequest.findById(existing.maintenanceRequestId)
        .select('status')
        .session(session);
      if (!existing.createdInError && isOpenRequestStatus(linked?.status)) {
        existing.occurrences.push({
          at: now,
          checklistSubmissionId: input.checklistSubmissionId,
          note: input.occurrenceNote,
          stateSnapshot: input.stateSnapshot,
          readingSnapshot: input.readingSnapshot,
          reportedBy: new Types.ObjectId(actor.id),
          reportedByName: actor.name,
          reportedByNameAr: actor.nameAr,
        });
        await existing.save({ session });
        await logActivity(
          {
            actorId: actor.id,
            actorName: actor.name,
            actorNameAr: actor.nameAr,
            actorRole: actor.role,
            action: 'CHECKLIST_FAULT_OCCURRENCE_APPENDED',
            entityType: 'FaultReport',
            entityId: existing._id,
            description: `Appended occurrence #${existing.occurrences.length} to fault ${existing.number} (${subject.subjectLabel})`,
            descriptionKey: 'checklistFaultOccurrenceAppended',
            params: { code: existing.number },
            metadata: {
              source: input.source,
              occurrenceCount: existing.occurrences.length,
              checklistSubmissionId: input.checklistSubmissionId?.toString(),
            },
          },
          session,
        );
        // Repeat occurrences do not notify (FR-047): first creation,
        // escalation and age thresholds only.
        return { fault: existing, created: false };
      }
      // Stale key on a fault whose request already closed (self-heal so the
      // partial unique index frees the subject for the new fault below).
      existing.openFaultKey = undefined;
      await existing.save({ session });
    }
  }

  const previous = await findPreviousClosedFault(session, subject);
  const faultId = new Types.ObjectId();
  const requestId = new Types.ObjectId();
  const faultNumber = await nextNumber('DCF', session);
  const requestNumber = await nextNumber('MR', session);
  const titleAr = `بلاغ عطل ${subject.subjectLabelAr} — ${faultNumber}`.slice(0, 160);
  const title = `Fault report ${subject.subjectLabel} — ${faultNumber}`.slice(0, 160);

  const [request] = await MaintenanceRequest.create(
    [
      {
        _id: requestId,
        requestNumber,
        requesterId: actor.id,
        title,
        titleAr,
        description: input.descriptionEn.slice(0, 4000),
        descriptionAr: input.description.slice(0, 4000),
        category: input.category,
        priority: PRIORITY_BY_IMPACT[input.impactDegree],
        locationId: input.locationId,
        equipmentDescription: subject.subjectLabel,
        equipmentDescriptionAr: subject.subjectLabelAr,
        attachments: [],
        status: 'SUBMITTED',
        originType: input.source === 'MANUAL' ? 'MANUAL_FAULT' : 'CHECKLIST_FAULT',
        faultReportId: faultId,
        reopenCount: 0,
      },
    ],
    { session },
  );
  if (!request) throw new Error('Unable to create fault maintenance request');

  const [fault] = await FaultReport.create(
    [
      {
        _id: faultId,
        number: faultNumber,
        documentCode: 'MNU-DC-F-01',
        source: input.source,
        areaCode: subject.areaCode,
        deviceId: subject.deviceId,
        facilityItemKey: subject.facilityItemKey,
        subjectLabel: subject.subjectLabel,
        subjectLabelAr: subject.subjectLabelAr,
        checklistSubmissionId: input.checklistSubmissionId,
        previousFaultReportId: previous?._id,
        maintenanceRequestId: requestId,
        openFaultKey: subject.openFaultKey ?? undefined,
        reporter: input.reporter,
        faultType: input.faultType,
        description: input.description,
        occurredAt: input.occurredAt,
        impactDegree: input.impactDegree,
        affectedServices: input.affectedServices,
        actionsTaken: input.actionsTaken,
        impact: input.impact,
        occurrences: [
          {
            at: now,
            checklistSubmissionId: input.checklistSubmissionId,
            note: input.occurrenceNote,
            stateSnapshot: input.stateSnapshot,
            readingSnapshot: input.readingSnapshot,
            reportedBy: new Types.ObjectId(actor.id),
            reportedByName: actor.name,
            reportedByNameAr: actor.nameAr,
          },
        ],
        escalations: [],
        seeded: false,
      },
    ],
    { session },
  );
  if (!fault) throw new Error('Unable to create fault report');

  const recipients = await managerAndAdminIds(session, actor.id);
  await notify(
    recipients,
    {
      type: 'CHECKLIST_FAULT_CREATED',
      title: 'New critical fault report',
      message: `${faultNumber} · ${subject.subjectLabel} · ${requestNumber} is in the manager queue`,
      titleKey: 'checklistFaultCreated',
      messageKey: 'checklistFaultCreatedMsg',
      params: {
        code: faultNumber,
        requestCode: requestNumber,
        title: { en: subject.subjectLabel, ar: subject.subjectLabelAr },
      },
      relatedEntityType: 'FaultReport',
      relatedEntityId: fault._id,
      // Role-correct link (FR-065): manager/admin land on the fault view.
      linkUrl: `/checklist/faults/${fault._id.toString()}`,
    },
    session,
  );

  await logActivity(
    {
      actorId: actor.id,
      actorName: actor.name,
      actorNameAr: actor.nameAr,
      actorRole: actor.role,
      action: 'CHECKLIST_FAULT_CREATED',
      entityType: 'FaultReport',
      entityId: fault._id,
      description: `Created fault ${faultNumber} (${subject.subjectLabel}) with queue request ${requestNumber}`,
      descriptionKey: 'checklistFaultCreated',
      params: { code: faultNumber },
      metadata: {
        source: input.source,
        areaCode: subject.areaCode,
        deviceId: subject.deviceId?.toString(),
        facilityItemKey: subject.facilityItemKey,
        maintenanceRequestId: requestId.toString(),
        requestNumber,
        previousFaultReportId: previous?._id.toString(),
        // Manager self-filed position is stated in audit (FR-054).
        selfFiledByManager:
          input.source === 'MANUAL' && actor.role === 'MAINTENANCE_MANAGER',
      },
    },
    session,
  );

  return { fault: fault as FaultDocument, created: true };
}

async function reporterSnapshot(
  session: ClientSession,
  actor: ChecklistActor,
): Promise<IFaultReporter> {
  // Reporter department/phone/email come from the profile only (FR-054).
  const profile = await User.findById(actor.id)
    .select('name nameAr role department departmentAr contactPhone email')
    .session(session);
  return {
    userId: new Types.ObjectId(actor.id),
    name: profile?.name ?? actor.name,
    nameAr: profile?.nameAr ?? actor.nameAr ?? actor.name,
    role: (profile?.role ?? actor.role) as Role,
    department: profile?.department,
    departmentAr: profile?.departmentAr,
    internalPhone: profile?.contactPhone,
    email: profile?.email,
  };
}

// ---------------------------------------------------------------------------
// Submission hook (T030): critical findings inside the submission transaction
// ---------------------------------------------------------------------------

function submissionActionsTaken(
  submission: IChecklistSubmission,
): IFaultActionTaken[] {
  const actions: IFaultActionTaken[] = [];
  const kinds = [...new Set(submission.actionsTakenKinds ?? [])] as ChecklistActionKind[];
  for (const kind of kinds) {
    if (kind !== 'OTHER') actions.push({ kind });
  }
  if (submission.notesActions?.trim()) {
    actions.push({ kind: 'OTHER', note: submission.notesActions.trim() });
  } else if (kinds.includes('OTHER')) {
    actions.push({ kind: 'OTHER' });
  }
  return actions;
}

export interface RaiseFaultsOptions {
  /** Fault source stamp; CHECKLIST at submission, CORRECTION at approval. */
  source?: ChecklistFaultSource;
  /** Restrict raising to these finding keys (correction newly-critical). */
  onlyItemKeys?: ReadonlySet<string>;
  onlyReadingKeys?: ReadonlySet<string>;
  /**
   * Effective (post-overlay) answers to judge criticality from; defaults
   * to the recorded originals. Finding→fault links are written back onto
   * the submission document either way.
   */
  answers?: {
    itemResults: IChecklistSubmission['itemResults'];
    readings: IChecklistSubmission['readings'];
  };
}

export interface RaiseFaultsResult {
  faultNumbers: string[];
  faultIds: Types.ObjectId[];
  createdFaultIds: Types.ObjectId[];
}

export async function raiseFaultsDetailed(
  session: ClientSession,
  submission: IChecklistSubmission & { _id: Types.ObjectId },
  actor: ChecklistActor,
  now: Date,
  options: RaiseFaultsOptions = {},
): Promise<RaiseFaultsResult> {
  const answers = options.answers ?? submission;
  const criticalItems = answers.itemResults.filter(
    (item) =>
      isCriticalFinding({ state: item.state, critical: item.critical }) &&
      (!options.onlyItemKeys || options.onlyItemKeys.has(item.itemKey)),
  );
  const criticalReadings = answers.readings.filter(
    (reading) =>
      isCriticalFinding({ inRange: reading.inRange, critical: reading.critical }) &&
      (!options.onlyReadingKeys || options.onlyReadingKeys.has(reading.readingKey)),
  );
  if (criticalItems.length === 0 && criticalReadings.length === 0) {
    return { faultNumbers: [], faultIds: [], createdFaultIds: [] };
  }

  const area = await ChecklistArea.findOne({ code: submission.areaCode })
    .select('locationId name nameAr')
    .session(session);
  if (!area) throw new Error(`Checklist area ${submission.areaCode} missing`);
  const reporter = await reporterSnapshot(session, actor);
  const definition = CHECKLIST_TEMPLATES[submission.templateCode];
  const actionsTaken = submissionActionsTaken(submission);
  const faultNumbers: string[] = [];
  const faultIds: Types.ObjectId[] = [];
  const createdFaultIds: Types.ObjectId[] = [];

  const baseImpact = (): IFaultImpact => ({
    // Only what the engineer actually entered; downtime/work-impact stay
    // null until assessed by a manager (FR-063).
    affectedUsers: submission.affectedUsers ?? null,
    expectedDowntime: null,
    workImpact: null,
  });
  const affectedServicesFor = (labelAr: string): string =>
    submission.affectedServices?.trim() ||
    `${labelAr} — ${CHECKLIST_AREA_LABELS[submission.areaCode].ar}`;

  for (const item of criticalItems) {
    let mapping: FaultMapping;
    let subject: FaultSubject;
    if (item.kind === 'DEVICE' && item.deviceId) {
      const device = await ChecklistDevice.findById(item.deviceId)
        .select('name category')
        .session(session);
      mapping = device
        ? deviceFaultMapping(device)
        : { faultType: 'OTHER', category: 'Hardware' };
      subject = {
        areaCode: submission.areaCode,
        deviceId: item.deviceId,
        openFaultKey: deviceOpenFaultKey(item.deviceId),
        subjectLabel: item.label,
        subjectLabelAr: item.labelAr,
      };
    } else {
      const facility = definition.facilityItems.find(
        (entry) => entry.itemKey === item.itemKey,
      );
      mapping = facility?.fault ?? { faultType: 'OTHER', category: 'General Maintenance' };
      subject = {
        areaCode: submission.areaCode,
        facilityItemKey: item.itemKey,
        openFaultKey: facilityOpenFaultKey(submission.areaCode, item.itemKey),
        subjectLabel: item.label,
        subjectLabelAr: item.labelAr,
      };
    }
    const stateAr = CHECKLIST_RESULT_STATE_LABELS[item.state].ar;
    const description = `${item.labelAr}: ${stateAr}${item.note ? ` — ${item.note}` : ''}`;
    const descriptionEn = `${item.label}: ${item.state}${item.note ? ` — ${item.note}` : ''}`;
    const { fault, created } = await createOrAppendFault(session, {
      actor,
      reporter,
      source: options.source ?? 'CHECKLIST',
      subject,
      checklistSubmissionId: submission._id,
      faultType: mapping.faultType,
      category: mapping.category,
      description,
      descriptionEn,
      occurredAt: submission.inspectedAt,
      // Impact degree is required on every critical finding (FR-063);
      // submission validation already enforced its presence.
      impactDegree: item.impactDegree as ChecklistImpactDegree,
      affectedServices: affectedServicesFor(item.labelAr),
      actionsTaken,
      impact: baseImpact(),
      locationId: area.locationId,
      occurrenceNote: description,
      stateSnapshot: item.state,
      now,
    });
    item.faultReportId = fault._id;
    const storedItem = submission.itemResults.find(
      (entry) => entry.itemKey === item.itemKey,
    );
    if (storedItem) storedItem.faultReportId = fault._id;
    faultNumbers.push(fault.number);
    faultIds.push(fault._id);
    if (created) createdFaultIds.push(fault._id);
  }

  for (const reading of criticalReadings) {
    const definitionReading = definition.readings.find(
      (entry) => entry.readingKey === reading.readingKey,
    );
    const mapping = definitionReading?.fault ?? {
      faultType: 'OTHER' as const,
      category: 'General Maintenance' as const,
    };
    const rangeText =
      reading.allowedMin !== undefined && reading.allowedMax !== undefined
        ? ` (المسموح ${reading.allowedMin}–${reading.allowedMax} ${reading.unit})`
        : '';
    const rangeTextEn =
      reading.allowedMin !== undefined && reading.allowedMax !== undefined
        ? ` (allowed ${reading.allowedMin}–${reading.allowedMax} ${reading.unit})`
        : '';
    const description = `${reading.labelAr}: ${reading.value} ${reading.unit}${rangeText}${reading.note ? ` — ${reading.note}` : ''}`;
    const descriptionEn = `${reading.label}: ${reading.value} ${reading.unit}${rangeTextEn}${reading.note ? ` — ${reading.note}` : ''}`;
    const { fault, created } = await createOrAppendFault(session, {
      actor,
      reporter,
      source: options.source ?? 'CHECKLIST',
      subject: {
        areaCode: submission.areaCode,
        facilityItemKey: reading.readingKey,
        openFaultKey: facilityOpenFaultKey(
          submission.areaCode,
          reading.readingKey,
          true,
        ),
        subjectLabel: reading.label,
        subjectLabelAr: reading.labelAr,
      },
      checklistSubmissionId: submission._id,
      faultType: mapping.faultType,
      category: mapping.category,
      description,
      descriptionEn,
      occurredAt: submission.inspectedAt,
      impactDegree: reading.impactDegree as ChecklistImpactDegree,
      affectedServices: affectedServicesFor(reading.labelAr),
      actionsTaken,
      impact: baseImpact(),
      locationId: area.locationId,
      occurrenceNote: description,
      readingSnapshot: `${reading.value} ${reading.unit}`,
      now,
    });
    reading.faultReportId = fault._id;
    const storedReading = submission.readings.find(
      (entry) => entry.readingKey === reading.readingKey,
    );
    if (storedReading) storedReading.faultReportId = fault._id;
    faultNumbers.push(fault.number);
    faultIds.push(fault._id);
    if (created) createdFaultIds.push(fault._id);
  }

  // Persist the finding → fault links on the locked submission record.
  const document = submission as unknown as {
    save: (options: { session: ClientSession }) => Promise<unknown>;
  };
  await document.save({ session });
  return { faultNumbers, faultIds, createdFaultIds };
}

export async function raiseFaultsForSubmission(
  session: ClientSession,
  submission: IChecklistSubmission & { _id: Types.ObjectId },
  actor: ChecklistActor,
  now: Date,
): Promise<string[]> {
  const result = await raiseFaultsDetailed(session, submission, actor, now);
  return result.faultNumbers;
}

// ---------------------------------------------------------------------------
// Manual faults (T032, FR-024/FR-054)
// ---------------------------------------------------------------------------

/**
 * Hand-rolled per-user limiter (contracts: 20/hour/user). In-memory and
 * therefore per-instance — stated plainly; a multi-instance deployment
 * would need a shared store for exactness.
 */
const MANUAL_FAULT_LIMIT = 20;
const MANUAL_FAULT_WINDOW_MS = 60 * 60 * 1000;
const manualFaultAttempts = new Map<string, number[]>();

function assertManualFaultRateLimit(userId: string, now: Date): void {
  const cutoff = now.getTime() - MANUAL_FAULT_WINDOW_MS;
  const attempts = (manualFaultAttempts.get(userId) ?? []).filter(
    (at) => at > cutoff,
  );
  if (attempts.length >= MANUAL_FAULT_LIMIT) {
    throw faultError(
      429,
      'RATE_LIMITED',
      'Manual fault creation is limited to 20 per hour per user',
      'checklistFaultRateLimited',
    );
  }
  attempts.push(now.getTime());
  manualFaultAttempts.set(userId, attempts);
}

interface ResolvedManualSubject {
  subject: FaultSubject;
  category: MaintenanceCategory;
  locationId: Types.ObjectId;
}

async function resolveManualSubject(
  input: CreateManualFaultInput,
): Promise<ResolvedManualSubject> {
  let areaCode = input.areaCode;
  let subject: FaultSubject | null = null;
  let category: MaintenanceCategory | null = null;

  if (input.deviceId) {
    const device = await ChecklistDevice.findById(input.deviceId);
    if (!device) {
      throw faultError(400, 'DEVICE_NOT_IN_AREA', 'Device not found', 'checklistDeviceNotFound');
    }
    if (areaCode && device.areaCode !== areaCode) {
      throw faultError(
        400,
        'DEVICE_NOT_IN_AREA',
        'The selected device does not belong to the stated area',
        'checklistDeviceNotInArea',
      );
    }
    areaCode = device.areaCode;
    category = deviceFaultMapping(device).category;
    subject = {
      areaCode,
      deviceId: device._id,
      openFaultKey: deviceOpenFaultKey(device._id),
      subjectLabel: device.name,
      subjectLabelAr: device.nameAr,
    };
  } else if (input.facilityItemKey) {
    if (!areaCode) {
      throw faultError(
        400,
        'AREA_REQUIRED',
        'An area is required for a facility-item fault',
        'checklistFaultAreaRequired',
      );
    }
    let found: { label: string; labelAr: string; fault: FaultMapping; isReading: boolean } | null =
      null;
    for (const template of Object.values(CHECKLIST_TEMPLATES)) {
      if (template.areaCode !== areaCode) continue;
      const facility = template.facilityItems.find(
        (entry) => entry.itemKey === input.facilityItemKey,
      );
      if (facility) {
        found = { ...facility, isReading: false };
        break;
      }
      const reading = template.readings.find(
        (entry) => entry.readingKey === input.facilityItemKey,
      );
      if (reading) {
        found = { ...reading, isReading: true };
        break;
      }
    }
    if (!found) {
      throw faultError(
        400,
        'UNKNOWN_FACILITY_ITEM',
        'Unknown facility item for this area',
        'checklistUnknownFacilityItem',
      );
    }
    category = found.fault.category;
    subject = {
      areaCode,
      facilityItemKey: input.facilityItemKey,
      openFaultKey: facilityOpenFaultKey(areaCode, input.facilityItemKey, found.isReading),
      subjectLabel: found.label,
      subjectLabelAr: found.labelAr,
    };
  }

  let locationId: Types.ObjectId | null = null;
  if (areaCode) {
    const area = await ChecklistArea.findOne({ code: areaCode }).select('locationId');
    if (!area) {
      throw faultError(
        400,
        'SLOT_NOT_EXPECTED',
        'Checklist area is not set up yet; run the checklist bootstrap',
        'checklistAreaNotBootstrapped',
      );
    }
    locationId = area.locationId;
  } else if (input.locationId) {
    locationId = new Types.ObjectId(input.locationId);
  }
  if (!locationId) {
    throw faultError(
      400,
      'AREA_REQUIRED',
      'An area (or location) is required for a manual fault',
      'checklistFaultAreaRequired',
    );
  }

  if (!subject) {
    const typeLabels = CHECKLIST_FAULT_TYPE_LABELS[input.faultType];
    subject = {
      areaCode,
      openFaultKey: null,
      subjectLabel: typeLabels.en,
      subjectLabelAr: typeLabels.ar,
    };
  }
  return {
    subject,
    category: category ?? CATEGORY_BY_FAULT_TYPE[input.faultType],
    locationId,
  };
}

export async function createManualFault(
  actor: ChecklistActor,
  input: CreateManualFaultInput,
  now: Date = new Date(),
): Promise<{ status: 200 | 201; body: { fault: SerializedFault; appended: boolean } }> {
  const occurredAt = new Date(input.occurredAt);
  if (Number.isNaN(occurredAt.getTime()) || occurredAt.getTime() > now.getTime()) {
    throw faultError(
      400,
      'OCCURRED_AT_IN_FUTURE',
      'Fault occurrence time cannot be in the future',
      'checklistOccurredAtFuture',
    );
  }
  const resolved = await resolveManualSubject(input);
  assertManualFaultRateLimit(actor.id, now);

  // Open-fault confirm flow (FR-054): warn before appending, never a
  // silent duplicate ticket.
  if (resolved.subject.openFaultKey && input.confirmOccurrenceAppend !== true) {
    const existing = (await FaultReport.findOne({
      openFaultKey: resolved.subject.openFaultKey,
    })) as FaultDocument | null;
    if (existing && !existing.createdInError) {
      const linked = await MaintenanceRequest.findById(existing.maintenanceRequestId)
        .select('status requestNumber');
      if (isOpenRequestStatus(linked?.status)) {
        throw faultError(
          409,
          'OPEN_FAULT_EXISTS',
          `An open fault already exists for this item (${existing.number})`,
          'checklistOpenFaultExists',
          {
            fault: {
              id: existing._id.toString(),
              number: existing.number,
              occurrenceCount: existing.occurrences.length,
              createdAt: existing.createdAt,
              requestNumber: linked?.requestNumber ?? null,
              derivedStatus: deriveFaultFinalStatus(existing, linked?.status),
            },
          },
        );
      }
    }
  }

  const { fault, created } = await withTransaction(async (session) => {
    const reporter = await reporterSnapshot(session, actor);
    return createOrAppendFault(session, {
      actor,
      reporter,
      source: 'MANUAL',
      subject: resolved.subject,
      faultType: input.faultType,
      category: resolved.category,
      description: input.description,
      descriptionEn: input.description,
      occurredAt,
      impactDegree: input.impactDegree,
      affectedServices: input.affectedServices?.trim() || undefined,
      actionsTaken: (input.actionsTaken ?? []).map((action) => ({
        kind: action.kind,
        note: action.note?.trim() || undefined,
      })),
      impact: {
        affectedUsers: input.affectedUsers ?? null,
        expectedDowntime: input.expectedDowntime ?? null,
        workImpact: input.workImpact ?? null,
      },
      locationId: resolved.locationId,
      occurrenceNote: input.description,
      now,
    });
  });

  const context = await loadFaultContext([fault]);
  return {
    status: created ? 201 : 200,
    body: {
      fault: serializeWithContext(fault, context, actor, now),
      appended: !created,
    },
  };
}

// ---------------------------------------------------------------------------
// List / detail / assess / escalate (T033)
// ---------------------------------------------------------------------------

export async function listFaults(actor: ChecklistActor, query: ListFaultsQuery) {
  const { page, limit } = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (query.areaCode) filter.areaCode = query.areaCode;
  if (query.deviceId) filter.deviceId = query.deviceId;
  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from ? { $gte: new Date(query.from) } : {}),
      ...(query.to ? { $lte: new Date(query.to) } : {}),
    };
  }
  const candidates = (await FaultReport.find(filter).sort({
    createdAt: -1,
  })) as FaultDocument[];
  const context = await loadFaultContext(candidates);
  const now = new Date();
  const serialized = candidates
    .map((fault) => serializeWithContext(fault, context, actor, now))
    .filter(
      (fault) =>
        query.derivedStatus === undefined ||
        fault.derivedStatus === query.derivedStatus,
    );
  const pageItems = serialized.slice((page - 1) * limit, page * limit);
  return paginate(pageItems, page, limit, serialized.length);
}

export async function getFault(actor: ChecklistActor, id: string) {
  const fault = (await FaultReport.findById(id)) as FaultDocument | null;
  if (!fault) {
    throw faultError(404, 'NOT_FOUND', 'Fault report not found', 'checklistFaultNotFound');
  }
  const context = await loadFaultContext([fault]);
  return { fault: serializeWithContext(fault, context, actor) };
}

export async function assessFault(
  actor: ChecklistActor,
  id: string,
  input: AssessFaultInput,
  now: Date = new Date(),
) {
  const fault = await withTransaction(async (session) => {
    const found = (await FaultReport.findById(id).session(
      session,
    )) as FaultDocument | null;
    if (!found) {
      throw faultError(404, 'NOT_FOUND', 'Fault report not found', 'checklistFaultNotFound');
    }
    if (input.expectedDowntime !== undefined) {
      found.impact.expectedDowntime = input.expectedDowntime;
    }
    if (input.workImpact !== undefined) {
      found.impact.workImpact = input.workImpact;
    }
    if (input.affectedUsers !== undefined) {
      found.impact.affectedUsers = input.affectedUsers;
    }
    found.impact.assessedBy = new Types.ObjectId(actor.id);
    found.impact.assessedByName = actor.nameAr ?? actor.name;
    found.impact.assessedAt = now;
    if (input.impactDegree && input.impactDegree !== found.impactDegree) {
      found.impactDegree = input.impactDegree;
      // Queue priority follows the assessed impact degree (FR-063 mapping).
      await MaintenanceRequest.updateOne(
        { _id: found.maintenanceRequestId },
        { $set: { priority: PRIORITY_BY_IMPACT[input.impactDegree] } },
        { session },
      );
    }
    await found.save({ session });
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_FAULT_ASSESSED',
        entityType: 'FaultReport',
        entityId: found._id,
        description: `Assessed impact fields on fault ${found.number}`,
        descriptionKey: 'checklistFaultAssessed',
        params: { code: found.number },
        metadata: { fields: Object.keys(input) },
      },
      session,
    );
    return found;
  });
  const context = await loadFaultContext([fault]);
  return { fault: serializeWithContext(fault, context, actor, now) };
}

export async function escalateFault(
  actor: ChecklistActor,
  id: string,
  note: string,
  now: Date = new Date(),
) {
  const fault = await withTransaction(async (session) => {
    const found = (await FaultReport.findById(id).session(
      session,
    )) as FaultDocument | null;
    if (!found) {
      throw faultError(404, 'NOT_FOUND', 'Fault report not found', 'checklistFaultNotFound');
    }
    const linked = await MaintenanceRequest.findById(found.maintenanceRequestId)
      .select('status requestNumber')
      .session(session);
    const derived = deriveFaultFinalStatus(found, linked?.status);
    if (derived === 'CLOSED' || derived === 'CREATED_IN_ERROR' || derived === 'RESOLVED') {
      throw faultError(
        409,
        'FAULT_NOT_OPEN',
        'Only an open fault can be escalated',
        'checklistFaultNotOpen',
      );
    }
    if (currentEscalation(found)) {
      throw faultError(
        409,
        'ALREADY_ESCALATED',
        'This fault is already escalated',
        'checklistFaultAlreadyEscalated',
      );
    }
    found.escalations.push({
      action: 'ESCALATED',
      byId: new Types.ObjectId(actor.id),
      byName: actor.name,
      byNameAr: actor.nameAr,
      byRole: actor.role,
      at: now,
      note,
    });
    await found.save({ session });

    const recipients = await managerAndAdminIds(session, actor.id);
    if (found.reporter.role === 'ENGINEER') {
      recipients.push(found.reporter.userId);
    }
    await notify(
      recipients,
      {
        type: 'CHECKLIST_FAULT_ESCALATED',
        title: 'Fault report escalated',
        message: `${found.number} · ${found.subjectLabel} was escalated`,
        titleKey: 'checklistFaultEscalated',
        messageKey: 'checklistFaultEscalatedMsg',
        params: {
          code: found.number,
          title: { en: found.subjectLabel, ar: found.subjectLabelAr },
        },
        relatedEntityType: 'FaultReport',
        relatedEntityId: found._id,
        linkUrl: `/checklist/faults/${found._id.toString()}`,
      },
      session,
    );
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_FAULT_ESCALATED',
        entityType: 'FaultReport',
        entityId: found._id,
        description: `Escalated fault ${found.number}: ${note}`,
        descriptionKey: 'checklistFaultEscalated',
        params: { code: found.number },
        metadata: { note },
      },
      session,
    );
    return found;
  });
  const context = await loadFaultContext([fault]);
  return { fault: serializeWithContext(fault, context, actor, now) };
}

export async function clearFaultEscalation(
  actor: ChecklistActor,
  id: string,
  note: string | undefined,
  now: Date = new Date(),
) {
  const fault = await withTransaction(async (session) => {
    const found = (await FaultReport.findById(id).session(
      session,
    )) as FaultDocument | null;
    if (!found) {
      throw faultError(404, 'NOT_FOUND', 'Fault report not found', 'checklistFaultNotFound');
    }
    if (!currentEscalation(found)) {
      throw faultError(
        409,
        'NOT_ESCALATED',
        'This fault is not escalated',
        'checklistFaultNotEscalated',
      );
    }
    found.escalations.push({
      action: 'CLEARED',
      byId: new Types.ObjectId(actor.id),
      byName: actor.name,
      byNameAr: actor.nameAr,
      byRole: actor.role,
      at: now,
      note,
    });
    await found.save({ session });
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_FAULT_ESCALATION_CLEARED',
        entityType: 'FaultReport',
        entityId: found._id,
        description: `Cleared escalation on fault ${found.number}`,
        descriptionKey: 'checklistFaultEscalationCleared',
        params: { code: found.number },
        metadata: { note },
      },
      session,
    );
    return found;
  });
  const context = await loadFaultContext([fault]);
  return { fault: serializeWithContext(fault, context, actor, now) };
}

// ---------------------------------------------------------------------------
// Transition writers (T033): request/work-order services call these inside
// their own transactions so openFaultKey/escalation never drift.
// ---------------------------------------------------------------------------

export type FaultTransitionKind =
  | 'COMPLETED'
  | 'CLOSED'
  | 'REJECTED'
  | 'REOPENED'
  | 'CREATED_IN_ERROR';

export async function applyFaultTransition(
  session: ClientSession,
  request: Pick<IMaintenanceRequest, 'faultReportId'> & { _id: Types.ObjectId },
  kind: FaultTransitionKind,
  actor: { id: string; name: string; nameAr?: string; role: string },
  now: Date = new Date(),
): Promise<void> {
  const fault = (await FaultReport.findOne({
    maintenanceRequestId: request._id,
  }).session(session)) as FaultDocument | null;
  if (!fault) return;

  let changed = false;
  // Escalation auto-clears on completion/closure/rejection (FR-064) and on
  // reopen a fresh escalation decision is required.
  if (currentEscalation(fault)) {
    fault.escalations.push({
      action: 'CLEARED',
      byId: new Types.ObjectId(actor.id),
      byName: actor.name,
      byNameAr: actor.nameAr,
      byRole: actor.role,
      at: now,
      note: `Auto-cleared on ${kind.toLowerCase().replace('_', ' ')}`,
    });
    changed = true;
  }
  if (kind === 'CLOSED' || kind === 'REJECTED' || kind === 'CREATED_IN_ERROR') {
    // COMPLETED deliberately keeps the key: a repeat finding while the
    // request awaits confirmation appends an occurrence (FR-047 amended).
    if (fault.openFaultKey) {
      fault.openFaultKey = undefined;
      changed = true;
    }
  }
  if (kind === 'REOPENED' && !fault.openFaultKey && !fault.createdInError) {
    const isReadingKey =
      fault.facilityItemKey !== undefined &&
      fault.areaCode !== undefined &&
      Object.values(CHECKLIST_TEMPLATES).some(
        (template) =>
          template.areaCode === fault.areaCode &&
          template.readings.some(
            (reading) => reading.readingKey === fault.facilityItemKey,
          ),
      );
    const key = fault.deviceId
      ? deviceOpenFaultKey(fault.deviceId)
      : fault.facilityItemKey && fault.areaCode
        ? facilityOpenFaultKey(fault.areaCode, fault.facilityItemKey, isReadingKey)
        : null;
    if (key) {
      const clash = await FaultReport.findOne({ openFaultKey: key })
        .select('_id')
        .session(session);
      if (!clash) {
        fault.openFaultKey = key;
        changed = true;
      }
    }
  }
  if (changed) {
    await fault.save({ session });
  }
}

// ---------------------------------------------------------------------------
// Age notifications (FR-047/FR-050): evaluated on manager/admin login and
// today-board read — there is no scheduler. Dedupe via lastAgeNotifiedAt.
// ---------------------------------------------------------------------------

const AGE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

export async function evaluateFaultAgeNotifications(
  actor: ChecklistActor,
  now: Date = new Date(),
): Promise<number> {
  if (actor.role !== 'MAINTENANCE_MANAGER' && actor.role !== 'SUPER_ADMIN') {
    return 0;
  }
  const threshold = new Date(now.getTime() - AGE_THRESHOLD_MS);
  const candidates = (await FaultReport.find({
    openFaultKey: { $exists: true },
    createdAt: { $lt: threshold },
    $or: [
      { lastAgeNotifiedAt: { $exists: false } },
      { lastAgeNotifiedAt: { $lt: threshold } },
    ],
  })) as FaultDocument[];
  if (candidates.length === 0) return 0;

  const due: FaultDocument[] = [];
  for (const fault of candidates) {
    if (fault.createdInError) continue;
    const linked = await MaintenanceRequest.findById(fault.maintenanceRequestId)
      .select('status');
    if (isOpenRequestStatus(linked?.status)) due.push(fault);
  }
  if (due.length === 0) return 0;

  await withTransaction(async (session) => {
    for (const fault of due) {
      fault.lastAgeNotifiedAt = now;
      await fault.save({ session });
    }
    const recipients = await managerAndAdminIds(session);
    for (const fault of due) {
      await notify(
        recipients,
        {
          type: 'CHECKLIST_FAULT_AGED',
          title: 'Fault report open over 24 hours',
          message: `${fault.number} · ${fault.subjectLabel} is still open (${fault.occurrences.length} occurrences)`,
          titleKey: 'checklistFaultAged',
          messageKey: 'checklistFaultAgedMsg',
          params: {
            code: fault.number,
            title: { en: fault.subjectLabel, ar: fault.subjectLabelAr },
            count: fault.occurrences.length,
          },
          relatedEntityType: 'FaultReport',
          relatedEntityId: fault._id,
          linkUrl: `/checklist/faults/${fault._id.toString()}`,
        },
        session,
      );
    }
    // One audit entry per notification batch (FR-050 amended).
    const first = due[0] as FaultDocument;
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_FAULT_AGE_NOTIFIED',
        entityType: 'FaultReport',
        entityId: first._id,
        description: `Age notifications sent for ${due.length} open fault(s): ${due.map((f) => f.number).join(', ')}`,
        descriptionKey: 'checklistFaultAgeNotified',
        params: { count: due.length },
        metadata: { faultNumbers: due.map((fault) => fault.number) },
      },
      session,
    );
    return true;
  });
  return due.length;
}

// ---------------------------------------------------------------------------
// Created-in-error auto-close + occurrence annotation (Phase 5, FR-046)
// ---------------------------------------------------------------------------

/**
 * Auto-closes a fault ticket whose creating critical finding was
 * corrected or voided away: SYSTEM transition to CLOSED (fault-origin
 * only, open states only — COMPLETED is left for the manager), open
 * work order cancelled with reason «created in error», escalation and
 * openFaultKey released, manager + technician + engineer notified,
 * audited. Returns false when the ticket must not auto-close
 * (already closed/rejected/completed/created-in-error).
 */
export async function autoCloseFaultCreatedInError(
  session: ClientSession,
  fault: FaultDocument,
  actor: ChecklistActor,
  now: Date,
  correctionId?: Types.ObjectId,
): Promise<boolean> {
  if (fault.createdInError) return false;
  const request = (await MaintenanceRequest.findById(
    fault.maintenanceRequestId,
  ).session(session)) as RequestDocument | null;
  if (!request) return false;
  if (!CREATED_IN_ERROR_FROM_STATUSES.includes(request.status)) return false;

  assertCreatedInErrorTransition(request.status);
  request.status = 'CLOSED';
  await request.save({ session });

  let technicianId: Types.ObjectId | undefined;
  if (request.currentWorkOrderId) {
    const workOrder = (await WorkOrder.findById(
      request.currentWorkOrderId,
    ).session(session)) as WorkOrderDocument | null;
    if (
      workOrder &&
      (workOrder.status === 'PENDING_ASSIGNMENT' ||
        workOrder.status === 'ASSIGNED' ||
        workOrder.status === 'IN_PROGRESS')
    ) {
      technicianId = workOrder.assignedTechnicianId;
      workOrder.status = 'CANCELLED';
      workOrder.cancelReason = 'Created in error — the originating checklist finding was corrected or voided';
      workOrder.cancelReasonAr = 'أُنشئ بالخطأ — تم تصحيح أو إلغاء نتيجة القائمة التي أنشأته';
      await workOrder.save({ session });
    }
  }

  fault.createdInError = { at: now, correctionId };
  fault.openFaultKey = undefined;
  if (currentEscalation(fault)) {
    fault.escalations.push({
      action: 'CLEARED',
      byId: new Types.ObjectId(actor.id),
      byName: actor.name,
      byNameAr: actor.nameAr,
      byRole: actor.role,
      at: now,
      note: 'Auto-cleared on created-in-error closure',
    });
  }
  await fault.save({ session });

  const recipients = await managerAndAdminIds(session, actor.id);
  if (technicianId) recipients.push(technicianId);
  if (fault.reporter.role === 'ENGINEER') recipients.push(fault.reporter.userId);
  await notify(
    recipients,
    {
      type: 'CHECKLIST_FAULT_CREATED_IN_ERROR',
      title: 'Fault ticket closed as created in error',
      message: `${fault.number} · ${fault.subjectLabel} was closed because the originating finding was corrected or voided`,
      titleKey: 'checklistFaultCreatedInError',
      messageKey: 'checklistFaultCreatedInErrorMsg',
      params: {
        code: fault.number,
        title: { en: fault.subjectLabel, ar: fault.subjectLabelAr },
      },
      relatedEntityType: 'FaultReport',
      relatedEntityId: fault._id,
      linkUrl: `/checklist/faults/${fault._id.toString()}`,
    },
    session,
  );
  await logActivity(
    {
      actorId: actor.id,
      actorName: actor.name,
      actorNameAr: actor.nameAr,
      actorRole: actor.role,
      action: 'CHECKLIST_FAULT_AUTO_CLOSED_CREATED_IN_ERROR',
      entityType: 'FaultReport',
      entityId: fault._id,
      description: `Auto-closed fault ${fault.number} as created in error (request ${request.requestNumber})`,
      descriptionKey: 'checklistFaultCreatedInError',
      params: { code: fault.number },
      metadata: {
        correctionId: correctionId?.toString(),
        maintenanceRequestId: request._id.toString(),
        requestNumber: request.requestNumber,
      },
    },
    session,
  );
  return true;
}

/**
 * Occurrence-only annotation (FR-046/data-model): when a correction or
 * void removes criticality from a finding that only appended an
 * occurrence to an existing fault, the fault is annotated — never
 * auto-closed, because other findings still stand behind it.
 */
export async function annotateFaultOccurrenceRemoved(
  session: ClientSession,
  fault: FaultDocument,
  actor: ChecklistActor,
  now: Date,
  note: string,
): Promise<void> {
  fault.occurrences.push({
    at: now,
    note,
    reportedBy: new Types.ObjectId(actor.id),
    reportedByName: actor.name,
    reportedByNameAr: actor.nameAr,
  });
  await fault.save({ session });
  await logActivity(
    {
      actorId: actor.id,
      actorName: actor.name,
      actorNameAr: actor.nameAr,
      actorRole: actor.role,
      action: 'CHECKLIST_FAULT_OCCURRENCE_ANNOTATED',
      entityType: 'FaultReport',
      entityId: fault._id,
      description: `Annotated fault ${fault.number}: a corrected/voided occurrence no longer stands`,
      descriptionKey: 'checklistFaultOccurrenceAnnotated',
      params: { code: fault.number },
      metadata: { note },
    },
    session,
  );
}

export interface AmendmentFaultInput {
  description: string;
  impactDegree: ChecklistImpactDegree;
  deviceId?: string;
  facilityItemKey?: string;
}

/**
 * Amendment-raised fault (FR-052): manager/admin amendment may raise a
 * linked fault under the same create-or-append rules, source AMENDMENT.
 */
export async function raiseFaultFromAmendment(
  session: ClientSession,
  submission: IChecklistSubmission & { _id: Types.ObjectId },
  actor: ChecklistActor,
  input: AmendmentFaultInput,
  now: Date,
): Promise<FaultDocument> {
  const area = await ChecklistArea.findOne({ code: submission.areaCode })
    .select('locationId')
    .session(session);
  if (!area) throw new Error(`Checklist area ${submission.areaCode} missing`);
  const reporter = await reporterSnapshot(session, actor);

  let subject: FaultSubject;
  let mapping: FaultMapping = { faultType: 'OTHER', category: 'General Maintenance' };
  if (input.deviceId) {
    const device = await ChecklistDevice.findById(input.deviceId).session(session);
    if (!device || device.areaCode !== submission.areaCode) {
      throw faultError(
        400,
        'DEVICE_NOT_IN_AREA',
        'The selected device does not belong to this check area',
        'checklistDeviceNotInArea',
      );
    }
    mapping = deviceFaultMapping(device);
    subject = {
      areaCode: submission.areaCode,
      deviceId: device._id,
      openFaultKey: deviceOpenFaultKey(device._id),
      subjectLabel: device.name,
      subjectLabelAr: device.nameAr,
    };
  } else if (input.facilityItemKey) {
    const definition = CHECKLIST_TEMPLATES[submission.templateCode];
    const facility = definition.facilityItems.find(
      (entry) => entry.itemKey === input.facilityItemKey,
    );
    const reading = definition.readings.find(
      (entry) => entry.readingKey === input.facilityItemKey,
    );
    const found = facility ?? reading;
    if (!found) {
      throw faultError(
        400,
        'UNKNOWN_FACILITY_ITEM',
        'Unknown facility item for this template',
        'checklistUnknownFacilityItem',
      );
    }
    mapping = found.fault;
    subject = {
      areaCode: submission.areaCode,
      facilityItemKey: input.facilityItemKey,
      openFaultKey: facilityOpenFaultKey(
        submission.areaCode,
        input.facilityItemKey,
        Boolean(reading),
      ),
      subjectLabel: found.label,
      subjectLabelAr: found.labelAr,
    };
  } else {
    subject = {
      areaCode: submission.areaCode,
      openFaultKey: null,
      subjectLabel: CHECKLIST_AREA_LABELS[submission.areaCode].en,
      subjectLabelAr: CHECKLIST_AREA_LABELS[submission.areaCode].ar,
    };
  }

  const { fault } = await createOrAppendFault(session, {
    actor,
    reporter,
    source: 'AMENDMENT',
    subject,
    checklistSubmissionId: submission._id,
    faultType: mapping.faultType,
    category: mapping.category,
    description: input.description,
    descriptionEn: input.description,
    occurredAt: now,
    impactDegree: input.impactDegree,
    affectedServices: `${subject.subjectLabelAr} — ${CHECKLIST_AREA_LABELS[submission.areaCode].ar}`,
    actionsTaken: [],
    impact: { affectedUsers: null, expectedDowntime: null, workImpact: null },
    locationId: area.locationId,
    occurrenceNote: input.description,
    now,
  });
  return fault;
}
