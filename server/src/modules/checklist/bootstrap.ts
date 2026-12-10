import mongoose, { Types, type ClientSession } from 'mongoose';
import {
  CHECKLIST_AREA_LABELS,
  type ChecklistAreaCode,
  type ChecklistDeviceGranularity,
} from '../../config/constants';
import { Location } from '../locations/location.model';
import { ActivityLog } from '../../shared/models/ActivityLog.model';
import { Counter } from '../../shared/models/Counter.model';
import { logActivity } from '../../shared/services/activityLog.service';
import { withTransaction } from '../../shared/utils/withTransaction';
import { ChecklistArea } from './area.model';
import { ChecklistExcusedSlot } from './excused-slot.model';
import { FaultReport } from './fault.model';
import { ChecklistCorrectionRequest } from './correction.model';
import { HandoverRecord } from './handover.model';
import { ChecklistOverdueAcknowledgement } from './overdue-ack.model';
import { ChecklistSubmission } from './submission.model';
import { CHECKLIST_NOT_RECORDED, ChecklistDevice } from './device.model';

/**
 * Production bootstrap for the daily-checklist module (spec 003 FR-006,
 * FR-057). Idempotent and insert-only: re-running never duplicates rows and
 * never overwrites edits made after the first run (device quantities/notes,
 * area location links, module start dates, counter sequences all survive).
 * This is deliberately separate from the demo seed, which drops the database
 * and refuses production.
 *
 * Run with: npm run bootstrap:checklist (server workspace)
 */

export interface ChecklistBootstrapActor {
  id: string;
  name: string;
  nameAr?: string;
  role: string;
}

export interface ChecklistBootstrapSummary {
  areas: number;
  areasCreated: number;
  areasExisting: number;
  devices: number;
  devicesCreated: number;
  devicesExisting: number;
  locations: number;
  locationsCreated: number;
  locationsExisting: number;
  moduleStartDates: Record<ChecklistAreaCode, string>;
  counters: string[];
}

/** Deterministic ids for the system actor / bootstrap audit entity. */
const SYSTEM_ACTOR_ID = new Types.ObjectId('000000000000000000000001');
const BOOTSTRAP_ENTITY_ID = new Types.ObjectId('000000000000000000000002');

const BOOTSTRAP_COUNTERS = ['CHK', 'DCF', 'HND'] as const;

const INITIAL_VALUES_NOTE =
  'قيم أولية — تُراجع وتُحدَّث من سجل العهدة الفعلي قبل الاعتماد عليها. ' +
  'Initial values — review and update against the actual custody record before relying on them.';

interface BootstrapLocationSpec {
  areaCode: ChecklistAreaCode;
  room: string;
  roomAr: string;
}

const AREA_LOCATIONS: BootstrapLocationSpec[] = [
  { areaCode: 'DATA_CENTER', room: 'Data Center', roomAr: 'مركز البيانات' },
  {
    areaCode: 'CCTV_ROOM',
    room: 'CCTV Monitoring Room',
    roomAr: 'غرفة المراقبة بالكاميرات',
  },
];

interface BootstrapDeviceSpec {
  areaCode: ChecklistAreaCode;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  granularity: ChecklistDeviceGranularity;
  quantity: number;
}

/**
 * Form-derived registry rows (FR-006): 8 Data Center systems + 7 CCTV room
 * systems. Quantities are initial placeholders for the manager to correct
 * against the real custody record — they are not claimed custody figures,
 * and model/serial start at the explicit «غير مسجل» sentinel (FR-060).
 */
const BOOTSTRAP_DEVICES: BootstrapDeviceSpec[] = [
  // Data Center
  { areaCode: 'DATA_CENTER', name: 'Servers', nameAr: 'الخوادم', category: 'Servers', categoryAr: 'الخوادم', granularity: 'ROLLUP', quantity: 12 },
  { areaCode: 'DATA_CENTER', name: 'Storage (SAN/NAS)', nameAr: 'التخزين (SAN/NAS)', category: 'Storage', categoryAr: 'التخزين', granularity: 'UNIT', quantity: 1 },
  { areaCode: 'DATA_CENTER', name: 'Core Switches', nameAr: 'محولات الشبكة الأساسية', category: 'Network', categoryAr: 'الشبكة', granularity: 'ROLLUP', quantity: 2 },
  { areaCode: 'DATA_CENTER', name: 'Routers', nameAr: 'أجهزة التوجيه', category: 'Network', categoryAr: 'الشبكة', granularity: 'ROLLUP', quantity: 2 },
  { areaCode: 'DATA_CENTER', name: 'Firewall', nameAr: 'الجدار الناري', category: 'Firewall', categoryAr: 'الجدار الناري', granularity: 'UNIT', quantity: 1 },
  { areaCode: 'DATA_CENTER', name: 'PDU', nameAr: 'وحدات توزيع الطاقة', category: 'Power', categoryAr: 'الطاقة', granularity: 'ROLLUP', quantity: 4 },
  { areaCode: 'DATA_CENTER', name: 'Backup System', nameAr: 'نظام النسخ الاحتياطي', category: 'Backup', categoryAr: 'النسخ الاحتياطي', granularity: 'UNIT', quantity: 1 },
  { areaCode: 'DATA_CENTER', name: 'Monitoring/BMS', nameAr: 'نظام المراقبة وإدارة المبنى', category: 'Monitoring', categoryAr: 'المراقبة', granularity: 'UNIT', quantity: 1 },
  // CCTV Monitoring Room
  { areaCode: 'CCTV_ROOM', name: 'NVR/DVR', nameAr: 'أجهزة التسجيل NVR/DVR', category: 'Recording', categoryAr: 'التسجيل', granularity: 'ROLLUP', quantity: 4 },
  { areaCode: 'CCTV_ROOM', name: 'Storage/NAS', nameAr: 'التخزين الشبكي NAS', category: 'Storage', categoryAr: 'التخزين', granularity: 'UNIT', quantity: 1 },
  { areaCode: 'CCTV_ROOM', name: 'Monitoring Screens/Video Wall', nameAr: 'شاشات المراقبة وجدار العرض', category: 'Display', categoryAr: 'شاشات العرض', granularity: 'ROLLUP', quantity: 8 },
  { areaCode: 'CCTV_ROOM', name: 'Network Switches/PoE', nameAr: 'محولات الشبكة PoE', category: 'Network', categoryAr: 'الشبكة', granularity: 'ROLLUP', quantity: 6 },
  { areaCode: 'CCTV_ROOM', name: 'CCTV Cameras', nameAr: 'كاميرات المراقبة', category: 'Cameras', categoryAr: 'الكاميرات', granularity: 'ROLLUP', quantity: 120 },
  { areaCode: 'CCTV_ROOM', name: 'VMS', nameAr: 'نظام إدارة الفيديو VMS', category: 'Video Management', categoryAr: 'إدارة الفيديو', granularity: 'UNIT', quantity: 1 },
  { areaCode: 'CCTV_ROOM', name: 'UPS', nameAr: 'وحدة الطاقة الاحتياطية UPS', category: 'Power', categoryAr: 'الطاقة', granularity: 'UNIT', quantity: 1 },
];

/** Africa/Cairo calendar date (YYYY-MM-DD) for an instant. */
export function cairoDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

async function ensureAreaLocation(
  spec: BootstrapLocationSpec,
  session: ClientSession,
): Promise<{ locationId: Types.ObjectId; created: boolean }> {
  // Create-or-match by room name (either language); an existing row is
  // linked as-is and never overwritten.
  const existing = await Location.findOne({
    $or: [{ room: spec.room }, { roomAr: spec.roomAr }],
  })
    .select('_id')
    .session(session);

  if (existing) {
    return { locationId: existing._id, created: false };
  }

  const [created] = await Location.create(
    [
      {
        buildingName: 'Mansoura National University',
        buildingNameAr: 'جامعة المنصورة الأهلية',
        floor: 'Ground Floor',
        floorAr: 'الطابق الأرضي',
        room: spec.room,
        roomAr: spec.roomAr,
        locationType: 'ROOM' as const,
        isActive: true,
      },
    ],
    { session },
  );
  if (!created) {
    throw new Error(`Unable to create the ${spec.room} location`);
  }
  return { locationId: created._id, created: true };
}

export async function bootstrapChecklist(
  actor?: ChecklistBootstrapActor,
): Promise<ChecklistBootstrapSummary> {
  // Indexes (incl. the unique device duplicate index, FR-057) are ensured
  // outside the transaction; index builds cannot run inside one.
  await ChecklistArea.createIndexes();
  await ChecklistDevice.createIndexes();
  await ChecklistSubmission.createIndexes();
  await ChecklistExcusedSlot.createIndexes();
  await FaultReport.createIndexes();
  await ChecklistCorrectionRequest.createIndexes();
  await HandoverRecord.createIndexes();
  await ChecklistOverdueAcknowledgement.createIndexes();
  await Location.createIndexes();
  await Counter.createIndexes();
  await ActivityLog.createIndexes();

  const today = cairoDateString();

  return withTransaction(async (session) => {
    let locationsCreated = 0;
    let areasCreated = 0;
    let devicesCreated = 0;
    const moduleStartDates = {} as Record<ChecklistAreaCode, string>;
    const locationIdByArea = new Map<ChecklistAreaCode, Types.ObjectId>();

    for (const spec of AREA_LOCATIONS) {
      const { locationId, created } = await ensureAreaLocation(spec, session);
      if (created) locationsCreated += 1;
      locationIdByArea.set(spec.areaCode, locationId);

      const labels = CHECKLIST_AREA_LABELS[spec.areaCode];
      // Insert-only upsert: moduleStartDate is stamped once, on first
      // creation, and a later location relink is never undone by a re-run.
      const result = await ChecklistArea.updateOne(
        { code: spec.areaCode },
        {
          $setOnInsert: {
            code: spec.areaCode,
            name: labels.en,
            nameAr: labels.ar,
            locationId,
            isActive: true,
            moduleStartDate: today,
          },
        },
        { upsert: true, session },
      );
      if (result.upsertedCount > 0) areasCreated += 1;

      const area = await ChecklistArea.findOne({ code: spec.areaCode })
        .select('moduleStartDate locationId')
        .session(session);
      if (!area) {
        throw new Error(`Checklist area ${spec.areaCode} missing after bootstrap`);
      }
      moduleStartDates[spec.areaCode] = area.moduleStartDate;
      // Devices created below link to the area's current location, which on
      // a re-run may be a manager-relinked room rather than the default one.
      locationIdByArea.set(spec.areaCode, area.locationId);
    }

    const sortOrderByArea: Record<ChecklistAreaCode, number> = {
      DATA_CENTER: 0,
      CCTV_ROOM: 0,
    };
    for (const device of BOOTSTRAP_DEVICES) {
      sortOrderByArea[device.areaCode] += 1;
      // Insert-only: matched by area + name, edits survive every re-run.
      const result = await ChecklistDevice.updateOne(
        { areaCode: device.areaCode, name: device.name },
        {
          $setOnInsert: {
            ...device,
            model: CHECKLIST_NOT_RECORDED,
            serialNumber: CHECKLIST_NOT_RECORDED,
            locationId: locationIdByArea.get(device.areaCode),
            isActive: true,
            notes: INITIAL_VALUES_NOTE,
            sortOrder: sortOrderByArea[device.areaCode],
            seeded: false,
          },
        },
        { upsert: true, session },
      );
      if (result.upsertedCount > 0) devicesCreated += 1;
    }

    for (const prefix of BOOTSTRAP_COUNTERS) {
      await Counter.updateOne(
        { _id: prefix },
        { $setOnInsert: { _id: prefix, seq: 0 } },
        { upsert: true, session },
      );
    }

    const summary: ChecklistBootstrapSummary = {
      areas: AREA_LOCATIONS.length,
      areasCreated,
      areasExisting: AREA_LOCATIONS.length - areasCreated,
      devices: BOOTSTRAP_DEVICES.length,
      devicesCreated,
      devicesExisting: BOOTSTRAP_DEVICES.length - devicesCreated,
      locations: AREA_LOCATIONS.length,
      locationsCreated,
      locationsExisting: AREA_LOCATIONS.length - locationsCreated,
      moduleStartDates,
      counters: [...BOOTSTRAP_COUNTERS],
    };

    await logActivity(
      {
        actorId: actor?.id ?? SYSTEM_ACTOR_ID,
        actorName: actor?.name ?? 'system:bootstrap',
        actorNameAr: actor?.nameAr ?? 'النظام',
        actorRole: actor?.role ?? 'SYSTEM',
        action: 'CHECKLIST_BOOTSTRAP_RUN',
        entityType: 'ChecklistBootstrap',
        entityId: BOOTSTRAP_ENTITY_ID,
        description:
          `Checklist bootstrap run: ${summary.areas} areas ` +
          `(${areasCreated} created), ${summary.devices} devices ` +
          `(${devicesCreated} created), ${summary.locations} locations ` +
          `(${locationsCreated} created)`,
        descriptionKey: 'checklistBootstrapRun',
        params: { devices: summary.devices, areas: summary.areas },
        metadata: { ...summary },
      },
      session,
    );

    return summary;
  });
}

async function main(): Promise<void> {
  // Loaded lazily so importing this module (tests) never requires env vars;
  // the CLI connects through the same env/config pattern as server/seed.
  const { env } = await import('../../config/env');
  await mongoose.connect(env.MONGODB_URI);
  try {
    const summary = await bootstrapChecklist();
    console.log('[campuscare] checklist bootstrap complete');
    console.log(JSON.stringify(summary, null, 2));
    console.log(
      'Engineer accounts are provisioned by an admin via user management ' +
        '(role ENGINEER, Arabic display name required).',
    );
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  void main().catch((error: unknown) => {
    console.error('[campuscare] checklist bootstrap failed', error);
    process.exit(1);
  });
}
