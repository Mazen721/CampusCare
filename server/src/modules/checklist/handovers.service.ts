import { Types, type ClientSession, type HydratedDocument } from 'mongoose';
import {
  CHECKLIST_AREA_LABELS,
  HANDOVER_AREA_STATE_LABELS,
  HANDOVER_STATUS_LABELS,
  type ChecklistAreaCode,
  type Role,
} from '../../config/constants';
import { logActivity } from '../../shared/services/activityLog.service';
import { nextNumber } from '../../shared/services/counter.service';
import { notify } from '../../shared/services/notification.service';
import {
  assertHandoverCloneable,
  assertHandoverTransition,
} from '../../shared/state-machines/handover.sm';
import { ApiError } from '../../shared/utils/ApiError';
import { cairoDateString } from '../../shared/utils/cairoTime';
import { paginate, parsePagination } from '../../shared/utils/paginate';
import { withTransaction } from '../../shared/utils/withTransaction';
import { User } from '../auth/user.model';
import { Location } from '../locations/location.model';
import { serializeLocation } from '../locations/location.service';
import { ChecklistArea } from './area.model';
import type { ChecklistActor } from './checklist.service';
import { ChecklistDevice, type IChecklistDevice } from './device.model';
import {
  HandoverRecord,
  type IHandoverDeviceCondition,
  type IHandoverKpi,
  type IHandoverMaintenanceTask,
  type IHandoverOperationalCheck,
  type IHandoverParty,
  type IHandoverReceivingParty,
  type IHandoverRecord,
} from './handover.model';
import {
  HANDOVER_KPI_DEFINITIONS,
  HANDOVER_MAINTENANCE_TASKS,
  HANDOVER_OPERATIONAL_CHECKS,
  handoverKpiAttained,
} from './templates';
import type {
  CreateHandoverAmendmentInput,
  CreateHandoverInput,
  ListHandoversQuery,
  RejectHandoverInput,
  UpdateHandoverInput,
  WithdrawHandoverInput,
} from './checklist.validation';

/**
 * Handover minutes lifecycle (spec 003 Phase 6, FR-027–FR-030/FR-053).
 *
 * Creator is ENGINEER or MANAGER; the receiver accepts with his own account
 * or is an external party with a paper-signature marker; the approver is a
 * MANAGER/ADMIN who is neither creator nor either party. Approval merges
 * draft device conditions with the live registry and freezes the snapshot.
 * Every write is transactional and audited (FR-056).
 */

type HandoverDocument = HydratedDocument<IHandoverRecord>;
type DeviceDocument = IChecklistDevice & { _id: Types.ObjectId };

function handoverError(
  status: number,
  code: string,
  message: string,
  messageKey: string,
  details?: unknown,
): ApiError {
  return new ApiError(status, code, message, messageKey, undefined, details);
}

function invalid(message: string, details?: unknown): ApiError {
  return handoverError(
    400,
    'HANDOVER_INVALID',
    message,
    'checklistHandoverInvalid',
    details,
  );
}

function actorNameAr(actor: ChecklistActor): string {
  return actor.nameAr ?? actor.name;
}

async function audit(
  actor: ChecklistActor,
  record: HandoverDocument,
  action: string,
  description: string,
  descriptionKey: string,
  session: ClientSession,
  metadata?: Record<string, unknown>,
): Promise<void> {
  await logActivity(
    {
      actorId: actor.id,
      actorName: actor.name,
      actorNameAr: actor.nameAr,
      actorRole: actor.role,
      action,
      entityType: 'HandoverRecord',
      entityId: record._id,
      description,
      descriptionKey,
      params: { code: record.number },
      metadata,
    },
    session,
  );
}

async function eligibleApproverIds(
  record: Pick<IHandoverRecord, 'createdBy' | 'handingOver' | 'receiving'>,
  session: ClientSession,
): Promise<string[]> {
  const excluded = new Set(
    [
      record.createdBy?.toString(),
      record.handingOver.userId?.toString(),
      record.receiving.userId?.toString(),
    ].filter(Boolean),
  );
  const users = await User.find({
    role: { $in: ['MAINTENANCE_MANAGER', 'SUPER_ADMIN'] },
    isActive: true,
  })
    .select('_id')
    .session(session);
  return users
    .map((user) => user._id.toString())
    .filter((id) => !excluded.has(id));
}

async function notifyHandover(
  recipientIds: Array<string | Types.ObjectId | undefined>,
  record: HandoverDocument,
  type: string,
  title: string,
  message: string,
  titleKey: string,
  messageKey: string,
  session: ClientSession,
): Promise<void> {
  const recipients = [
    ...new Set(
      recipientIds
        .filter((id): id is string | Types.ObjectId => Boolean(id))
        .map((id) => id.toString()),
    ),
  ];
  if (recipients.length === 0) return;
  await notify(
    recipients,
    {
      type,
      title,
      message,
      titleKey,
      messageKey,
      params: { code: record.number },
      relatedEntityType: 'HandoverRecord',
      relatedEntityId: record._id,
      linkUrl: `/checklist/handovers/${record._id.toString()}`,
    },
    session,
  );
}

async function notifyPending(
  record: HandoverDocument,
  session: ClientSession,
): Promise<void> {
  const approvers = await eligibleApproverIds(record, session);
  await notifyHandover(
    approvers,
    record,
    'HANDOVER_PENDING_APPROVAL',
    'Handover minutes pending approval',
    `Handover ${record.number} is pending approval`,
    'checklistHandoverPending',
    'checklistHandoverPendingMsg',
    session,
  );
  if (
    record.receiving.acceptance.mode === 'ACCOUNT' &&
    !record.receiving.acceptance.acceptedAt &&
    record.receiving.userId
  ) {
    await notifyHandover(
      [record.receiving.userId],
      record,
      'HANDOVER_PENDING_APPROVAL',
      'Handover acceptance requested',
      `Your acceptance is requested on handover ${record.number}`,
      'checklistHandoverAcceptanceRequested',
      'checklistHandoverAcceptanceRequestedMsg',
      session,
    );
  }
}

// ---------------------------------------------------------------------------
// Validation / construction helpers
// ---------------------------------------------------------------------------

interface PartyInput {
  userId?: string;
  name?: string;
  nameAr?: string;
}

async function resolveParty(
  input: PartyInput,
  kind: 'handingOver' | 'receiving',
  session: ClientSession,
): Promise<IHandoverParty> {
  if (!input.userId) {
    if (!input.name) throw invalid(`The ${kind} party needs a recorded name`);
    return { name: input.name, nameAr: input.nameAr ?? input.name };
  }
  const user = await User.findById(input.userId)
    .select('name nameAr role isActive')
    .session(session);
  if (!user || !user.isActive) {
    throw invalid(`The ${kind} party account is not an active user`);
  }
  const allowed: Role[] =
    kind === 'receiving'
      ? ['ENGINEER', 'MAINTENANCE_MANAGER']
      : ['ENGINEER', 'MAINTENANCE_MANAGER', 'SUPER_ADMIN'];
  if (!allowed.includes(user.role)) {
    throw invalid(
      kind === 'receiving'
        ? 'The receiving account must be an engineer or maintenance manager'
        : 'The handing-over account must belong to the checklist module',
    );
  }
  return {
    userId: user._id,
    name: user.name,
    nameAr: user.nameAr ?? user.name,
    role: user.role,
  };
}

function validateDates(input: {
  issueDate: string;
  handoverDate: string;
  receivingDate: string;
  kpiPeriodStart: string;
  kpiPeriodEnd: string;
}): void {
  const today = cairoDateString();
  const dateFields = [
    'issueDate',
    'handoverDate',
    'receivingDate',
    'kpiPeriodStart',
    'kpiPeriodEnd',
  ] as const;
  for (const field of dateFields) {
    const value = input[field];
    if (value > today) {
      throw invalid(`${field} cannot be in the future`, { field, value });
    }
  }
  if (input.receivingDate < input.handoverDate) {
    throw invalid('receivingDate cannot be before handoverDate');
  }
  if (input.kpiPeriodEnd < input.kpiPeriodStart) {
    throw invalid('kpiPeriodEnd cannot be before kpiPeriodStart');
  }
}

function exactSet<T extends { [key: string]: unknown }>(
  answers: T[],
  keyField: string,
  definitions: Array<{ key: string }>,
  label: string,
): Map<string, T> {
  const byKey = new Map<string, T>();
  for (const answer of answers) {
    const key = String(answer[keyField]);
    if (byKey.has(key)) throw invalid(`Duplicate ${label} key: ${key}`);
    byKey.set(key, answer);
  }
  const expected = definitions.map((definition) => definition.key);
  const missing = expected.filter((key) => !byKey.has(key));
  const extra = [...byKey.keys()].filter((key) => !expected.includes(key));
  if (missing.length > 0 || extra.length > 0) {
    throw invalid(`The ${label} set must match the handover definition exactly`, {
      missing,
      extra,
    });
  }
  return byKey;
}

function buildMaintenanceTasks(
  areaCode: ChecklistAreaCode,
  answers: CreateHandoverInput['maintenanceTasks'],
): IHandoverMaintenanceTask[] {
  const definitions = HANDOVER_MAINTENANCE_TASKS[areaCode];
  const byKey = exactSet(answers, 'taskKey', definitions, 'maintenance task');
  return definitions.map((definition) => {
    const answer = byKey.get(definition.key)!;
    return {
      taskKey: definition.key,
      label: definition.label,
      labelAr: definition.labelAr,
      done: answer.done,
      notes: answer.notes,
    };
  });
}

function buildOperationalChecks(
  areaCode: ChecklistAreaCode,
  answers: CreateHandoverInput['operationalChecks'],
): IHandoverOperationalCheck[] {
  const definitions = HANDOVER_OPERATIONAL_CHECKS[areaCode];
  const byKey = exactSet(answers, 'checkKey', definitions, 'operational check');
  return definitions.map((definition) => {
    const answer = byKey.get(definition.key)!;
    return {
      checkKey: definition.key,
      label: definition.label,
      labelAr: definition.labelAr,
      state: answer.state,
      notes: answer.notes,
    };
  });
}

function buildKpis(answers: CreateHandoverInput['kpis']): IHandoverKpi[] {
  const byKey = exactSet(
    answers,
    'kpiKey',
    HANDOVER_KPI_DEFINITIONS.map((definition) => ({ key: definition.kpiKey })),
    'KPI',
  );
  return HANDOVER_KPI_DEFINITIONS.map((definition) => {
    const answer = byKey.get(definition.kpiKey)!;
    if (answer.value < definition.bandMin || answer.value > definition.bandMax) {
      throw invalid(
        `${definition.label} must be between ${definition.bandMin} and ${definition.bandMax} ${definition.unit}`,
        { kpiKey: definition.kpiKey, value: answer.value },
      );
    }
    return {
      kpiKey: definition.kpiKey,
      label: definition.label,
      labelAr: definition.labelAr,
      value: answer.value,
      unit: definition.unit,
      target: definition.target,
      targetAr: definition.targetAr,
      attained: handoverKpiAttained(definition.kpiKey, answer.value),
      selfReported: true as const,
    };
  });
}

function snapshotDevice(
  device: DeviceDocument,
  condition: IHandoverDeviceCondition['condition'],
  notes?: string,
): IHandoverDeviceCondition {
  return {
    deviceId: device._id,
    name: device.name,
    nameAr: device.nameAr,
    category: device.category,
    categoryAr: device.categoryAr,
    granularity: device.granularity,
    model: device.model,
    serialNumber: device.serialNumber,
    quantity: device.quantity,
    condition: condition ?? null,
    notes,
    isActive: device.isActive,
    deactivated: !device.isActive,
  };
}

async function areaDevices(
  areaCode: ChecklistAreaCode,
  session?: ClientSession,
): Promise<DeviceDocument[]> {
  const devices = await ChecklistDevice.find({ areaCode })
    .sort({ sortOrder: 1, name: 1 })
    .session(session ?? null);
  return devices as DeviceDocument[];
}

async function buildDraftDeviceConditions(
  areaCode: ChecklistAreaCode,
  answers: CreateHandoverInput['deviceConditions'],
  session: ClientSession,
): Promise<IHandoverDeviceCondition[]> {
  const devices = await areaDevices(areaCode, session);
  const byId = new Map(devices.map((device) => [device._id.toString(), device]));
  const seen = new Set<string>();
  const rows: IHandoverDeviceCondition[] = [];
  for (const answer of answers) {
    if (seen.has(answer.deviceId)) {
      throw invalid(`Duplicate device condition: ${answer.deviceId}`);
    }
    seen.add(answer.deviceId);
    const device = byId.get(answer.deviceId);
    if (!device) {
      throw handoverError(
        400,
        'DEVICE_NOT_IN_AREA',
        'A listed device does not belong to the handover area',
        'checklistDeviceNotInArea',
        { deviceId: answer.deviceId },
      );
    }
    rows.push(snapshotDevice(device, answer.condition, answer.notes));
  }
  return rows;
}

/**
 * Pending-draft view / approval merge (FR-053 amendment): draft rows keep
 * their recorded condition+notes but take live custody fields; active
 * registry devices added since the draft appear with condition unset;
 * deactivated draft devices stay listed and are marked deactivated.
 */
async function mergedDeviceConditions(
  record: IHandoverRecord,
  session?: ClientSession,
): Promise<IHandoverDeviceCondition[]> {
  const devices = await areaDevices(record.areaCode, session);
  const draftById = new Map(
    record.deviceConditions.map((row) => [row.deviceId.toString(), row]),
  );
  const rows: IHandoverDeviceCondition[] = [];
  for (const device of devices) {
    const draft = draftById.get(device._id.toString());
    if (!draft && !device.isActive) continue;
    rows.push(snapshotDevice(device, draft?.condition ?? null, draft?.notes));
  }
  // A draft row whose device vanished from the registry query (defensive;
  // devices are deactivated, never deleted) stays visible as recorded.
  const liveIds = new Set(devices.map((device) => device._id.toString()));
  for (const draft of record.deviceConditions) {
    if (!liveIds.has(draft.deviceId.toString())) rows.push(draft);
  }
  return rows;
}

async function requireArea(
  areaCode: ChecklistAreaCode,
  session: ClientSession,
) {
  const area = await ChecklistArea.findOne({ code: areaCode }).session(session);
  if (!area) {
    throw handoverError(
      400,
      'CHECKLIST_AREA_NOT_BOOTSTRAPPED',
      'The checklist area is not set up yet',
      'checklistAreaNotBootstrapped',
    );
  }
  return area;
}

function assertLocationMatches(
  inputLocationId: string | undefined,
  areaLocationId: Types.ObjectId,
): Types.ObjectId {
  if (inputLocationId && inputLocationId !== areaLocationId.toString()) {
    throw invalid('The handover location must be the area location');
  }
  return areaLocationId;
}

async function buildParties(
  input: Pick<CreateHandoverInput, 'handingOver' | 'receiving'>,
  session: ClientSession,
  previous?: IHandoverRecord,
): Promise<{
  handingOver: IHandoverParty;
  receiving: IHandoverReceivingParty;
}> {
  const handingOver = await resolveParty(input.handingOver, 'handingOver', session);
  const receivingBase = await resolveParty(input.receiving, 'receiving', session);
  if (
    handingOver.userId &&
    receivingBase.userId &&
    handingOver.userId.toString() === receivingBase.userId.toString()
  ) {
    throw invalid('The handing-over and receiving parties cannot be the same account');
  }
  const previousAcceptance = previous?.receiving.acceptance;
  const sameReceiver =
    previous &&
    previous.receiving.acceptance.mode === input.receiving.acceptanceMode &&
    (previous.receiving.userId?.toString() ?? '') ===
      (receivingBase.userId?.toString() ?? '') &&
    previous.receiving.name === receivingBase.name;
  const receiving: IHandoverReceivingParty = {
    ...receivingBase,
    acceptance:
      sameReceiver && previousAcceptance
        ? previousAcceptance
        : { mode: input.receiving.acceptanceMode },
  };
  return { handingOver, receiving };
}

// ---------------------------------------------------------------------------
// Serialization (field-by-field; amendments stripped for engineers, FR-048)
// ---------------------------------------------------------------------------

function serializeParty(party: IHandoverParty) {
  return {
    userId: party.userId?.toString() ?? null,
    name: party.name,
    nameAr: party.nameAr ?? party.name,
    role: party.role ?? null,
  };
}

function serializeDeviceCondition(row: IHandoverDeviceCondition) {
  return {
    deviceId: row.deviceId.toString(),
    name: row.name,
    nameAr: row.nameAr,
    category: row.category,
    categoryAr: row.categoryAr,
    granularity: row.granularity,
    model: row.model,
    serialNumber: row.serialNumber,
    quantity: row.quantity ?? null,
    condition: row.condition ?? null,
    notes: row.notes ?? null,
    isActive: row.isActive,
    deactivated: row.deactivated,
  };
}

function permissionsFor(actor: ChecklistActor, record: IHandoverRecord) {
  const isCreator = record.createdBy.toString() === actor.id;
  const isParty =
    record.handingOver.userId?.toString() === actor.id ||
    record.receiving.userId?.toString() === actor.id;
  const isApproverRole =
    actor.role === 'MAINTENANCE_MANAGER' || actor.role === 'SUPER_ADMIN';
  const pending = record.status === 'PENDING_APPROVAL';
  return {
    canEdit: pending && isCreator,
    canWithdraw: pending && isCreator,
    canAccept:
      pending &&
      record.receiving.acceptance.mode === 'ACCOUNT' &&
      record.receiving.userId?.toString() === actor.id &&
      !record.receiving.acceptance.acceptedAt,
    canApprove: pending && isApproverRole && !isCreator && !isParty,
    canReject: pending && isApproverRole && !isCreator && !isParty,
    canClone: record.status === 'REJECTED' && isCreator,
    canAmend: record.status === 'APPROVED' && isApproverRole,
  };
}

async function serializeHandover(
  actor: ChecklistActor,
  record: HandoverDocument,
  detail: boolean,
) {
  const areaLabels = CHECKLIST_AREA_LABELS[record.areaCode];
  const statusLabels = HANDOVER_STATUS_LABELS[record.status];
  const areaStateLabels = HANDOVER_AREA_STATE_LABELS[record.areaState];
  const location = await Location.findById(record.locationId);
  const base = {
    id: record._id.toString(),
    number: record.number,
    areaCode: record.areaCode,
    areaLabel: areaLabels.en,
    areaLabelAr: areaLabels.ar,
    status: record.status,
    statusLabel: statusLabels.en,
    statusLabelAr: statusLabels.ar,
    pendingApproval: record.status === 'PENDING_APPROVAL',
    createdBy: record.createdBy.toString(),
    createdByName: record.createdByName,
    createdByNameAr: record.createdByNameAr,
    createdByRole: record.createdByRole,
    clonedFromId: record.clonedFromId?.toString() ?? null,
    issueDate: record.issueDate,
    issuingParty: record.issuingParty,
    assignmentReference: record.assignmentReference ?? null,
    handoverDate: record.handoverDate,
    receivingDate: record.receivingDate,
    department: record.department,
    locationId: record.locationId.toString(),
    location: location ? serializeLocation(location) : null,
    handingOver: serializeParty(record.handingOver),
    receiving: {
      ...serializeParty(record.receiving),
      acceptance: {
        mode: record.receiving.acceptance.mode,
        acceptedById:
          record.receiving.acceptance.acceptedById?.toString() ?? null,
        acceptedByName: record.receiving.acceptance.acceptedByName ?? null,
        acceptedByNameAr:
          record.receiving.acceptance.acceptedByNameAr ?? null,
        acceptedAt: record.receiving.acceptance.acceptedAt ?? null,
        externalPaperMarker:
          record.receiving.acceptance.mode === 'EXTERNAL_PAPER'
            ? 'توقيع ورقي — طرف خارجي'
            : null,
      },
    },
    recordType: record.recordType,
    purpose: record.purpose,
    areaState: record.areaState,
    areaStateLabel: areaStateLabels.en,
    areaStateLabelAr: areaStateLabels.ar,
    generalNotes: record.generalNotes ?? null,
    kpiSourceNote: record.kpiSourceNote,
    kpiPeriodStart: record.kpiPeriodStart,
    kpiPeriodEnd: record.kpiPeriodEnd,
    undertakings: record.undertakings ?? null,
    notesRecommendations: record.notesRecommendations ?? null,
    approval: record.approval
      ? {
          approverId: record.approval.approverId?.toString() ?? null,
          approverName: record.approval.approverName ?? null,
          approverNameAr: record.approval.approverNameAr ?? null,
          approverRole: record.approval.approverRole ?? null,
          at: record.approval.at ?? null,
          decision: record.approval.decision ?? null,
          rejectionReason: record.approval.rejectionReason ?? null,
        }
      : null,
    withdrawn: record.withdrawn
      ? {
          byId: record.withdrawn.byId.toString(),
          byName: record.withdrawn.byName,
          byNameAr: record.withdrawn.byNameAr,
          at: record.withdrawn.at,
          reason: record.withdrawn.reason ?? null,
        }
      : null,
    seeded: record.seeded,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    permissions: permissionsFor(actor, record),
  };
  if (!detail) return base;

  const deviceConditions =
    record.status === 'PENDING_APPROVAL'
      ? await mergedDeviceConditions(record)
      : record.deviceConditions;
  const unsetDevices = deviceConditions.filter((row) => !row.condition);
  const approvalBlockers: string[] = [];
  if (record.status === 'PENDING_APPROVAL') {
    if (
      record.receiving.acceptance.mode === 'ACCOUNT' &&
      !record.receiving.acceptance.acceptedAt
    ) {
      approvalBlockers.push('RECEIVER_ACCEPTANCE_REQUIRED');
    }
    if (unsetDevices.length > 0) {
      approvalBlockers.push('DEVICE_CONDITION_UNSET');
    }
  }
  return {
    ...base,
    deviceConditions: deviceConditions.map(serializeDeviceCondition),
    maintenanceTasks: record.maintenanceTasks.map((task) => ({
      taskKey: task.taskKey,
      label: task.label,
      labelAr: task.labelAr,
      done: task.done,
      notes: task.notes ?? null,
    })),
    operationalChecks: record.operationalChecks.map((check) => ({
      checkKey: check.checkKey,
      label: check.label,
      labelAr: check.labelAr,
      state: check.state,
      notes: check.notes ?? null,
    })),
    kpis: record.kpis.map((kpi) => ({
      kpiKey: kpi.kpiKey,
      label: kpi.label,
      labelAr: kpi.labelAr,
      value: kpi.value,
      unit: kpi.unit,
      target: kpi.target,
      targetAr: kpi.targetAr,
      attained: kpi.attained,
      selfReported: true as const,
    })),
    approvalBlockers,
    unsetDeviceIds: unsetDevices.map((row) => row.deviceId.toString()),
    // Amendment notes are manager/admin only (FR-048): the key is absent
    // entirely for engineers, not merely emptied.
    ...(actor.role === 'ENGINEER'
      ? {}
      : {
          amendments: record.amendments.map((amendment) => ({
            authorId: amendment.authorId.toString(),
            authorName: amendment.authorName,
            authorNameAr: amendment.authorNameAr,
            authorRole: amendment.authorRole,
            at: amendment.at,
            text: amendment.text,
          })),
        }),
  };
}

async function requireHandover(
  id: string,
  session?: ClientSession,
): Promise<HandoverDocument> {
  const record = await HandoverRecord.findById(id).session(session ?? null);
  if (!record) {
    throw handoverError(
      404,
      'HANDOVER_NOT_FOUND',
      'The handover record was not found',
      'checklistHandoverNotFound',
    );
  }
  return record;
}

function assertCreator(actor: ChecklistActor, record: IHandoverRecord): void {
  if (record.createdBy.toString() !== actor.id) {
    throw handoverError(
      403,
      'HANDOVER_CREATOR_ONLY',
      'Only the handover creator can perform this action',
      'checklistHandoverCreatorOnly',
    );
  }
}

function assertSeparationOfDuties(
  actor: ChecklistActor,
  record: IHandoverRecord,
): void {
  const partyIds = [
    record.createdBy.toString(),
    record.handingOver.userId?.toString(),
    record.receiving.userId?.toString(),
  ];
  if (partyIds.includes(actor.id)) {
    throw handoverError(
      403,
      'HANDOVER_SEPARATION_OF_DUTIES',
      'The approver cannot be the creator or either handover party',
      'checklistHandoverSeparationOfDuties',
    );
  }
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

export async function listHandovers(
  actor: ChecklistActor,
  query: ListHandoversQuery,
) {
  const { page, limit } = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (query.areaCode) filter.areaCode = query.areaCode;
  if (query.status) filter.status = query.status;
  const [records, total] = await Promise.all([
    HandoverRecord.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    HandoverRecord.countDocuments(filter),
  ]);
  const data = await Promise.all(
    records.map((record) => serializeHandover(actor, record, false)),
  );
  return paginate(data, page, limit, total);
}

export async function getHandover(actor: ChecklistActor, id: string) {
  const record = await requireHandover(id);
  return { handover: await serializeHandover(actor, record, true) };
}

export async function createHandover(
  actor: ChecklistActor,
  input: CreateHandoverInput,
) {
  const record = await withTransaction(async (session) => {
    const area = await requireArea(input.areaCode, session);
    validateDates(input);
    const parties = await buildParties(input, session);
    const [created] = await HandoverRecord.create(
      [
        {
          number: await nextNumber('HND', session),
          areaCode: input.areaCode,
          status: 'PENDING_APPROVAL',
          createdBy: actor.id,
          createdByName: actor.name,
          createdByNameAr: actorNameAr(actor),
          createdByRole: actor.role,
          issueDate: input.issueDate,
          issuingParty: input.issuingParty,
          assignmentReference: input.assignmentReference,
          handoverDate: input.handoverDate,
          receivingDate: input.receivingDate,
          department: input.department,
          locationId: assertLocationMatches(input.locationId, area.locationId),
          ...parties,
          recordType: input.recordType,
          purpose: input.purpose,
          areaState: input.areaState,
          generalNotes: input.generalNotes,
          deviceConditions: await buildDraftDeviceConditions(
            input.areaCode,
            input.deviceConditions,
            session,
          ),
          maintenanceTasks: buildMaintenanceTasks(
            input.areaCode,
            input.maintenanceTasks,
          ),
          operationalChecks: buildOperationalChecks(
            input.areaCode,
            input.operationalChecks,
          ),
          kpis: buildKpis(input.kpis),
          kpiSourceNote: input.kpiSourceNote,
          kpiPeriodStart: input.kpiPeriodStart,
          kpiPeriodEnd: input.kpiPeriodEnd,
          undertakings: input.undertakings,
          notesRecommendations: input.notesRecommendations,
          amendments: [],
          seeded: false,
        },
      ],
      { session },
    );
    if (!created) throw new Error('Unable to create handover record');
    await audit(
      actor,
      created,
      'CHECKLIST_HANDOVER_CREATED',
      `Created handover ${created.number}`,
      'checklistHandoverCreated',
      session,
      { areaCode: created.areaCode },
    );
    await notifyPending(created, session);
    return created;
  });
  return { handover: await serializeHandover(actor, record, true) };
}

export async function updateHandover(
  actor: ChecklistActor,
  id: string,
  input: UpdateHandoverInput,
) {
  const record = await withTransaction(async (session) => {
    const found = await requireHandover(id, session);
    assertCreator(actor, found);
    assertHandoverTransition(found.status, 'EDIT', 'CREATOR');
    const area = await requireArea(found.areaCode, session);

    const mergedDates = {
      issueDate: input.issueDate ?? found.issueDate,
      handoverDate: input.handoverDate ?? found.handoverDate,
      receivingDate: input.receivingDate ?? found.receivingDate,
      kpiPeriodStart: input.kpiPeriodStart ?? found.kpiPeriodStart,
      kpiPeriodEnd: input.kpiPeriodEnd ?? found.kpiPeriodEnd,
    };
    validateDates(mergedDates);

    if (input.handingOver || input.receiving) {
      const parties = await buildParties(
        {
          handingOver:
            input.handingOver ??
            ({
              userId: found.handingOver.userId?.toString(),
              name: found.handingOver.name,
              nameAr: found.handingOver.nameAr,
            } satisfies PartyInput),
          receiving:
            input.receiving ??
            ({
              userId: found.receiving.userId?.toString(),
              name: found.receiving.name,
              nameAr: found.receiving.nameAr,
              acceptanceMode: found.receiving.acceptance.mode,
            } satisfies CreateHandoverInput['receiving']),
        },
        session,
        found,
      );
      found.handingOver = parties.handingOver;
      found.receiving = parties.receiving;
    }

    Object.assign(found, mergedDates, {
      issuingParty: input.issuingParty ?? found.issuingParty,
      assignmentReference:
        input.assignmentReference ?? found.assignmentReference,
      department: input.department ?? found.department,
      locationId: assertLocationMatches(input.locationId, area.locationId),
      recordType: input.recordType ?? found.recordType,
      purpose: input.purpose ?? found.purpose,
      areaState: input.areaState ?? found.areaState,
      generalNotes: input.generalNotes ?? found.generalNotes,
      kpiSourceNote: input.kpiSourceNote ?? found.kpiSourceNote,
      undertakings: input.undertakings ?? found.undertakings,
      notesRecommendations:
        input.notesRecommendations ?? found.notesRecommendations,
    });

    if (input.deviceConditions) {
      const updates = await buildDraftDeviceConditions(
        found.areaCode,
        input.deviceConditions,
        session,
      );
      const byId = new Map(
        found.deviceConditions.map((row) => [row.deviceId.toString(), row]),
      );
      for (const update of updates) byId.set(update.deviceId.toString(), update);
      found.deviceConditions = [...byId.values()];
    }
    if (input.maintenanceTasks) {
      found.maintenanceTasks = buildMaintenanceTasks(
        found.areaCode,
        input.maintenanceTasks,
      );
    }
    if (input.operationalChecks) {
      found.operationalChecks = buildOperationalChecks(
        found.areaCode,
        input.operationalChecks,
      );
    }
    if (input.kpis) found.kpis = buildKpis(input.kpis);

    await found.save({ session });
    await audit(
      actor,
      found,
      'CHECKLIST_HANDOVER_EDITED',
      `Edited handover ${found.number}`,
      'checklistHandoverEdited',
      session,
      { fields: Object.keys(input) },
    );
    return found;
  });
  return { handover: await serializeHandover(actor, record, true) };
}

export async function withdrawHandover(
  actor: ChecklistActor,
  id: string,
  input: WithdrawHandoverInput,
) {
  const record = await withTransaction(async (session) => {
    const found = await requireHandover(id, session);
    assertCreator(actor, found);
    assertHandoverTransition(found.status, 'WITHDRAW', 'CREATOR');
    found.status = 'WITHDRAWN';
    found.withdrawn = {
      byId: new Types.ObjectId(actor.id),
      byName: actor.name,
      byNameAr: actorNameAr(actor),
      at: new Date(),
      reason: input.reason,
    };
    await found.save({ session });
    await audit(
      actor,
      found,
      'CHECKLIST_HANDOVER_WITHDRAWN',
      `Withdrew handover ${found.number}`,
      'checklistHandoverWithdrawn',
      session,
      { reason: input.reason },
    );
    await notifyHandover(
      [found.receiving.userId],
      found,
      'HANDOVER_WITHDRAWN',
      'Handover minutes withdrawn',
      `Handover ${found.number} was withdrawn by its creator`,
      'checklistHandoverWithdrawnNotif',
      'checklistHandoverWithdrawnMsg',
      session,
    );
    return found;
  });
  return { handover: await serializeHandover(actor, record, true) };
}

export async function acceptHandover(actor: ChecklistActor, id: string) {
  const record = await withTransaction(async (session) => {
    const found = await requireHandover(id, session);
    if (
      found.receiving.acceptance.mode !== 'ACCOUNT' ||
      found.receiving.userId?.toString() !== actor.id
    ) {
      throw handoverError(
        403,
        'HANDOVER_RECEIVER_ONLY',
        'Only the named receiving account can accept this handover',
        'checklistHandoverReceiverOnly',
      );
    }
    assertHandoverTransition(found.status, 'ACCEPT', 'RECEIVER');
    if (found.receiving.acceptance.acceptedAt) return found;
    found.receiving.acceptance = {
      mode: 'ACCOUNT',
      acceptedById: new Types.ObjectId(actor.id),
      acceptedByName: actor.name,
      acceptedByNameAr: actorNameAr(actor),
      acceptedAt: new Date(),
    };
    await found.save({ session });
    await audit(
      actor,
      found,
      'CHECKLIST_HANDOVER_ACCEPTED',
      `Accepted handover ${found.number} as receiving party`,
      'checklistHandoverAccepted',
      session,
    );
    await notifyHandover(
      [found.createdBy],
      found,
      'HANDOVER_ACCEPTED',
      'Handover accepted by receiver',
      `The receiving party accepted handover ${found.number}`,
      'checklistHandoverAcceptedNotif',
      'checklistHandoverAcceptedMsg',
      session,
    );
    return found;
  });
  return { handover: await serializeHandover(actor, record, true) };
}

export async function cloneHandover(actor: ChecklistActor, id: string) {
  const record = await withTransaction(async (session) => {
    const source = await requireHandover(id, session);
    assertCreator(actor, source);
    assertHandoverCloneable(source.status);
    const area = await requireArea(source.areaCode, session);
    const [created] = await HandoverRecord.create(
      [
        {
          number: await nextNumber('HND', session),
          areaCode: source.areaCode,
          status: 'PENDING_APPROVAL',
          createdBy: actor.id,
          createdByName: actor.name,
          createdByNameAr: actorNameAr(actor),
          createdByRole: actor.role,
          clonedFromId: source._id,
          issueDate: source.issueDate,
          issuingParty: source.issuingParty,
          assignmentReference: source.assignmentReference,
          handoverDate: source.handoverDate,
          receivingDate: source.receivingDate,
          department: source.department,
          locationId: area.locationId,
          handingOver: source.handingOver,
          receiving: {
            userId: source.receiving.userId,
            name: source.receiving.name,
            nameAr: source.receiving.nameAr,
            role: source.receiving.role,
            // Acceptance never carries over: the receiver accepts the new
            // draft afresh (or the external-paper marker is re-stated).
            acceptance: { mode: source.receiving.acceptance.mode },
          },
          recordType: source.recordType,
          purpose: source.purpose,
          areaState: source.areaState,
          generalNotes: source.generalNotes,
          deviceConditions: await mergedDeviceConditions(source, session),
          maintenanceTasks: source.maintenanceTasks,
          operationalChecks: source.operationalChecks,
          kpis: source.kpis,
          kpiSourceNote: source.kpiSourceNote,
          kpiPeriodStart: source.kpiPeriodStart,
          kpiPeriodEnd: source.kpiPeriodEnd,
          undertakings: source.undertakings,
          notesRecommendations: source.notesRecommendations,
          amendments: [],
          seeded: false,
        },
      ],
      { session },
    );
    if (!created) throw new Error('Unable to clone handover record');
    await audit(
      actor,
      created,
      'CHECKLIST_HANDOVER_CLONED',
      `Cloned rejected handover ${source.number} to ${created.number}`,
      'checklistHandoverCloned',
      session,
      { clonedFromId: source._id.toString(), clonedFromNumber: source.number },
    );
    await notifyPending(created, session);
    return created;
  });
  return { handover: await serializeHandover(actor, record, true) };
}

export async function approveHandover(actor: ChecklistActor, id: string) {
  const record = await withTransaction(async (session) => {
    const found = await requireHandover(id, session);
    assertHandoverTransition(found.status, 'APPROVE', actor.role);
    assertSeparationOfDuties(actor, found);
    if (
      found.receiving.acceptance.mode === 'ACCOUNT' &&
      !found.receiving.acceptance.acceptedAt
    ) {
      throw handoverError(
        409,
        'HANDOVER_ACCEPTANCE_REQUIRED',
        'The receiving party must accept before approval',
        'checklistHandoverAcceptanceRequired',
      );
    }
    const area = await requireArea(found.areaCode, session);
    const snapshot = await mergedDeviceConditions(found, session);
    const unset = snapshot.filter((row) => !row.condition);
    if (unset.length > 0) {
      throw handoverError(
        409,
        'HANDOVER_DEVICE_CONDITION_UNSET',
        'Every registered device needs a recorded condition before approval',
        'checklistHandoverDeviceConditionUnset',
        {
          devices: unset.map((row) => ({
            deviceId: row.deviceId.toString(),
            name: row.name,
            nameAr: row.nameAr,
          })),
        },
      );
    }
    found.deviceConditions = snapshot;
    found.locationId = area.locationId;
    found.status = 'APPROVED';
    found.approval = {
      approverId: new Types.ObjectId(actor.id),
      approverName: actor.name,
      approverNameAr: actorNameAr(actor),
      approverRole: actor.role,
      at: new Date(),
      decision: 'APPROVED',
    };
    await found.save({ session });
    await audit(
      actor,
      found,
      'CHECKLIST_HANDOVER_APPROVED',
      `Approved handover ${found.number}`,
      'checklistHandoverApproved',
      session,
      { deviceCount: snapshot.length },
    );
    await notifyHandover(
      [found.createdBy, found.handingOver.userId, found.receiving.userId],
      found,
      'HANDOVER_APPROVED',
      'Handover minutes approved',
      `Handover ${found.number} was approved and is now final`,
      'checklistHandoverApprovedNotif',
      'checklistHandoverApprovedMsg',
      session,
    );
    return found;
  });
  return { handover: await serializeHandover(actor, record, true) };
}

export async function rejectHandover(
  actor: ChecklistActor,
  id: string,
  input: RejectHandoverInput,
) {
  const record = await withTransaction(async (session) => {
    const found = await requireHandover(id, session);
    assertHandoverTransition(found.status, 'REJECT', actor.role);
    assertSeparationOfDuties(actor, found);
    found.status = 'REJECTED';
    found.approval = {
      approverId: new Types.ObjectId(actor.id),
      approverName: actor.name,
      approverNameAr: actorNameAr(actor),
      approverRole: actor.role,
      at: new Date(),
      decision: 'REJECTED',
      rejectionReason: input.reason,
    };
    await found.save({ session });
    await audit(
      actor,
      found,
      'CHECKLIST_HANDOVER_REJECTED',
      `Rejected handover ${found.number}: ${input.reason}`,
      'checklistHandoverRejected',
      session,
      { reason: input.reason },
    );
    await notifyHandover(
      [found.createdBy, found.handingOver.userId, found.receiving.userId],
      found,
      'HANDOVER_REJECTED',
      'Handover minutes rejected',
      `Handover ${found.number} was rejected: ${input.reason}`,
      'checklistHandoverRejectedNotif',
      'checklistHandoverRejectedMsg',
      session,
    );
    return found;
  });
  return { handover: await serializeHandover(actor, record, true) };
}

export async function addHandoverAmendment(
  actor: ChecklistActor,
  id: string,
  input: CreateHandoverAmendmentInput,
) {
  const record = await withTransaction(async (session) => {
    const found = await requireHandover(id, session);
    assertHandoverTransition(found.status, 'AMEND', actor.role);
    found.amendments.push({
      authorId: new Types.ObjectId(actor.id),
      authorName: actor.name,
      authorNameAr: actorNameAr(actor),
      authorRole: actor.role,
      at: new Date(),
      text: input.text,
    });
    await found.save({ session });
    await audit(
      actor,
      found,
      'CHECKLIST_HANDOVER_AMENDED',
      `Amendment note on approved handover ${found.number}`,
      'checklistHandoverAmended',
      session,
    );
    return found;
  });
  return { handover: await serializeHandover(actor, record, true) };
}
