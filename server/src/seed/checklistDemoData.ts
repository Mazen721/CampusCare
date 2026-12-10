import { Types } from 'mongoose';
import {
  DEMO_ACCOUNTS,
  type ChecklistAreaCode,
  type ChecklistImpactDegree,
  type ChecklistResultState,
  type ChecklistTemplateCode,
} from '../config/constants';
import { User } from '../modules/auth/user.model';
import { ChecklistArea } from '../modules/checklist/area.model';
import { bootstrapChecklist } from '../modules/checklist/bootstrap';
import { ChecklistDevice } from '../modules/checklist/device.model';
import { ChecklistExcusedSlot } from '../modules/checklist/excused-slot.model';
import { deviceOpenFaultKey } from '../modules/checklist/fault.service';
import { FaultReport } from '../modules/checklist/fault.model';
import { HandoverRecord } from '../modules/checklist/handover.model';
import { EXPECTED_DAILY_SLOTS, type ExpectedSlotIdentity } from '../modules/checklist/slots';
import { ChecklistSubmission } from '../modules/checklist/submission.model';
import {
  HANDOVER_KPI_DEFINITIONS,
  HANDOVER_MAINTENANCE_TASKS,
  HANDOVER_OPERATIONAL_CHECKS,
  deriveOverallState,
  handoverKpiAttained,
  mergeTemplate,
  type MergedTemplate,
} from '../modules/checklist/templates';
import { MaintenanceRequest } from '../modules/maintenance/requests/maintenanceRequest.model';
import { ActivityLog } from '../shared/models/ActivityLog.model';
import { Notification } from '../shared/models/Notification.model';
import { nextNumber } from '../shared/services/counter.service';
import {
  addServiceDays,
  cairoDateString,
  cairoWallClock,
  cairoWallTimeToUtc,
  isLateInspection,
  shiftWindow,
} from '../shared/utils/cairoTime';

/**
 * Demo data for the daily-checklist module (spec 003 T060, FR-003/FR-006/
 * FR-041/FR-057/FR-060). Runs only inside the full demo seed (which drops
 * the database and refuses production); the minimal test foundation never
 * calls this, so suites that assume an empty workflow stay untouched.
 *
 * Design, relative to the seed run's Cairo date so the today board and
 * reports are alive whenever the seed runs (reseed-before-showcase,
 * quickstart):
 * - Areas/devices come from the production bootstrap (same registry the
 *   real rollout gets), then `moduleStartDate` is reconciled back to the
 *   first seeded day so no seeded check sits in a not-expected slot.
 * - Two clearly-marked demo engineers split the 5 daily checks in a 3/2
 *   rotation that alternates by day — never one person doing all five.
 *   Real engineer names are unconfirmed (FR-003) and are never seeded.
 * - Fourteen days of history (today-13 … today): every expected slot is
 *   seeded done except one excused slot, one manager emergency check and
 *   one missed slot (overdue-strip demo). Today seeds only slots whose
 *   inspection time has passed, always leaving one current-shift slot
 *   open for a live demo submission.
 * - Three seeded faults tell one story each: a closed storage fault, a
 *   closed out-of-range temperature fault, and an open NVR fault created
 *   two days ago (age-capped) with occurrences appended since.
 * - Two seeded handovers: one approved (CCTV, last week) and one pending
 *   approval created yesterday (age-capped) for a live approval demo.
 * Every sample record carries `seeded: true`; seeded checks/faults are
 * excluded from compliance denominators and labeled in reports (FR-057).
 */

export const DEMO_ENGINEER_TWO = {
  name: 'Demo Engineer Two',
  nameAr: 'مهندس تجريبي ثانٍ',
  email: 'demo.engineer2@mansnu.edu.eg',
  department: DEMO_ACCOUNTS.ENGINEER.department,
  departmentAr: DEMO_ACCOUNTS.ENGINEER.departmentAr,
  contactPhone: '+20 100 555 0101',
} as const;

export interface ChecklistDemoCounts {
  engineers: number;
  areas: number;
  devices: number;
  submissions: number;
  todaySubmissions: number;
  excusedSlots: number;
  missedSlots: number;
  emergencyChecks: number;
  faults: number;
  openFaults: number;
  handovers: number;
  pendingHandovers: number;
  notifications: number;
  moduleStartDate: string;
}

interface SeedActor {
  id: Types.ObjectId;
  name: string;
  nameAr: string;
  role: string;
  email: string;
  department?: string;
  departmentAr?: string;
  contactPhone?: string;
}

/** Deterministic PRNG so reseeding the same morning yields the same demo. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Pin createdAt/updatedAt after insert (timestamps would stamp seed time). */
async function pinTimestamps(
  collection: { updateOne: (filter: object, update: object) => Promise<unknown> },
  id: Types.ObjectId,
  createdAt: Date,
  updatedAt: Date = createdAt,
): Promise<void> {
  await collection.updateOne({ _id: id }, { $set: { createdAt, updatedAt } });
}

async function auditSeeded(entry: {
  actor: SeedActor;
  action: string;
  entityType: string;
  entityId: Types.ObjectId;
  description: string;
  descriptionKey: string;
  code?: string;
  at: Date;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const [log] = await ActivityLog.create([
    {
      actorId: entry.actor.id,
      actorName: entry.actor.name,
      actorNameAr: entry.actor.nameAr,
      actorRole: entry.actor.role,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      description: entry.description,
      descriptionKey: entry.descriptionKey,
      params: entry.code ? { code: entry.code } : undefined,
      metadata: { seeded: true, ...(entry.metadata ?? {}) },
    },
  ]);
  if (log) await pinTimestamps(ActivityLog.collection, log._id, entry.at);
}

interface FindingOverride {
  state: ChecklistResultState;
  note: string;
  downCount?: number;
  critical: boolean;
  impactDegree?: ChecklistImpactDegree;
}

interface FaultStory {
  key: 'storage' | 'temperature' | 'nvr';
  faultId: Types.ObjectId;
  requestId: Types.ObjectId;
  number: string;
  requestNumber: string;
  occurrences: Array<{
    at: Date;
    checklistSubmissionId: Types.ObjectId;
    note: string;
    stateSnapshot?: string;
    readingSnapshot?: string;
    reportedBy: Types.ObjectId;
    reportedByName: string;
    reportedByNameAr: string;
  }>;
  firstSubmissionId?: Types.ObjectId;
  firstPerformer?: SeedActor;
  firstInspectedAt?: Date;
}

export async function seedChecklistDemoData(
  passwordHash: string,
  now: Date = new Date(),
): Promise<ChecklistDemoCounts> {
  const today = cairoDateString(now);
  const moduleStartDate = addServiceDays(today, -13);
  const day = (offset: number) => addServiceDays(today, offset);
  const at = (serviceDate: string, hour: number, minute = 0) =>
    cairoWallTimeToUtc(serviceDate, hour, minute);

  // Areas + registry exactly as production bootstrap creates them, then
  // reconcile the module start with the seeded history (FR-057).
  await bootstrapChecklist();
  await ChecklistArea.updateMany({}, { $set: { moduleStartDate } });
  await ChecklistDevice.updateMany({}, { $set: { seeded: true } });

  await User.updateOne(
    { email: DEMO_ENGINEER_TWO.email },
    {
      $setOnInsert: {
        ...DEMO_ENGINEER_TWO,
        role: 'ENGINEER',
        passwordHash,
        isActive: true,
        specializations: [],
        skills: [],
        skillsAr: [],
      },
    },
    { upsert: true },
  );

  const loadActor = async (email: string): Promise<SeedActor> => {
    const user = await User.findOne({ email })
      .select('name nameAr role email department departmentAr contactPhone')
      .lean();
    if (!user) throw new Error(`Seed user not found: ${email}`);
    return {
      id: user._id,
      name: user.name,
      nameAr: user.nameAr ?? user.name,
      role: user.role,
      email: user.email,
      department: user.department,
      departmentAr: user.departmentAr,
      contactPhone: user.contactPhone,
    };
  };

  const engineerA = await loadActor(DEMO_ACCOUNTS.ENGINEER.email);
  const engineerB = await loadActor(DEMO_ENGINEER_TWO.email);
  const manager = await loadActor(DEMO_ACCOUNTS.MAINTENANCE_MANAGER.email);
  const admin = await loadActor(DEMO_ACCOUNTS.SUPER_ADMIN.email);
  const engineers = [engineerA, engineerB];

  const areas = await ChecklistArea.find({}).lean();
  const areaByCode = new Map(areas.map((area) => [area.code, area]));
  const devices = await ChecklistDevice.find({ isActive: true })
    .sort({ areaCode: 1, sortOrder: 1 })
    .lean();
  const devicesByArea = (areaCode: ChecklistAreaCode) =>
    devices.filter((device) => device.areaCode === areaCode);
  const deviceByName = (name: string) => {
    const device = devices.find((entry) => entry.name === name);
    if (!device) throw new Error(`Seed device not found: ${name}`);
    return device;
  };
  const templates = new Map<ChecklistTemplateCode, MergedTemplate>(
    (['DC_RECEIVING', 'DC_MAINTENANCE', 'CCTV_RECEIVING'] as const).map(
      (code) => {
        const areaCode: ChecklistAreaCode =
          code === 'CCTV_RECEIVING' ? 'CCTV_ROOM' : 'DATA_CENTER';
        return [code, mergeTemplate(code, devicesByArea(areaCode))];
      },
    ),
  );

  const storageDevice = deviceByName('Storage (SAN/NAS)');
  const nvrDevice = deviceByName('NVR/DVR');
  const camerasDevice = deviceByName('CCTV Cameras');
  const screensDevice = deviceByName('Monitoring Screens/Video Wall');

  const stories: Record<FaultStory['key'], FaultStory> = {
    storage: {
      key: 'storage',
      faultId: new Types.ObjectId(),
      requestId: new Types.ObjectId(),
      number: await nextNumber('DCF'),
      requestNumber: await nextNumber('MR'),
      occurrences: [],
    },
    temperature: {
      key: 'temperature',
      faultId: new Types.ObjectId(),
      requestId: new Types.ObjectId(),
      number: await nextNumber('DCF'),
      requestNumber: await nextNumber('MR'),
      occurrences: [],
    },
    nvr: {
      key: 'nvr',
      faultId: new Types.ObjectId(),
      requestId: new Types.ObjectId(),
      number: await nextNumber('DCF'),
      requestNumber: await nextNumber('MR'),
      occurrences: [],
    },
  };

  // Slot exceptions (offsets relative to the seed Cairo date).
  const missedSlot = { offset: -13, templateCode: 'CCTV_RECEIVING', shift: 'EVENING' };
  const excusedSlotSpec = { offset: -3, templateCode: 'DC_MAINTENANCE', shift: 'MORNING' };
  const emergencySlot = { offset: -4, templateCode: 'DC_RECEIVING', shift: 'EVENING' };
  const isExceptionSlot = (
    spec: { offset: number; templateCode: string; shift: string },
    offset: number,
    slot: ExpectedSlotIdentity,
  ) =>
    spec.offset === offset &&
    spec.templateCode === slot.templateCode &&
    spec.shift === slot.shift;

  // Today: seed only slots whose inspection moment has passed, and always
  // leave one current-shift slot open for the live demo submission.
  const cairoHour = cairoWallClock(now).hour;
  const liveDemoSlot: ExpectedSlotIdentity | null =
    cairoHour >= 8 && cairoHour < 16
      ? { areaCode: 'DATA_CENTER', templateCode: 'DC_MAINTENANCE', shift: 'MORNING' }
      : cairoHour >= 16
        ? { areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'EVENING' }
        : null;
  const seedTodaySlot = (slot: ExpectedSlotIdentity): boolean => {
    if (
      liveDemoSlot &&
      slot.templateCode === liveDemoSlot.templateCode &&
      slot.shift === liveDemoSlot.shift
    ) {
      return false;
    }
    const start = shiftWindow(today, slot.shift).start;
    // +90 min: every seeded inspection/submission stamp for the shift is
    // safely in the past (latest is start+63 inspected, +81 submitted).
    return now.getTime() >= start.getTime() + 90 * 60 * 1000;
  };

  const readingValue = (
    readingKey: string,
    rand: () => number,
    offset: number,
    slot: ExpectedSlotIdentity,
  ): number => {
    switch (readingKey) {
      case 'roomTemperature':
        if (offset === -3 && slot.templateCode === 'DC_RECEIVING' && slot.shift === 'EVENING') {
          return 29.4; // out-of-range story → temperature fault
        }
        return round1(20.5 + rand() * 3.5);
      case 'roomHumidity':
        return Math.round(44 + rand() * 12);
      case 'supplyAirTemperature':
        return round1(16 + rand() * 3);
      case 'returnAirTemperature':
        return round1(23 + rand() * 4);
      case 'batteryTemperature':
        return round1(24 + rand() * 4);
      case 'upsChargePercent':
        return Math.round(96 + rand() * 4);
      case 'upsLoadPercent':
        return Math.round(38 + rand() * 24);
      case 'backupRuntimeMinutes':
        return Math.round(45 + rand() * 45);
      default:
        return 0;
    }
  };

  const itemOverride = (
    offset: number,
    slot: ExpectedSlotIdentity,
    itemKey: string,
    deviceId?: string,
  ): FindingOverride | undefined => {
    // Closed storage fault: DOWN in every DC check six days ago.
    if (offset === -6 && deviceId === storageDevice._id.toString()) {
      return {
        state: 'DOWN',
        note: 'وحدة التخزين لا تستجيب، وتم فتح بلاغ عطل ومتابعته مع فريق الدعم. (بيانات تجريبية)',
        critical: true,
        impactDegree: 'HIGH',
      };
    }
    // Open NVR fault: one of four recorders down from two evenings ago on.
    const nvrFaultActive =
      offset > -2 ||
      (offset === -2 && slot.shift === 'EVENING');
    if (nvrFaultActive && deviceId === nvrDevice._id.toString()) {
      return {
        state: 'PARTIAL',
        downCount: 1,
        note: 'جهاز تسجيل واحد من أربعة متوقف، والتسجيل مستمر على باقي الأجهزة. (بيانات تجريبية)',
        critical: true,
        impactDegree: 'HIGH',
      };
    }
    if (
      deviceId === camerasDevice._id.toString() &&
      slot.shift === 'EVENING' &&
      [-11, -7, -5].includes(offset)
    ) {
      return {
        state: 'PARTIAL',
        downCount: 2,
        note: 'كاميرتان متوقفتان مؤقتًا وجارٍ فحص التوصيلات. (بيانات تجريبية)',
        critical: false,
      };
    }
    if (
      deviceId === screensDevice._id.toString() &&
      offset === -9 &&
      slot.shift === 'MORNING'
    ) {
      return {
        state: 'PARTIAL',
        downCount: 1,
        note: 'شاشة واحدة بجدار العرض تحتاج ضبط إشارة. (بيانات تجريبية)',
        critical: false,
      };
    }
    if (itemKey === 'filtersCleaning' && [-10, -2].includes(offset)) {
      return {
        state: 'PARTIAL',
        note: 'الفلاتر تحتاج تنظيفًا مجدولًا هذا الأسبوع. (بيانات تجريبية)',
        critical: false,
      };
    }
    return undefined;
  };

  let submissions = 0;
  let todaySubmissions = 0;
  let emergencyChecks = 0;
  let amendmentSubmissionId: Types.ObjectId | null = null;

  for (let offset = -13; offset <= 0; offset += 1) {
    const serviceDate = day(offset);
    for (const [slotIndex, slot] of EXPECTED_DAILY_SLOTS.entries()) {
      if (isExceptionSlot(missedSlot, offset, slot)) continue;
      if (isExceptionSlot(excusedSlotSpec, offset, slot)) continue;
      if (offset === 0 && !seedTodaySlot(slot)) continue;

      const emergency = isExceptionSlot(emergencySlot, offset, slot);
      // 3/2 rotation alternating by day: never one engineer doing all five.
      const performer = emergency
        ? manager
        : (engineers[(Math.abs(offset) + slotIndex) % 2] as SeedActor);
      const template = templates.get(slot.templateCode) as MergedTemplate;
      const rand = mulberry32(hashString(`${serviceDate}|${slot.templateCode}|${slot.shift}`));

      const inspectedHour = slot.shift === 'MORNING' ? 8 : 16;
      let inspectedAt = at(serviceDate, inspectedHour, 35 + slotIndex * 7);
      let submittedAt = new Date(inspectedAt.getTime() + 18 * 60 * 1000);
      if (offset === -8 && slot.templateCode === 'CCTV_RECEIVING' && slot.shift === 'EVENING') {
        inspectedAt = at(serviceDate, 19, 10); // late inspection example
        submittedAt = at(serviceDate, 19, 25);
      }
      if (offset === -9 && slot.templateCode === 'DC_RECEIVING' && slot.shift === 'MORNING') {
        submittedAt = at(serviceDate, 16, 20); // submitted-late example
      }

      const itemResults = [
        ...template.deviceItems.map((item) => {
          const override = itemOverride(offset, slot, item.itemKey, item.deviceId);
          const state = override?.state ?? 'OK';
          const storyKey =
            override?.critical && item.deviceId === storageDevice._id.toString()
              ? 'storage'
              : override?.critical && item.deviceId === nvrDevice._id.toString()
                ? 'nvr'
                : undefined;
          return {
            itemKey: item.itemKey,
            kind: 'DEVICE' as const,
            deviceId: new Types.ObjectId(item.deviceId),
            label: item.label,
            labelAr: item.labelAr,
            state,
            note: override?.note,
            quantity: item.granularity === 'ROLLUP' ? item.quantity : undefined,
            downCount:
              item.granularity === 'ROLLUP'
                ? (override?.downCount ?? (state === 'DOWN' ? item.quantity : 0))
                : undefined,
            critical: override?.critical ?? false,
            impactDegree: override?.impactDegree,
            faultReportId: storyKey ? stories[storyKey].faultId : undefined,
            storyKey,
          };
        }),
        ...template.facilityItems.map((item) => {
          const override = itemOverride(offset, slot, item.itemKey);
          return {
            itemKey: item.itemKey,
            kind: 'FACILITY' as const,
            deviceId: undefined,
            label: item.label,
            labelAr: item.labelAr,
            state: override?.state ?? ('OK' as ChecklistResultState),
            note: override?.note,
            quantity: undefined,
            downCount: undefined,
            critical: override?.critical ?? false,
            impactDegree: override?.impactDegree,
            faultReportId: undefined,
            storyKey: undefined as FaultStory['key'] | undefined,
          };
        }),
      ];

      const readings = template.readings.map((reading) => {
        const value = readingValue(reading.readingKey, rand, offset, slot);
        const inRange =
          (reading.allowedMin === undefined || value >= reading.allowedMin) &&
          (reading.allowedMax === undefined || value <= reading.allowedMax);
        const isTemperatureStory =
          reading.readingKey === 'roomTemperature' && !inRange;
        return {
          readingKey: reading.readingKey,
          label: reading.label,
          labelAr: reading.labelAr,
          value,
          unit: reading.unit,
          allowedMin: reading.allowedMin,
          allowedMax: reading.allowedMax,
          inRange,
          note: isTemperatureStory
            ? 'حرارة الغرفة أعلى من الحد المسموح، وتم رفع التبريد وفتح بلاغ. (بيانات تجريبية)'
            : undefined,
          critical: isTemperatureStory,
          impactDegree: isTemperatureStory ? ('MEDIUM' as const) : undefined,
          faultReportId: isTemperatureStory ? stories.temperature.faultId : undefined,
          storyKey: isTemperatureStory ? ('temperature' as const) : undefined,
        };
      });

      const overallState = deriveOverallState(
        itemResults.map((item) => item.state),
        readings.map((reading) => reading.inRange),
      );
      const number = await nextNumber('CHK');
      const submissionId = new Types.ObjectId();
      const [submission] = await ChecklistSubmission.create([
        {
          _id: submissionId,
          number,
          areaCode: slot.areaCode,
          templateCode: slot.templateCode,
          templateVersion: template.templateVersion,
          registryFingerprint: template.registryFingerprint,
          serviceDate,
          shift: slot.shift,
          performerId: performer.id,
          performerName: performer.name,
          performerNameAr: performer.nameAr,
          performerRole: emergency ? 'MAINTENANCE_MANAGER' : 'ENGINEER',
          emergency,
          emergencyReason: emergency
            ? 'لا يوجد مهندس مناوب في هذا الوردية — فحص طارئ بواسطة المدير. (بيانات تجريبية)'
            : undefined,
          inspectedAt,
          submittedAt,
          late: isLateInspection(slot.templateCode, serviceDate, slot.shift, inspectedAt),
          submittedLate: submittedAt.getTime() >= shiftWindow(serviceDate, slot.shift).end.getTime(),
          overallState,
          overallNote:
            offset === -1 && slot.templateCode === 'DC_RECEIVING' && slot.shift === 'MORNING'
              ? 'تمت مراجعة قراءات التبريد مع المدير. (بيانات تجريبية)'
              : undefined,
          itemResults: itemResults.map(({ storyKey: _storyKey, ...item }) => item),
          readings: readings.map(({ storyKey: _storyKey, ...reading }) => reading),
          notesActions:
            overallState === 'OK'
              ? 'تم الفحص ولا توجد ملاحظات. (بيانات تجريبية)'
              : 'تم تسجيل الملاحظات ومتابعة البلاغات المرتبطة. (بيانات تجريبية)',
          idempotencyKey: `seed-${serviceDate}-${slot.templateCode}-${slot.shift}`,
          seeded: true,
          isVoided: false,
          corrections: [],
          amendments: [],
        },
      ]);
      if (!submission) throw new Error('Unable to seed checklist submission');
      await pinTimestamps(ChecklistSubmission.collection, submissionId, submittedAt);
      submissions += 1;
      if (offset === 0) todaySubmissions += 1;
      if (emergency) emergencyChecks += 1;
      if (offset === -1 && slot.templateCode === 'DC_RECEIVING' && slot.shift === 'MORNING') {
        amendmentSubmissionId = submissionId;
      }

      await auditSeeded({
        actor: performer,
        action: emergency
          ? 'CHECKLIST_EMERGENCY_SUBMISSION_CREATED'
          : 'CHECKLIST_SUBMISSION_CREATED',
        entityType: 'ChecklistSubmission',
        entityId: submissionId,
        description: `Submitted ${slot.templateCode} check ${number} for ${serviceDate} ${slot.shift}`,
        descriptionKey: 'checklistSubmissionCreated',
        code: number,
        at: submittedAt,
        metadata: { areaCode: slot.areaCode, templateCode: slot.templateCode, serviceDate, shift: slot.shift },
      });

      for (const entry of [...itemResults, ...readings]) {
        if (!entry.storyKey) continue;
        const story = stories[entry.storyKey as FaultStory['key']];
        if (!story.firstSubmissionId) {
          story.firstSubmissionId = submissionId;
          story.firstPerformer = performer;
          story.firstInspectedAt = inspectedAt;
        }
        story.occurrences.push({
          at: submittedAt,
          checklistSubmissionId: submissionId,
          note:
            'note' in entry && entry.note
              ? entry.note
              : 'Critical finding recorded in seeded check.',
          stateSnapshot:
            'state' in entry ? entry.state : undefined,
          readingSnapshot:
            'value' in entry
              ? `${entry.value} ${'unit' in entry ? entry.unit : ''}`.trim()
              : undefined,
          reportedBy: performer.id,
          reportedByName: performer.name,
          reportedByNameAr: performer.nameAr,
        });
      }
    }
  }

  // Excused slot (seeded): excluded from denominators, shown separately.
  const excusedDate = day(excusedSlotSpec.offset);
  const [excused] = await ChecklistExcusedSlot.create([
    {
      areaCode: 'DATA_CENTER',
      templateCode: 'DC_MAINTENANCE',
      serviceDate: excusedDate,
      shift: 'MORNING',
      reason: 'لا يوجد مهندس مناوب في هذا اليوم. (بيانات تجريبية)',
      excusedBy: manager.id,
      excusedByName: manager.name,
      excusedByRole: manager.role,
      excusedAt: at(excusedDate, 9),
      seeded: true,
    },
  ]);
  if (excused) {
    await pinTimestamps(ChecklistExcusedSlot.collection, excused._id, at(excusedDate, 9));
    await auditSeeded({
      actor: manager,
      action: 'CHECKLIST_SLOT_EXCUSED',
      entityType: 'ChecklistExcusedSlot',
      entityId: excused._id,
      description: `Excused DC_MAINTENANCE slot ${excusedDate} MORNING`,
      descriptionKey: 'checklistSlotExcused',
      at: at(excusedDate, 9),
    });
  }

  // Manager amendment on yesterday's DC receiving check (MGR/ADM only).
  if (amendmentSubmissionId) {
    const amendmentAt = at(day(-1), 14, 30);
    await ChecklistSubmission.updateOne(
      { _id: amendmentSubmissionId },
      {
        $push: {
          amendments: {
            authorId: manager.id,
            authorName: manager.name,
            authorNameAr: manager.nameAr,
            authorRole: manager.role,
            at: amendmentAt,
            text: 'تمت مراجعة قراءات التبريد والتحقق منها مع المهندس المناوب. (بيانات تجريبية)',
            reportAnnotation: {
              text: 'قراءات التبريد تمت مراجعتها يدويًا. (بيانات تجريبية)',
              appliesTo: 'DAILY',
              periodKey: day(-1),
            },
          },
        },
      },
    );
    await auditSeeded({
      actor: manager,
      action: 'CHECKLIST_AMENDMENT_CREATED',
      entityType: 'ChecklistSubmission',
      entityId: amendmentSubmissionId,
      description: 'Amendment note on seeded DC receiving check',
      descriptionKey: 'checklistAmendmentCreated',
      at: amendmentAt,
    });
  }

  // --- Fault stories: request + MNU-DC-F-01 report, seeded, backdated. ---
  const faultSpecs: Array<{
    story: FaultStory;
    areaCode: ChecklistAreaCode;
    deviceId?: Types.ObjectId;
    facilityItemKey?: string;
    openFaultKey?: string;
    subjectLabel: string;
    subjectLabelAr: string;
    faultType: 'STORAGE' | 'COOLING' | 'BACKUP';
    category: 'Hardware' | 'Air Conditioning' | 'Software';
    priority: 'HIGH' | 'MEDIUM';
    impactDegree: ChecklistImpactDegree;
    description: string;
    requestStatus: 'CLOSED' | 'SUBMITTED';
    closedAt?: Date;
    impact: {
      affectedUsers: number | null;
      expectedDowntime: 'H1_4' | 'LT_1H' | null;
      workImpact: 'MINOR' | 'MEDIUM' | null;
      assessedBy?: Types.ObjectId;
      assessedByName?: string;
      assessedAt?: Date;
    };
  }> = [
    {
      story: stories.storage,
      areaCode: 'DATA_CENTER',
      deviceId: storageDevice._id,
      subjectLabel: storageDevice.name,
      subjectLabelAr: storageDevice.nameAr,
      faultType: 'STORAGE',
      category: 'Hardware',
      priority: 'HIGH',
      impactDegree: 'HIGH',
      description: 'وحدة التخزين لا تستجيب أثناء الفحص اليومي. (بيانات تجريبية)',
      requestStatus: 'CLOSED',
      closedAt: at(day(-5), 11),
      impact: {
        affectedUsers: 12,
        expectedDowntime: 'H1_4',
        workImpact: 'MINOR',
        assessedBy: manager.id,
        assessedByName: manager.name,
        assessedAt: at(day(-6), 12),
      },
    },
    {
      story: stories.temperature,
      areaCode: 'DATA_CENTER',
      facilityItemKey: 'roomTemperature',
      subjectLabel: 'Room temperature',
      subjectLabelAr: 'حرارة الغرفة',
      faultType: 'COOLING',
      category: 'Air Conditioning',
      priority: 'MEDIUM',
      impactDegree: 'MEDIUM',
      description: 'حرارة غرفة مركز البيانات 29.4°م أعلى من الحد المسموح. (بيانات تجريبية)',
      requestStatus: 'CLOSED',
      closedAt: at(day(-2), 10),
      impact: {
        affectedUsers: 0,
        expectedDowntime: 'LT_1H',
        workImpact: 'MINOR',
        assessedBy: manager.id,
        assessedByName: manager.name,
        assessedAt: at(day(-3), 18),
      },
    },
    {
      story: stories.nvr,
      areaCode: 'CCTV_ROOM',
      deviceId: nvrDevice._id,
      openFaultKey: deviceOpenFaultKey(nvrDevice._id),
      subjectLabel: nvrDevice.name,
      subjectLabelAr: nvrDevice.nameAr,
      faultType: 'BACKUP',
      category: 'Software',
      priority: 'HIGH',
      impactDegree: 'HIGH',
      description: 'جهاز تسجيل واحد من أربعة متوقف بغرفة المراقبة. (بيانات تجريبية)',
      requestStatus: 'SUBMITTED',
      // Not assessed yet: stays null, printed «لم يُقيَّم بعد» (FR-063).
      impact: { affectedUsers: null, expectedDowntime: null, workImpact: null },
    },
  ];

  let notifications = 0;
  for (const spec of faultSpecs) {
    const { story } = spec;
    const reporter = story.firstPerformer as SeedActor;
    const createdAt = story.occurrences[0]?.at as Date;
    const area = areaByCode.get(spec.areaCode);
    if (!area) throw new Error(`Seed area not found: ${spec.areaCode}`);
    const titleAr = `بلاغ عطل ${spec.subjectLabelAr} — ${story.number}`.slice(0, 160);
    const title = `Fault report ${spec.subjectLabel} — ${story.number}`.slice(0, 160);

    await MaintenanceRequest.create([
      {
        _id: story.requestId,
        requestNumber: story.requestNumber,
        requesterId: reporter.id,
        title,
        titleAr,
        description: spec.description,
        descriptionAr: spec.description,
        category: spec.category,
        priority: spec.priority,
        locationId: area.locationId,
        equipmentDescription: spec.subjectLabel,
        equipmentDescriptionAr: spec.subjectLabelAr,
        attachments: [],
        status: spec.requestStatus,
        reviewedBy: spec.requestStatus === 'CLOSED' ? manager.id : undefined,
        reviewedAt: spec.requestStatus === 'CLOSED' ? spec.closedAt : undefined,
        originType: 'CHECKLIST_FAULT',
        faultReportId: story.faultId,
        reopenCount: 0,
      },
    ]);
    await pinTimestamps(
      MaintenanceRequest.collection,
      story.requestId,
      createdAt,
      spec.closedAt ?? createdAt,
    );

    await FaultReport.create([
      {
        _id: story.faultId,
        number: story.number,
        documentCode: 'MNU-DC-F-01',
        source: 'CHECKLIST',
        areaCode: spec.areaCode,
        deviceId: spec.deviceId,
        facilityItemKey: spec.facilityItemKey,
        subjectLabel: spec.subjectLabel,
        subjectLabelAr: spec.subjectLabelAr,
        checklistSubmissionId: story.firstSubmissionId,
        maintenanceRequestId: story.requestId,
        openFaultKey: spec.openFaultKey,
        reporter: {
          userId: reporter.id,
          name: reporter.name,
          nameAr: reporter.nameAr,
          role: reporter.role,
          department: reporter.department,
          departmentAr: reporter.departmentAr,
          internalPhone: reporter.contactPhone,
          email: reporter.email,
        },
        faultType: spec.faultType,
        description: spec.description,
        occurredAt: story.firstInspectedAt,
        impactDegree: spec.impactDegree,
        affectedServices: spec.subjectLabelAr,
        actionsTaken: [{ kind: 'SERVICE_CHECK' }, { kind: 'LOG_REVIEW' }],
        impact: spec.impact,
        occurrences: story.occurrences,
        escalations: [],
        seeded: true,
      },
    ]);
    await pinTimestamps(
      FaultReport.collection,
      story.faultId,
      createdAt,
      story.occurrences[story.occurrences.length - 1]?.at ?? createdAt,
    );

    await auditSeeded({
      actor: reporter,
      action: 'CHECKLIST_FAULT_CREATED',
      entityType: 'FaultReport',
      entityId: story.faultId,
      description: `Created fault ${story.number} (${spec.subjectLabel}) with queue request ${story.requestNumber}`,
      descriptionKey: 'checklistFaultCreated',
      code: story.number,
      at: createdAt,
    });
    for (const occurrence of story.occurrences.slice(1)) {
      await auditSeeded({
        actor: {
          id: occurrence.reportedBy,
          name: occurrence.reportedByName,
          nameAr: occurrence.reportedByNameAr,
          role: 'ENGINEER',
          email: '',
        },
        action: 'CHECKLIST_FAULT_OCCURRENCE_APPENDED',
        entityType: 'FaultReport',
        entityId: story.faultId,
        description: `Appended occurrence to fault ${story.number} (${spec.subjectLabel})`,
        descriptionKey: 'checklistFaultOccurrenceAppended',
        code: story.number,
        at: occurrence.at,
      });
    }

    // Manager/admin notification for the still-open fault stays unread so
    // the showcase login shows it; closed faults' alerts are read history.
    for (const recipient of [manager, admin]) {
      const [notification] = await Notification.create([
        {
          userId: recipient.id,
          type: 'CHECKLIST_FAULT_CREATED',
          title: 'New critical fault report',
          message: `${story.number} · ${spec.subjectLabel} · ${story.requestNumber} is in the manager queue`,
          titleKey: 'checklistFaultCreated',
          messageKey: 'checklistFaultCreatedMsg',
          params: {
            code: story.number,
            requestCode: story.requestNumber,
            title: { en: spec.subjectLabel, ar: spec.subjectLabelAr },
          },
          relatedEntityType: 'FaultReport',
          relatedEntityId: story.faultId,
          linkUrl: `/checklist/faults/${story.faultId.toString()}`,
          isRead: spec.requestStatus === 'CLOSED',
        },
      ]);
      if (notification) {
        await pinTimestamps(Notification.collection, notification._id, createdAt);
        notifications += 1;
      }
    }
  }

  // --- Handovers: one approved, one pending (age-capped). ---
  const handoverConditions = (areaCode: ChecklistAreaCode) =>
    devicesByArea(areaCode).map((device) => ({
      deviceId: device._id,
      name: device.name,
      nameAr: device.nameAr,
      category: device.category,
      categoryAr: device.categoryAr,
      granularity: device.granularity,
      model: device.model,
      serialNumber: device.serialNumber,
      quantity: device.quantity,
      condition:
        device._id.toString() === camerasDevice._id.toString()
          ? ('PARTIAL' as const)
          : ('OK' as const),
      notes:
        device._id.toString() === camerasDevice._id.toString()
          ? 'كاميرتان تحت المتابعة. (بيانات تجريبية)'
          : undefined,
      isActive: device.isActive,
      deactivated: !device.isActive,
    }));
  const handoverTasks = (areaCode: ChecklistAreaCode, doneCount: number) =>
    HANDOVER_MAINTENANCE_TASKS[areaCode].map((task, index) => ({
      taskKey: task.key,
      label: task.label,
      labelAr: task.labelAr,
      done: index < doneCount,
      notes: index < doneCount ? undefined : 'مجدولة للأسبوع القادم. (بيانات تجريبية)',
    }));
  const handoverChecks = (areaCode: ChecklistAreaCode) =>
    HANDOVER_OPERATIONAL_CHECKS[areaCode].map((check) => ({
      checkKey: check.key,
      label: check.label,
      labelAr: check.labelAr,
      state:
        check.key === 'cameraAvailability'
          ? ('PARTIAL' as const)
          : ('OK' as const),
      notes:
        check.key === 'cameraAvailability'
          ? 'كاميرتان تحت المتابعة. (بيانات تجريبية)'
          : undefined,
    }));
  const handoverKpis = (values: Record<string, number>) =>
    HANDOVER_KPI_DEFINITIONS.map((definition) => ({
      kpiKey: definition.kpiKey,
      label: definition.label,
      labelAr: definition.labelAr,
      value: values[definition.kpiKey] as number,
      unit: definition.unit,
      target: definition.target,
      targetAr: definition.targetAr,
      attained: handoverKpiAttained(
        definition.kpiKey,
        values[definition.kpiKey] as number,
      ),
      selfReported: true as const,
    }));

  const approvedHandoverId = new Types.ObjectId();
  const approvedNumber = await nextNumber('HND');
  const approvedCreatedAt = at(day(-10), 12);
  const approvedAt = at(day(-9), 10);
  await HandoverRecord.create([
    {
      _id: approvedHandoverId,
      number: approvedNumber,
      areaCode: 'CCTV_ROOM',
      status: 'APPROVED',
      createdBy: engineerA.id,
      createdByName: engineerA.name,
      createdByNameAr: engineerA.nameAr,
      createdByRole: 'ENGINEER',
      issueDate: day(-10),
      issuingParty: 'وحدة تكنولوجيا المعلومات والتحول الرقمي (بيانات تجريبية)',
      assignmentReference: 'تكليف تجريبي',
      handoverDate: day(-10),
      receivingDate: day(-10),
      department: engineerA.departmentAr ?? engineerA.department ?? '',
      locationId: areaByCode.get('CCTV_ROOM')?.locationId,
      handingOver: {
        userId: engineerA.id,
        name: engineerA.name,
        nameAr: engineerA.nameAr,
        role: 'ENGINEER',
      },
      receiving: {
        userId: engineerB.id,
        name: engineerB.name,
        nameAr: engineerB.nameAr,
        role: 'ENGINEER',
        acceptance: {
          mode: 'ACCOUNT',
          acceptedById: engineerB.id,
          acceptedByName: engineerB.name,
          acceptedByNameAr: engineerB.nameAr,
          acceptedAt: at(day(-10), 13),
        },
      },
      recordType: 'محضر استلام وتسلم',
      purpose: 'نقل عهدة غرفة المراقبة بالكاميرات بين المهندسين المناوبين. (بيانات تجريبية)',
      areaState: 'PARTIAL',
      generalNotes: 'تمت مراجعة العهدة بالكامل. (بيانات تجريبية)',
      deviceConditions: handoverConditions('CCTV_ROOM'),
      maintenanceTasks: handoverTasks('CCTV_ROOM', 8),
      operationalChecks: handoverChecks('CCTV_ROOM'),
      kpis: handoverKpis({ uptimePercent: 99.95, roomTemperature: 22.5, networkLatencyMs: 3 }),
      kpiSourceNote: 'قياسات ذاتية من أنظمة المراقبة. (بيانات تجريبية)',
      kpiPeriodStart: day(-17),
      kpiPeriodEnd: day(-10),
      undertakings: 'الالتزام بالفحص اليومي والإبلاغ الفوري عن الأعطال. (بيانات تجريبية)',
      notesRecommendations: 'متابعة الكاميرتين المتوقفتين. (بيانات تجريبية)',
      approval: {
        approverId: manager.id,
        approverName: manager.name,
        approverNameAr: manager.nameAr,
        approverRole: 'MAINTENANCE_MANAGER',
        at: approvedAt,
        decision: 'APPROVED',
      },
      amendments: [],
      seeded: true,
    },
  ]);
  await pinTimestamps(HandoverRecord.collection, approvedHandoverId, approvedCreatedAt, approvedAt);
  await auditSeeded({
    actor: engineerA,
    action: 'CHECKLIST_HANDOVER_CREATED',
    entityType: 'HandoverRecord',
    entityId: approvedHandoverId,
    description: `Created handover ${approvedNumber} for CCTV_ROOM`,
    descriptionKey: 'checklistHandoverCreated',
    code: approvedNumber,
    at: approvedCreatedAt,
  });
  await auditSeeded({
    actor: manager,
    action: 'CHECKLIST_HANDOVER_APPROVED',
    entityType: 'HandoverRecord',
    entityId: approvedHandoverId,
    description: `Approved handover ${approvedNumber}`,
    descriptionKey: 'checklistHandoverApproved',
    code: approvedNumber,
    at: approvedAt,
  });

  const pendingHandoverId = new Types.ObjectId();
  const pendingNumber = await nextNumber('HND');
  const pendingCreatedAt = at(day(-1), 15);
  await HandoverRecord.create([
    {
      _id: pendingHandoverId,
      number: pendingNumber,
      areaCode: 'DATA_CENTER',
      status: 'PENDING_APPROVAL',
      createdBy: engineerB.id,
      createdByName: engineerB.name,
      createdByNameAr: engineerB.nameAr,
      createdByRole: 'ENGINEER',
      issueDate: day(-1),
      issuingParty: 'وحدة تكنولوجيا المعلومات والتحول الرقمي (بيانات تجريبية)',
      assignmentReference: 'تكليف تجريبي',
      handoverDate: day(-1),
      receivingDate: day(-1),
      department: engineerB.departmentAr ?? engineerB.department ?? '',
      locationId: areaByCode.get('DATA_CENTER')?.locationId,
      handingOver: {
        userId: engineerB.id,
        name: engineerB.name,
        nameAr: engineerB.nameAr,
        role: 'ENGINEER',
      },
      receiving: {
        userId: engineerA.id,
        name: engineerA.name,
        nameAr: engineerA.nameAr,
        role: 'ENGINEER',
        acceptance: {
          mode: 'ACCOUNT',
          acceptedById: engineerA.id,
          acceptedByName: engineerA.name,
          acceptedByNameAr: engineerA.nameAr,
          acceptedAt: at(day(-1), 16),
        },
      },
      recordType: 'محضر استلام وتسلم',
      purpose: 'نقل عهدة مركز البيانات بين المهندسين المناوبين. (بيانات تجريبية)',
      areaState: 'OK',
      generalNotes: 'بانتظار اعتماد المدير. (بيانات تجريبية)',
      deviceConditions: handoverConditions('DATA_CENTER'),
      maintenanceTasks: handoverTasks('DATA_CENTER', 7),
      operationalChecks: handoverChecks('DATA_CENTER'),
      kpis: handoverKpis({ uptimePercent: 99.92, roomTemperature: 23.1, networkLatencyMs: 4 }),
      kpiSourceNote: 'قياسات ذاتية من أنظمة المراقبة. (بيانات تجريبية)',
      kpiPeriodStart: day(-8),
      kpiPeriodEnd: day(-1),
      undertakings: 'الالتزام بالفحص اليومي والإبلاغ الفوري عن الأعطال. (بيانات تجريبية)',
      notesRecommendations: 'لا توجد توصيات إضافية. (بيانات تجريبية)',
      amendments: [],
      seeded: true,
    },
  ]);
  await pinTimestamps(HandoverRecord.collection, pendingHandoverId, pendingCreatedAt);
  await auditSeeded({
    actor: engineerB,
    action: 'CHECKLIST_HANDOVER_CREATED',
    entityType: 'HandoverRecord',
    entityId: pendingHandoverId,
    description: `Created handover ${pendingNumber} for DATA_CENTER`,
    descriptionKey: 'checklistHandoverCreated',
    code: pendingNumber,
    at: pendingCreatedAt,
  });
  for (const recipient of [manager, admin]) {
    const [notification] = await Notification.create([
      {
        userId: recipient.id,
        type: 'HANDOVER_PENDING_APPROVAL',
        title: 'Handover minutes pending approval',
        message: `Handover ${pendingNumber} is pending approval`,
        titleKey: 'checklistHandoverPending',
        messageKey: 'checklistHandoverPendingMsg',
        params: { code: pendingNumber },
        relatedEntityType: 'HandoverRecord',
        relatedEntityId: pendingHandoverId,
        linkUrl: `/checklist/handovers/${pendingHandoverId.toString()}`,
        isRead: false,
      },
    ]);
    if (notification) {
      await pinTimestamps(Notification.collection, notification._id, pendingCreatedAt);
      notifications += 1;
    }
  }

  return {
    engineers: engineers.length,
    areas: areas.length,
    devices: devices.length,
    submissions,
    todaySubmissions,
    excusedSlots: 1,
    missedSlots: 1,
    emergencyChecks,
    faults: faultSpecs.length,
    openFaults: faultSpecs.filter((spec) => spec.requestStatus !== 'CLOSED').length,
    handovers: 2,
    pendingHandovers: 1,
    notifications,
    moduleStartDate,
  };
}
