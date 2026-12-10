import type { ClientSession, Types } from 'mongoose';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_AREA_LABELS,
  CHECKLIST_FAULT_TYPE_LABELS,
  CHECKLIST_FAULT_TYPES,
  CHECKLIST_IMPACT_DEGREES,
  CHECKLIST_IMPACT_LABELS,
  CHECKLIST_RESULT_STATE_LABELS,
  CHECKLIST_RESULT_STATES,
  CHECKLIST_SHIFT_LABELS,
  CHECKLIST_SHIFT_WINDOWS,
  CHECKLIST_SHIFTS,
  CHECKLIST_TEMPLATE_LABELS,
  HANDOVER_AREA_STATES,
  HANDOVER_AREA_STATE_LABELS,
  HANDOVER_STATUSES,
  HANDOVER_STATUS_LABELS,
  type ChecklistAreaCode,
  type ChecklistShift,
  type ChecklistTemplateCode,
  type Role,
} from '../../config/constants';
import { User } from '../auth/user.model';
import { Location } from '../locations/location.model';
import {
  serializeLocation,
  type SerializedLocation,
} from '../locations/location.service';
import { logActivity } from '../../shared/services/activityLog.service';
import { ApiError } from '../../shared/utils/ApiError';
import { paginate, parsePagination } from '../../shared/utils/paginate';
import { withTransaction } from '../../shared/utils/withTransaction';
import { ChecklistArea, type IChecklistArea } from './area.model';
import { FaultReport } from './fault.model';
import { linkedFaultSummaries } from './fault.service';
import { ChecklistSubmission } from './submission.model';
import { cairoDateString } from './bootstrap';
import {
  CHECKLIST_NOT_RECORDED,
  ChecklistDevice,
  type IChecklistDevice,
} from './device.model';
import {
  HANDOVER_KPI_DEFINITIONS,
  HANDOVER_MAINTENANCE_TASKS,
  HANDOVER_OPERATIONAL_CHECKS,
} from './templates';
import type {
  CreateDeviceInput,
  DeviceHistoryQuery,
  ListDevicesQuery,
  UpdateDeviceInput,
} from './checklist.validation';

/**
 * Phase 2 checklist service (spec 003): reference data, areas, device
 * registry, device history shell, engineer directory. Every payload is
 * serialized field-by-field here so no internal field leaks (FR-048).
 */

export interface ChecklistActor {
  id: string;
  name: string;
  nameAr?: string;
  role: Role;
}

type DeviceDocument = IChecklistDevice & { _id: Types.ObjectId };
type AreaDocument = IChecklistArea & { _id: Types.ObjectId };

export interface SerializedChecklistDevice {
  id: string;
  areaCode: ChecklistAreaCode;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  granularity: IChecklistDevice['granularity'];
  quantity: number;
  model: string;
  serialNumber: string;
  locationId: string;
  isActive: boolean;
  notes: string;
  sortOrder: number;
  seeded: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function serializeDevice(device: DeviceDocument): SerializedChecklistDevice {
  return {
    id: device._id.toString(),
    areaCode: device.areaCode,
    name: device.name,
    nameAr: device.nameAr,
    category: device.category,
    categoryAr: device.categoryAr,
    granularity: device.granularity,
    quantity: device.quantity,
    model: device.model,
    serialNumber: device.serialNumber,
    locationId: device.locationId.toString(),
    isActive: device.isActive,
    notes: device.notes ?? '',
    sortOrder: device.sortOrder,
    seeded: device.seeded,
    createdAt: device.createdAt,
    updatedAt: device.updatedAt,
  };
}

export interface SerializedChecklistArea {
  id: string;
  code: ChecklistAreaCode;
  name: string;
  nameAr: string;
  isActive: boolean;
  moduleStartDate: string;
  location: SerializedLocation | null;
  deviceCount: number;
  activeDeviceCount: number;
}

async function serializeArea(area: AreaDocument): Promise<SerializedChecklistArea> {
  const [location, deviceCount, activeDeviceCount] = await Promise.all([
    Location.findById(area.locationId),
    ChecklistDevice.countDocuments({ areaCode: area.code }),
    ChecklistDevice.countDocuments({ areaCode: area.code, isActive: true }),
  ]);
  return {
    id: area._id.toString(),
    code: area.code,
    name: area.name,
    nameAr: area.nameAr,
    isActive: area.isActive,
    moduleStartDate: area.moduleStartDate,
    location: location ? serializeLocation(location) : null,
    deviceCount,
    activeDeviceCount,
  };
}

// ---------------------------------------------------------------------------
// Reference data (role-gated; never part of the authenticate-only /meta)
// ---------------------------------------------------------------------------

const TEMPLATE_SUMMARIES: Array<{
  code: ChecklistTemplateCode;
  areaCode: ChecklistAreaCode;
  shifts: ChecklistShift[];
}> = [
  { code: 'DC_RECEIVING', areaCode: 'DATA_CENTER', shifts: ['MORNING', 'EVENING'] },
  { code: 'DC_MAINTENANCE', areaCode: 'DATA_CENTER', shifts: ['MORNING'] },
  { code: 'CCTV_RECEIVING', areaCode: 'CCTV_ROOM', shifts: ['MORNING', 'EVENING'] },
];

function labelled<T extends string>(
  codes: readonly T[],
  labels: Record<T, { ar: string; en: string }>,
): Array<{ code: T; label: string; labelAr: string }> {
  return codes.map((code) => ({
    code,
    label: labels[code].en,
    labelAr: labels[code].ar,
  }));
}

export function getChecklistReference() {
  return {
    areas: CHECKLIST_AREA_CODES.map((code) => ({
      code,
      name: CHECKLIST_AREA_LABELS[code].en,
      nameAr: CHECKLIST_AREA_LABELS[code].ar,
    })),
    templates: TEMPLATE_SUMMARIES.map((template) => ({
      code: template.code,
      areaCode: template.areaCode,
      label: CHECKLIST_TEMPLATE_LABELS[template.code].en,
      labelAr: CHECKLIST_TEMPLATE_LABELS[template.code].ar,
      shifts: [...template.shifts],
    })),
    shifts: CHECKLIST_SHIFTS.map((code) => ({
      code,
      label: CHECKLIST_SHIFT_LABELS[code].en,
      labelAr: CHECKLIST_SHIFT_LABELS[code].ar,
      startHour: CHECKLIST_SHIFT_WINDOWS[code].startHour,
      endHour: CHECKLIST_SHIFT_WINDOWS[code].endHour,
    })),
    itemStates: labelled(CHECKLIST_RESULT_STATES, CHECKLIST_RESULT_STATE_LABELS),
    faultTypes: labelled(CHECKLIST_FAULT_TYPES, CHECKLIST_FAULT_TYPE_LABELS),
    impactDegrees: labelled(CHECKLIST_IMPACT_DEGREES, CHECKLIST_IMPACT_LABELS),
    // Phase 6 handover form definitions (FR-027–FR-029): pinned task/check
    // lists per area + self-reported KPI definitions with targets/bands.
    handover: {
      statuses: labelled(HANDOVER_STATUSES, HANDOVER_STATUS_LABELS),
      areaStates: labelled(HANDOVER_AREA_STATES, HANDOVER_AREA_STATE_LABELS),
      maintenanceTasks: HANDOVER_MAINTENANCE_TASKS,
      operationalChecks: HANDOVER_OPERATIONAL_CHECKS,
      kpis: HANDOVER_KPI_DEFINITIONS,
    },
  };
}

// ---------------------------------------------------------------------------
// Areas
// ---------------------------------------------------------------------------

export async function listAreas(): Promise<{ areas: SerializedChecklistArea[] }> {
  const areas = await ChecklistArea.find({});
  const order = new Map(CHECKLIST_AREA_CODES.map((code, index) => [code, index]));
  areas.sort((a, b) => (order.get(a.code) ?? 0) - (order.get(b.code) ?? 0));
  return { areas: await Promise.all(areas.map(serializeArea)) };
}

async function assertUsableLocation(
  locationId: string,
  session?: ClientSession,
): Promise<void> {
  const location = await Location.findById(locationId)
    .select('isActive')
    .session(session ?? null);
  if (!location) {
    throw ApiError.badRequest('Location not found', 'locationNotFound');
  }
  if (!location.isActive) {
    throw ApiError.badRequest('Location is inactive', 'locationInactive');
  }
}

export async function relinkArea(
  actor: ChecklistActor,
  code: ChecklistAreaCode,
  locationId: string,
): Promise<{ area: SerializedChecklistArea }> {
  const area = await withTransaction(async (session) => {
    const found = await ChecklistArea.findOne({ code }).session(session);
    if (!found) {
      throw ApiError.notFound('Checklist area not found', 'checklistAreaNotFound');
    }
    await assertUsableLocation(locationId, session);
    const previousLocationId = found.locationId.toString();
    found.locationId = locationId as unknown as Types.ObjectId;
    await found.save({ session });
    await logActivity(
      {
        actorId: actor.id,
        actorName: actor.name,
        actorNameAr: actor.nameAr,
        actorRole: actor.role,
        action: 'CHECKLIST_AREA_RELINKED',
        entityType: 'ChecklistArea',
        entityId: found._id,
        description: `Relinked checklist area ${code} to location ${locationId}`,
        descriptionKey: 'checklistAreaRelinked',
        params: { area: { en: found.name, ar: found.nameAr } },
        metadata: { code, previousLocationId, locationId },
      },
      session,
    );
    return found;
  });
  return { area: await serializeArea(area) };
}

// ---------------------------------------------------------------------------
// Devices
// ---------------------------------------------------------------------------

export async function listDevices(query: ListDevicesQuery) {
  const { page, limit } = parsePagination(query);
  const filter: Record<string, unknown> = {};
  if (query.areaCode) filter.areaCode = query.areaCode;
  // Registry reads are team-visible for ENG/MGR/ADM (FR-048), so
  // includeInactive is honored for all three roles; default is active only.
  if (query.includeInactive !== true) filter.isActive = true;

  const [documents, total] = await Promise.all([
    ChecklistDevice.find(filter)
      .sort({ areaCode: 1, sortOrder: 1, name: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ChecklistDevice.countDocuments(filter),
  ]);

  return paginate(documents.map(serializeDevice), page, limit, total);
}

function sentinelIfBlank(value: string | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : CHECKLIST_NOT_RECORDED;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}

async function assertDeviceNameFree(
  areaCode: ChecklistAreaCode,
  name: string,
  excludeId?: string,
  session?: ClientSession,
): Promise<void> {
  const duplicate = await ChecklistDevice.findOne({
    areaCode,
    name,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  })
    .select('_id')
    .session(session ?? null);
  if (duplicate) {
    throw ApiError.conflict(
      'A device with this name already exists in the area',
      'duplicateChecklistDevice',
    );
  }
}

export async function createDevice(
  actor: ChecklistActor,
  input: CreateDeviceInput,
): Promise<{ device: SerializedChecklistDevice }> {
  if (input.granularity === 'ROLLUP' && input.quantity === undefined) {
    throw ApiError.badRequest(
      'Quantity is required for a roll-up device',
      'checklistQuantityRequired',
    );
  }

  try {
    const device = await withTransaction(async (session) => {
      await assertDeviceNameFree(input.areaCode, input.name, undefined, session);

      let locationId = input.locationId;
      if (locationId) {
        await assertUsableLocation(locationId, session);
      } else {
        const area = await ChecklistArea.findOne({ code: input.areaCode })
          .select('locationId')
          .session(session);
        if (!area) {
          throw ApiError.badRequest(
            'Checklist area is not set up yet; run the checklist bootstrap or provide a locationId',
            'checklistAreaNotBootstrapped',
          );
        }
        locationId = area.locationId.toString();
      }

      const [created] = await ChecklistDevice.create(
        [
          {
            areaCode: input.areaCode,
            name: input.name,
            nameAr: input.nameAr,
            category: input.category,
            categoryAr: input.categoryAr,
            granularity: input.granularity,
            quantity: input.quantity ?? 1,
            model: sentinelIfBlank(input.model),
            serialNumber: sentinelIfBlank(input.serialNumber),
            locationId,
            isActive: true,
            notes: input.notes,
            sortOrder: input.sortOrder ?? 0,
            seeded: false,
          },
        ],
        { session },
      );
      if (!created) {
        throw new Error('Unable to create checklist device');
      }

      await logActivity(
        {
          actorId: actor.id,
          actorName: actor.name,
          actorNameAr: actor.nameAr,
          actorRole: actor.role,
          action: 'CHECKLIST_DEVICE_CREATED',
          entityType: 'ChecklistDevice',
          entityId: created._id,
          description: `Created checklist device ${created.name} in ${created.areaCode}`,
          descriptionKey: 'checklistDeviceCreated',
          params: { name: { en: created.name, ar: created.nameAr } },
          metadata: { areaCode: created.areaCode, name: created.name },
        },
        session,
      );
      return created;
    });
    return { device: serializeDevice(device) };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict(
        'A device with this name already exists in the area',
        'duplicateChecklistDevice',
      );
    }
    throw error;
  }
}

export async function updateDevice(
  actor: ChecklistActor,
  id: string,
  input: UpdateDeviceInput,
): Promise<{ device: SerializedChecklistDevice }> {
  try {
    const device = await withTransaction(async (session) => {
      const found = await ChecklistDevice.findById(id).session(session);
      if (!found) {
        throw ApiError.notFound('Checklist device not found', 'checklistDeviceNotFound');
      }

      const mergedGranularity = input.granularity ?? found.granularity;
      // Switching a unit row to a roll-up needs an explicit fleet quantity;
      // the unit row's stored quantity of 1 must not silently become it.
      if (
        mergedGranularity === 'ROLLUP' &&
        found.granularity !== 'ROLLUP' &&
        input.quantity === undefined
      ) {
        throw ApiError.badRequest(
          'Quantity is required when switching a device to a roll-up',
          'checklistQuantityRequired',
        );
      }
      if (mergedGranularity === 'ROLLUP' && (input.quantity ?? found.quantity) < 1) {
        throw ApiError.badRequest(
          'Quantity must be at least 1 for a roll-up device',
          'checklistQuantityRequired',
        );
      }

      const mergedAreaCode = input.areaCode ?? found.areaCode;
      const mergedName = input.name ?? found.name;
      if (mergedAreaCode !== found.areaCode || mergedName !== found.name) {
        await assertDeviceNameFree(mergedAreaCode, mergedName, id, session);
      }
      if (input.locationId) {
        await assertUsableLocation(input.locationId, session);
      }

      const wasActive = found.isActive;
      const { model, serialNumber, locationId, ...rest } = input;
      Object.assign(found, rest);
      // .set() because `model` also names a Mongoose document method.
      if (model !== undefined) found.set('model', sentinelIfBlank(model));
      if (serialNumber !== undefined) {
        found.serialNumber = sentinelIfBlank(serialNumber);
      }
      if (locationId !== undefined) {
        found.locationId = locationId as unknown as Types.ObjectId;
      }
      await found.save({ session });

      const action =
        wasActive && !found.isActive
          ? 'CHECKLIST_DEVICE_DEACTIVATED'
          : !wasActive && found.isActive
            ? 'CHECKLIST_DEVICE_REACTIVATED'
            : 'CHECKLIST_DEVICE_UPDATED';
      await logActivity(
        {
          actorId: actor.id,
          actorName: actor.name,
          actorNameAr: actor.nameAr,
          actorRole: actor.role,
          action,
          entityType: 'ChecklistDevice',
          entityId: found._id,
          description: `${action.replace('CHECKLIST_DEVICE_', 'Checklist device ')}: ${found.name} (${found.areaCode})`,
          descriptionKey:
            action === 'CHECKLIST_DEVICE_DEACTIVATED'
              ? 'checklistDeviceDeactivated'
              : action === 'CHECKLIST_DEVICE_REACTIVATED'
                ? 'checklistDeviceReactivated'
                : 'checklistDeviceUpdated',
          params: { name: { en: found.name, ar: found.nameAr } },
          metadata: { fields: Object.keys(input) },
        },
        session,
      );
      return found;
    });
    return { device: serializeDevice(device) };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw ApiError.conflict(
        'A device with this name already exists in the area',
        'duplicateChecklistDevice',
      );
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Device history shell + current-check entry (FR-007)
// ---------------------------------------------------------------------------

export interface CurrentCheckEntry {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  shift: ChecklistShift;
  serviceDate: string;
  href: string;
}

/**
 * Resolves the area's current check from Cairo wall-clock time: before 08:00
 * the upcoming morning shift, 08:00-16:00 morning, 16:00-24:00 evening. The
 * Data Center morning also offers the daily-maintenance template.
 */
export function resolveCurrentChecks(
  areaCode: ChecklistAreaCode,
  now: Date = new Date(),
): CurrentCheckEntry[] {
  const hourPart = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  const hour = Number(hourPart) % 24;
  const shift: ChecklistShift = hour >= 16 ? 'EVENING' : 'MORNING';
  const serviceDate = cairoDateString(now);

  const receiving: ChecklistTemplateCode =
    areaCode === 'DATA_CENTER' ? 'DC_RECEIVING' : 'CCTV_RECEIVING';
  const entries: CurrentCheckEntry[] = [
    {
      areaCode,
      templateCode: receiving,
      shift,
      serviceDate,
      href: `/checklist/check/${receiving}?date=${serviceDate}&shift=${shift}`,
    },
  ];
  if (areaCode === 'DATA_CENTER' && shift === 'MORNING') {
    entries.push({
      areaCode,
      templateCode: 'DC_MAINTENANCE',
      shift,
      serviceDate,
      href: `/checklist/check/DC_MAINTENANCE?date=${serviceDate}&shift=${shift}`,
    });
  }
  return entries;
}

export async function getDeviceHistory(
  actor: ChecklistActor,
  id: string,
  query: DeviceHistoryQuery,
) {
  const { page, limit } = parsePagination(query);
  const device = await ChecklistDevice.findById(id);
  if (!device) {
    throw ApiError.notFound('Checklist device not found', 'checklistDeviceNotFound');
  }
  // Check results for this device from locked submissions (Phase 3) plus
  // linked fault tickets with derived status (Phase 4, FR-026).
  // Amendments never appear here (FR-048).
  const filter = {
    'itemResults.deviceId': device._id,
    isVoided: false,
  };
  const [submissions, total] = await Promise.all([
    ChecklistSubmission.find(filter)
      .sort({ serviceDate: -1, submittedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ChecklistSubmission.countDocuments(filter),
  ]);
  const entries = submissions.flatMap((submission) =>
    submission.itemResults
      .filter((item) => item.deviceId?.toString() === device._id.toString())
      .map((item) => ({
        id: submission._id.toString(),
        number: submission.number,
        serviceDate: submission.serviceDate,
        templateCode: submission.templateCode,
        shift: submission.shift,
        state: item.state,
        note: item.note ?? null,
        downCount: item.downCount ?? null,
        quantity: item.quantity ?? null,
        critical: item.critical,
        overallState: submission.overallState,
        performerName: submission.performerName,
        performerNameAr: submission.performerNameAr,
        inspectedAt: submission.inspectedAt,
        submittedAt: submission.submittedAt,
      })),
  );
  const faultDocs = await FaultReport.find({ deviceId: device._id })
    .select('_id')
    .sort({ createdAt: -1 });
  const faults = await linkedFaultSummaries(
    faultDocs.map((fault) => fault._id),
    actor,
  );
  return {
    device: serializeDevice(device),
    entries,
    faults,
    page,
    limit,
    total,
    currentChecks: resolveCurrentChecks(device.areaCode),
  };
}

// ---------------------------------------------------------------------------
// Engineer directory (minimal, for history filters / party pickers)
// ---------------------------------------------------------------------------

export async function listEngineers() {
  const engineers = await User.find({ role: 'ENGINEER', isActive: true })
    .select('name nameAr role')
    .sort({ name: 1 });
  return {
    engineers: engineers.map((engineer) => ({
      id: engineer._id.toString(),
      name: engineer.name,
      // FR-062 fallback: never a blank Arabic stamp.
      nameAr: engineer.nameAr ?? engineer.name,
      role: engineer.role,
    })),
  };
}
