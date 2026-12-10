import type { Express } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addServiceDays,
  cairoDateString,
  cairoWallTimeToUtc,
  weekStartSaturday,
} from '../../src/shared/utils/cairoTime';

// Spec 003 Phase 7 (T053–T059): daily/weekly reports recomputed from
// stored records (FR-036–FR-038/FR-044/FR-045/FR-052/FR-066, SC-005),
// role gates (FR-048/SC-006), denominator exclusions, closure-time
// definitions, recurring dedupe, KPI latest-approved-per-area, dashboard
// summary equality. Fixtures are backdated into a fully-ended past week
// (late cutoff passed) so regeneration must be stable.

let replSet: MongoMemoryReplSet;
let app: Express;
const tokens = new Map<string, string>();
const userIds = new Map<string, string>();
/* eslint-disable @typescript-eslint/no-explicit-any */
let models: Record<string, any>;
/* eslint-enable @typescript-eslint/no-explicit-any */

const TODAY = cairoDateString();
const WEEK_START = addServiceDays(weekStartSaturday(TODAY), -14);
const day = (offset: number) => addServiceDays(WEEK_START, offset);
const at = (serviceDate: string, hour: number) =>
  cairoWallTimeToUtc(serviceDate, hour);

function bearer(key: string): string {
  const token = tokens.get(key);
  if (!token) throw new Error(`Missing token for ${key}`);
  return `Bearer ${token}`;
}

async function demoLogin(role: string): Promise<string> {
  const response = await request(app)
    .post('/api/v1/auth/demo-login')
    .send({ role })
    .expect(200);
  return response.body.token as string;
}

let submissionSeq = 9000;
interface SubmissionFixture {
  serviceDate: string;
  areaCode: string;
  templateCode: string;
  shift: string;
  performerKey: string;
  performerRole?: string;
  emergency?: boolean;
  late?: boolean;
  seeded?: boolean;
  isVoided?: boolean;
  deviceState?: { deviceId: string; state: string };
  temperature?: number;
  humidity?: number;
  corrections?: unknown[];
  amendments?: unknown[];
}

async function insertSubmission(fixture: SubmissionFixture) {
  submissionSeq += 1;
  const performer = await models.User.findById(userIds.get(fixture.performerKey)).lean();
  const hour = fixture.shift === 'MORNING' ? 9 : 17;
  return models.ChecklistSubmission.create({
    number: `CHK-${submissionSeq}`,
    areaCode: fixture.areaCode,
    templateCode: fixture.templateCode,
    templateVersion: 1,
    registryFingerprint: 'phase7-fixture',
    serviceDate: fixture.serviceDate,
    shift: fixture.shift,
    performerId: performer._id,
    performerName: performer.name,
    performerNameAr: performer.nameAr ?? performer.name,
    performerRole: fixture.performerRole ?? 'ENGINEER',
    emergency: fixture.emergency ?? false,
    emergencyReason: fixture.emergency ? 'No engineer on duty' : undefined,
    inspectedAt: at(fixture.serviceDate, hour),
    submittedAt: at(fixture.serviceDate, hour + 1),
    late: fixture.late ?? false,
    submittedLate: false,
    overallState: fixture.deviceState?.state ?? 'OK',
    itemResults: [
      {
        itemKey: fixture.deviceState ? `device:${fixture.deviceState.deviceId}` : 'facility:power',
        kind: fixture.deviceState ? 'DEVICE' : 'FACILITY',
        deviceId: fixture.deviceState?.deviceId,
        label: 'Fixture Device A',
        labelAr: 'جهاز الاختبار أ',
        state: fixture.deviceState?.state ?? 'OK',
        note: fixture.deviceState && fixture.deviceState.state !== 'OK' ? 'fixture note' : undefined,
        critical: Boolean(fixture.deviceState && fixture.deviceState.state !== 'OK'),
        impactDegree:
          fixture.deviceState && fixture.deviceState.state !== 'OK' ? 'HIGH' : undefined,
      },
    ],
    readings: [
      {
        readingKey: 'roomTemperature',
        label: 'Room temperature',
        labelAr: 'حرارة الغرفة',
        value: fixture.temperature ?? 22,
        unit: '°C',
        allowedMin: 18,
        allowedMax: 27,
        inRange: (fixture.temperature ?? 22) >= 18 && (fixture.temperature ?? 22) <= 27,
        critical: (fixture.temperature ?? 22) > 27,
        impactDegree: (fixture.temperature ?? 22) > 27 ? 'HIGH' : undefined,
      },
      {
        readingKey: 'roomHumidity',
        label: 'Room humidity',
        labelAr: 'رطوبة الغرفة',
        value: fixture.humidity ?? 50,
        unit: '%',
        allowedMin: 40,
        allowedMax: 60,
        inRange: (fixture.humidity ?? 50) >= 40 && (fixture.humidity ?? 50) <= 60,
        critical: false,
      },
    ],
    idempotencyKey: `phase7-${submissionSeq}`,
    seeded: fixture.seeded ?? false,
    isVoided: fixture.isVoided ?? false,
    voided: fixture.isVoided
      ? {
          byId: userIds.get('MAINTENANCE_MANAGER'),
          byName: 'Fixture Manager',
          at: at(fixture.serviceDate, 20),
          reason: 'wrong check',
        }
      : undefined,
    corrections: fixture.corrections ?? [],
    amendments: fixture.amendments ?? [],
  });
}

let faultSeq = 9000;
async function insertFault(options: {
  areaCode: string;
  createdAt: Date;
  requestStatus: string;
  closedAt?: Date;
  rejectedAt?: Date;
  createdInErrorAt?: Date;
  open?: boolean;
  seeded?: boolean;
  extraOccurrenceAt?: Date;
}) {
  faultSeq += 1;
  const area = await models.ChecklistArea.findOne({ code: options.areaCode }).lean();
  const req = await models.MaintenanceRequest.create({
    requestNumber: `REQ-P7-${faultSeq}`,
    requesterId: userIds.get('ENGINEER'),
    title: `Fixture fault ${faultSeq}`,
    description: 'Phase 7 fixture',
    category: 'Other',
    priority: 'HIGH',
    locationId: area.locationId,
    status: options.requestStatus,
    originType: 'CHECKLIST_FAULT',
  });
  // Pin request timestamps so the updatedAt fallback is deterministic.
  await models.MaintenanceRequest.collection.updateOne(
    { _id: req._id },
    {
      $set: {
        createdAt: options.createdAt,
        updatedAt: options.closedAt ?? options.rejectedAt ?? options.createdAt,
      },
    },
  );
  const reporter = await models.User.findById(userIds.get('ENGINEER')).lean();
  const fault = await models.FaultReport.create({
    number: `DCF-${faultSeq}`,
    source: 'CHECKLIST',
    areaCode: options.areaCode,
    subjectLabel: 'Fixture Device A',
    subjectLabelAr: 'جهاز الاختبار أ',
    maintenanceRequestId: req._id,
    openFaultKey: options.open ? `device:fixture-${faultSeq}` : undefined,
    reporter: {
      userId: reporter._id,
      name: reporter.name,
      nameAr: reporter.nameAr ?? reporter.name,
      role: 'ENGINEER',
    },
    faultType: 'SERVER',
    description: 'Phase 7 fixture fault',
    occurredAt: options.createdAt,
    impactDegree: 'HIGH',
    actionsTaken: [],
    impact: { affectedUsers: null, expectedDowntime: null, workImpact: null },
    occurrences: [
      {
        at: options.createdAt,
        note: 'creation finding',
        reportedBy: reporter._id,
        reportedByName: reporter.name,
      },
      ...(options.extraOccurrenceAt
        ? [
            {
              at: options.extraOccurrenceAt,
              note: 'repeat finding',
              reportedBy: reporter._id,
              reportedByName: reporter.name,
            },
          ]
        : []),
    ],
    escalations: [],
    createdInError: options.createdInErrorAt
      ? { at: options.createdInErrorAt }
      : undefined,
    seeded: options.seeded ?? false,
  });
  await models.FaultReport.collection.updateOne(
    { _id: fault._id },
    { $set: { createdAt: options.createdAt, updatedAt: options.createdAt } },
  );
  const logAction = options.closedAt
    ? 'REQUEST_CONFIRMED'
    : options.rejectedAt
      ? 'REQUEST_REJECTED'
      : null;
  const logAt = options.closedAt ?? options.rejectedAt;
  if (logAction && logAt) {
    const log = await models.ActivityLog.create({
      actorId: userIds.get('MAINTENANCE_MANAGER'),
      action: logAction,
      entityType: 'MaintenanceRequest',
      entityId: req._id,
      description: 'Phase 7 fixture closure',
    });
    await models.ActivityLog.collection.updateOne(
      { _id: log._id },
      { $set: { createdAt: logAt } },
      );
  }
  return fault;
}

let handoverSeq = 9000;
async function insertHandover(options: {
  areaCode: string;
  status: string;
  approvalAt?: Date;
  kpiPeriodStart: string;
  kpiPeriodEnd: string;
  uptime: number;
  seeded?: boolean;
}) {
  handoverSeq += 1;
  const area = await models.ChecklistArea.findOne({ code: options.areaCode }).lean();
  const creator = await models.User.findById(userIds.get('ENGINEER')).lean();
  return models.HandoverRecord.create({
    number: `HND-${handoverSeq}`,
    areaCode: options.areaCode,
    status: options.status,
    createdBy: creator._id,
    createdByName: creator.name,
    createdByNameAr: creator.nameAr ?? creator.name,
    createdByRole: 'ENGINEER',
    issueDate: options.kpiPeriodStart,
    issuingParty: 'Fixture',
    handoverDate: options.kpiPeriodStart,
    receivingDate: options.kpiPeriodEnd,
    department: 'Fixture',
    locationId: area.locationId,
    handingOver: { name: creator.name, nameAr: creator.nameAr, role: 'ENGINEER' },
    receiving: {
      name: 'Fixture Receiver',
      nameAr: 'المستلم',
      role: 'ENGINEER',
      acceptance: { mode: 'EXTERNAL_PAPER' },
    },
    recordType: 'Fixture',
    purpose: 'Phase 7 KPI fixture',
    areaState: 'OK',
    deviceConditions: [],
    maintenanceTasks: [],
    operationalChecks: [],
    kpis: [
      {
        kpiKey: 'uptimePercent',
        label: 'Uptime',
        labelAr: 'نسبة التشغيل',
        value: options.uptime,
        unit: '%',
        target: '>= 99.9%',
        targetAr: '≥ 99.9%',
        attained: options.uptime >= 99.9,
        selfReported: true,
      },
    ],
    kpiSourceNote: 'Fixture monitoring export',
    kpiPeriodStart: options.kpiPeriodStart,
    kpiPeriodEnd: options.kpiPeriodEnd,
    approval: options.approvalAt
      ? {
          approverId: userIds.get('MAINTENANCE_MANAGER'),
          approverName: 'Fixture Manager',
          approverNameAr: 'مدير الاختبار',
          approverRole: 'MAINTENANCE_MANAGER',
          at: options.approvalAt,
          decision: 'APPROVED',
        }
      : undefined,
    amendments: [],
    seeded: options.seeded ?? false,
  });
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-checklist-phase7');
  process.env.JWT_SECRET = 'phase7-test-secret-0123456789abcdef';
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.DEMO_MODE = 'true';
  process.env.GEMINI_API_KEY = '';
  process.env.GEMINI_MODEL = 'gemini-2.5-flash';
  process.env.CLOUDINARY_CLOUD_NAME = '';
  process.env.CLOUDINARY_API_KEY = '';
  process.env.CLOUDINARY_API_SECRET = '';

  await mongoose.connect(process.env.MONGODB_URI);
  const { seedDatabase } = await import('../../src/seed/seed');
  ({ app } = await import('../../src/app'));
  const { bootstrapChecklist } = await import('../../src/modules/checklist/bootstrap');
  const { User } = await import('../../src/modules/auth/user.model');
  const { ChecklistArea } = await import('../../src/modules/checklist/area.model');
  const { ChecklistDevice } = await import('../../src/modules/checklist/device.model');
  const { ChecklistSubmission } = await import(
    '../../src/modules/checklist/submission.model'
  );
  const { ChecklistExcusedSlot } = await import(
    '../../src/modules/checklist/excused-slot.model'
  );
  const { FaultReport } = await import('../../src/modules/checklist/fault.model');
  const { HandoverRecord } = await import('../../src/modules/checklist/handover.model');
  const { MaintenanceRequest } = await import(
    '../../src/modules/maintenance/requests/maintenanceRequest.model'
  );
  const { ActivityLog } = await import('../../src/shared/models/ActivityLog.model');
  models = {
    User,
    ChecklistArea,
    ChecklistDevice,
    ChecklistSubmission,
    ChecklistExcusedSlot,
    FaultReport,
    HandoverRecord,
    MaintenanceRequest,
    ActivityLog,
  };
  await seedDatabase({ silent: true });
  await bootstrapChecklist();
  // Module started long before the fixture week: every slot is expected.
  await ChecklistArea.updateMany(
    {},
    { $set: { moduleStartDate: addServiceDays(WEEK_START, -30) } },
  );

  for (const role of [
    'SUPER_ADMIN',
    'MAINTENANCE_MANAGER',
    'ENGINEER',
    'TECHNICIAN',
    'STUDENT_EMPLOYEE',
  ]) {
    tokens.set(role, await demoLogin(role));
    const user = (await User.findOne({ role }).lean())!;
    userIds.set(role, user._id.toString());
  }
  const engineer2 = await request(app)
    .post('/api/v1/users')
    .set('Authorization', bearer('SUPER_ADMIN'))
    .send({
      name: 'Phase Seven Engineer Two',
      nameAr: 'مهندس المرحلة السابعة الثاني',
      email: 'phase7.engineer2@mansnu.edu.eg',
      password: 'Phase7Pass123',
      role: 'ENGINEER',
    })
    .expect(201);
  userIds.set('ENGINEER2', engineer2.body.user.id);
  const login2 = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'phase7.engineer2@mansnu.edu.eg', password: 'Phase7Pass123' })
    .expect(200);
  tokens.set('ENGINEER2', login2.body.token);

  const deviceA = (await ChecklistDevice.findOne({ areaCode: 'DATA_CENTER' }).lean())!;
  const deviceAId = deviceA._id.toString();
  const manager = (await User.findById(userIds.get('MAINTENANCE_MANAGER')).lean())!;

  // --- Fixture week submissions (see header comment for the pattern) ---
  await insertSubmission({ serviceDate: day(0), areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'MORNING', performerKey: 'ENGINEER', deviceState: { deviceId: deviceAId, state: 'PARTIAL' }, temperature: 30, humidity: 50 });
  await insertSubmission({ serviceDate: day(0), areaCode: 'DATA_CENTER', templateCode: 'DC_MAINTENANCE', shift: 'MORNING', performerKey: 'ENGINEER', temperature: 22, humidity: 45 });
  await insertSubmission({ serviceDate: day(0), areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'MORNING', performerKey: 'ENGINEER2', temperature: 21, humidity: 48 });
  await insertSubmission({ serviceDate: day(0), areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'EVENING', performerKey: 'ENGINEER2', deviceState: { deviceId: deviceAId, state: 'PARTIAL' }, temperature: 26 });
  await insertSubmission({ serviceDate: day(0), areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'EVENING', performerKey: 'ENGINEER', isVoided: true });

  await insertSubmission({ serviceDate: day(1), areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'MORNING', performerKey: 'ENGINEER', deviceState: { deviceId: deviceAId, state: 'DOWN' }, temperature: 25 });
  await ChecklistExcusedSlot.create({
    areaCode: 'DATA_CENTER',
    templateCode: 'DC_MAINTENANCE',
    serviceDate: day(1),
    shift: 'MORNING',
    reason: 'No engineer on duty',
    excusedBy: manager._id,
    excusedByName: manager.name,
    excusedByRole: 'MAINTENANCE_MANAGER',
    excusedAt: at(day(1), 10),
    seeded: false,
  });
  await insertSubmission({ serviceDate: day(1), areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'MORNING', performerKey: 'ENGINEER', temperature: 20 });
  await insertSubmission({ serviceDate: day(1), areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'EVENING', performerKey: 'MAINTENANCE_MANAGER', performerRole: 'MAINTENANCE_MANAGER', emergency: true, temperature: 24 });
  await insertSubmission({ serviceDate: day(1), areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'EVENING', performerKey: 'ENGINEER2', late: true, temperature: 23 });

  await insertSubmission({ serviceDate: day(2), areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'MORNING', performerKey: 'ENGINEER', seeded: true, temperature: 20 });
  await insertSubmission({ serviceDate: day(2), areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'MORNING', performerKey: 'ENGINEER2', temperature: 22 });

  const correctionAt = at(day(3), 12);
  await insertSubmission({
    serviceDate: day(3),
    areaCode: 'DATA_CENTER',
    templateCode: 'DC_RECEIVING',
    shift: 'MORNING',
    performerKey: 'ENGINEER2',
    deviceState: { deviceId: deviceAId, state: 'DOWN' },
    temperature: 35,
    corrections: [
      {
        correctionId: new mongoose.Types.ObjectId(),
        fieldPath: `item:device:${deviceAId}.state`,
        originalValue: 'DOWN',
        correctedValue: 'OK',
        approvedBy: manager._id,
        at: correctionAt,
      },
      {
        correctionId: new mongoose.Types.ObjectId(),
        fieldPath: `item:device:${deviceAId}.critical`,
        originalValue: true,
        correctedValue: false,
        approvedBy: manager._id,
        at: correctionAt,
      },
      {
        correctionId: new mongoose.Types.ObjectId(),
        fieldPath: 'reading:roomTemperature.value',
        originalValue: 35,
        correctedValue: 24,
        approvedBy: manager._id,
        at: correctionAt,
      },
      {
        correctionId: new mongoose.Types.ObjectId(),
        fieldPath: 'reading:roomTemperature.critical',
        originalValue: true,
        correctedValue: false,
        approvedBy: manager._id,
        at: correctionAt,
      },
    ],
    amendments: [
      {
        authorId: manager._id,
        authorName: manager.name,
        authorNameAr: manager.nameAr,
        authorRole: 'MAINTENANCE_MANAGER',
        at: correctionAt,
        text: 'Daily annotation fixture',
        reportAnnotation: { text: 'Daily annotation fixture', appliesTo: 'DAILY', periodKey: day(3) },
      },
      {
        authorId: manager._id,
        authorName: manager.name,
        authorNameAr: manager.nameAr,
        authorRole: 'MAINTENANCE_MANAGER',
        at: correctionAt,
        text: 'Weekly annotation fixture',
        reportAnnotation: { text: 'Weekly annotation fixture', appliesTo: 'WEEKLY', periodKey: WEEK_START },
      },
    ],
  });

  await insertSubmission({ serviceDate: day(6), areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'EVENING', performerKey: 'ENGINEER2', temperature: 22 });

  // --- Faults: closure definitions (FR-066) ---
  await insertFault({ areaCode: 'DATA_CENTER', createdAt: at(day(0), 10), requestStatus: 'CLOSED', closedAt: at(day(2), 10) });
  await insertFault({ areaCode: 'CCTV_ROOM', createdAt: at(addServiceDays(WEEK_START, -2), 10), requestStatus: 'CLOSED', closedAt: at(day(1), 10) });
  await insertFault({ areaCode: 'DATA_CENTER', createdAt: at(day(1), 9), requestStatus: 'REJECTED', rejectedAt: at(day(2), 9) });
  await insertFault({ areaCode: 'CCTV_ROOM', createdAt: at(day(1), 11), requestStatus: 'CLOSED', createdInErrorAt: at(day(1), 15) });
  await insertFault({ areaCode: 'DATA_CENTER', createdAt: at(day(3), 10), requestStatus: 'IN_PROGRESS', open: true, extraOccurrenceAt: at(day(4), 10) });
  await insertFault({ areaCode: 'DATA_CENTER', createdAt: at(day(1), 12), requestStatus: 'SUBMITTED', open: true, seeded: true });

  // --- Handovers: KPI latest approved per area ---
  await insertHandover({ areaCode: 'DATA_CENTER', status: 'APPROVED', approvalAt: at(day(0), 12), kpiPeriodStart: WEEK_START, kpiPeriodEnd: day(6), uptime: 99.0 });
  await insertHandover({ areaCode: 'DATA_CENTER', status: 'APPROVED', approvalAt: at(day(3), 12), kpiPeriodStart: WEEK_START, kpiPeriodEnd: day(6), uptime: 99.95 });
  await insertHandover({ areaCode: 'DATA_CENTER', status: 'PENDING_APPROVAL', kpiPeriodStart: WEEK_START, kpiPeriodEnd: day(6), uptime: 100 });
  await insertHandover({ areaCode: 'CCTV_ROOM', status: 'APPROVED', approvalAt: at(day(1), 12), kpiPeriodStart: addServiceDays(WEEK_START, -14), kpiPeriodEnd: addServiceDays(WEEK_START, -8), uptime: 99.99 });
  await insertHandover({ areaCode: 'CCTV_ROOM', status: 'APPROVED', approvalAt: at(day(2), 12), kpiPeriodStart: WEEK_START, kpiPeriodEnd: day(6), uptime: 99.99, seeded: true });
}, 240_000);

afterAll(async () => {
  await mongoose.disconnect();
  await replSet.stop();
});

function daily(key: string, query: string) {
  return request(app)
    .get(`/api/v1/checklist/reports/daily${query}`)
    .set('Authorization', bearer(key));
}

function weekly(key: string, query = `?weekStart=${WEEK_START}`) {
  return request(app)
    .get(`/api/v1/checklist/reports/weekly${query}`)
    .set('Authorization', bearer(key));
}

describe('003 phase 7 reports', () => {
  it('weekly figures equal independent recomputation from stored records (SC-005)', async () => {
    const response = await weekly('MAINTENANCE_MANAGER').expect(200);
    const report = response.body;
    expect(report.weekStart).toBe(WEEK_START);
    expect(report.weekEnd).toBe(day(6));
    expect(report.generatedAt).toBeTruthy();
    expect(report.asOf).toBeTruthy();

    // Independent recomputation straight from the collections.
    const submissions = await models.ChecklistSubmission.find({
      serviceDate: { $gte: WEEK_START, $lte: day(6) },
      isVoided: false,
    }).lean();
    const excused = await models.ChecklistExcusedSlot.find({
      serviceDate: { $gte: WEEK_START, $lte: day(6) },
      unexcused: { $exists: false },
    }).lean();
    const expected = 35;
    const done = submissions.length;
    const seededDone = submissions.filter((s: any) => s.seeded).length;
    const denominator = expected - excused.length - seededDone;
    const doneInDenominator = done - seededDone;
    expect(report.summary).toMatchObject({
      expected,
      done,
      excused: excused.length,
      missed: expected - done - excused.length,
      pending: 0,
      denominator,
      doneInDenominator,
      compliancePercent:
        Math.round((doneInDenominator / denominator) * 1000) / 10,
    });
    // Pinned fixture numbers.
    expect(report.summary).toMatchObject({
      expected: 35,
      done: 12,
      missed: 22,
      excused: 1,
      emergency: 1,
      seededDone: 1,
      denominator: 33,
      doneInDenominator: 11,
      compliancePercent: 33.3,
      complianceLabel: '33.3%',
    });
    expect(report.byDay).toHaveLength(7);
    expect(report.byDay[0].summary).toMatchObject({ done: 4, missed: 1, compliancePercent: 80 });
    expect(report.areas).toHaveLength(2);
  });

  it('per-engineer counts exclude emergency and seeded; correction overlay removes criticality', async () => {
    const report = (await weekly('SUPER_ADMIN').expect(200)).body;
    const byId = new Map(report.perEngineer.map((row: any) => [row.engineerId, row]));
    expect(byId.get(userIds.get('ENGINEER'))).toMatchObject({
      performed: 4,
      late: 0,
      criticalFindings: 3,
    });
    expect(byId.get(userIds.get('ENGINEER2'))).toMatchObject({
      performed: 6,
      late: 1,
      // Day-0 evening PARTIAL only; day-3 criticality was corrected away.
      criticalFindings: 1,
    });
    // Recurring dedupe: device A PARTIAL twice on day 0 + DOWN day 1,
    // corrected-away DOWN on day 3 does not recur.
    expect(report.recurring).toHaveLength(1);
    expect(report.recurring[0]).toMatchObject({
      days: 2,
      occurrences: 3,
      worstState: 'DOWN',
      lastSeenDate: day(1),
    });
    expect(report.correctionsApplied).toBe(4);
    expect(report.corrections).toHaveLength(4);
    expect(report.annotations).toHaveLength(1);
    expect(report.annotations[0].text).toBe('Weekly annotation fixture');
  });

  it('temperature/humidity trends use receiving readings only, maintenance separate', async () => {
    const report = (await weekly('MAINTENANCE_MANAGER').expect(200)).body;
    const dcTemp = report.trends.find(
      (trend: any) => trend.areaCode === 'DATA_CENTER' && trend.readingKey === 'roomTemperature',
    );
    // Receiving DC values 30, 26, 25, 24 (emergency), 24 (corrected);
    // seeded 20 and maintenance 22 are not in this bucket.
    expect(dcTemp).toMatchObject({ count: 5, min: 24, max: 30, average: 25.8, outOfRange: 1 });
    const maintenanceTemp = report.maintenanceTrends.find(
      (trend: any) => trend.readingKey === 'roomTemperature',
    );
    expect(maintenanceTemp).toMatchObject({ count: 1, average: 22 });
  });

  it('closure definitions: true closures only, rejections and created-in-error separate (FR-066)', async () => {
    const report = (await weekly('MAINTENANCE_MANAGER').expect(200)).body;
    expect(report.faults).toMatchObject({
      raised: 4,
      closed: 2,
      rejected: 1,
      createdInError: 1,
      stillOpen: 1,
      occurrencesAppended: 1,
      averageClosureHours: 60,
      seededExcluded: 1,
    });
  });

  it('KPI attainment is latest approved per area, self-reported, seeded/pending excluded', async () => {
    const report = (await weekly('MAINTENANCE_MANAGER').expect(200)).body;
    const dc = report.kpis.find((row: any) => row.areaCode === 'DATA_CENTER');
    const cctv = report.kpis.find((row: any) => row.areaCode === 'CCTV_ROOM');
    expect(dc.handover.selfReported).toBe(true);
    expect(dc.values[0]).toMatchObject({ value: 99.95, attained: true, selfReported: true });
    expect(cctv.handover).toBeNull();
    expect(report.seededExcluded.approvedHandovers).toBe(1);
  });

  it('regeneration after the late cutoff yields identical figures (FR-044)', async () => {
    const first = (await weekly('MAINTENANCE_MANAGER').expect(200)).body;
    const second = (await weekly('MAINTENANCE_MANAGER').expect(200)).body;
    const strip = (report: any) => {
      const { generatedAt, generatedBy, asOf, ...rest } = report;
      return rest;
    };
    expect(strip(second)).toEqual(strip(first));
  });

  it('daily report: both areas by default, per-area filter, slots and faults', async () => {
    const report = (await daily('MAINTENANCE_MANAGER', `?date=${day(0)}`).expect(200)).body;
    expect(report.areas).toHaveLength(2);
    expect(report.summary).toMatchObject({
      expected: 5,
      done: 4,
      missed: 1,
      denominator: 5,
      compliancePercent: 80,
    });
    expect(report.faults).toMatchObject({ raised: 1, closed: 0, stillOpen: 1 });
    const dc = report.areas.find((area: any) => area.areaCode === 'DATA_CENTER');
    expect(dc.summary).toMatchObject({ expected: 3, done: 3, compliancePercent: 100 });
    expect(dc.byShift.MORNING.done).toBe(2);
    expect(dc.criticalFindings.length).toBeGreaterThanOrEqual(2);
    expect(dc.readingsOutOfRange).toBe(1);

    const filtered = (
      await daily('MAINTENANCE_MANAGER', `?date=${day(0)}&areaCode=CCTV_ROOM`).expect(200)
    ).body;
    expect(filtered.areas).toHaveLength(1);
    expect(filtered.summary).toMatchObject({ expected: 2, done: 1, compliancePercent: 50 });
  });

  it('daily annotations/corrections are manager/admin only; engineer gets neither (FR-048)', async () => {
    const managerReport = (
      await daily('MAINTENANCE_MANAGER', `?date=${day(3)}`).expect(200)
    ).body;
    expect(managerReport.annotations).toHaveLength(1);
    expect(managerReport.corrections).toHaveLength(4);
    expect(managerReport.corrections[0].originalValue).toBeDefined();
    expect(managerReport.perEngineer).toBeUndefined();

    const engineerReport = (await daily('ENGINEER', `?date=${day(3)}`).expect(200)).body;
    expect(engineerReport.annotations).toBeUndefined();
    expect(engineerReport.corrections).toBeUndefined();
    expect(engineerReport.perEngineer).toBeUndefined();
    expect(engineerReport.correctionsApplied).toBe(4);
    const dc = engineerReport.areas.find((area: any) => area.areaCode === 'DATA_CENTER');
    expect(dc.criticalFindings).toHaveLength(0);
    expect(JSON.stringify(engineerReport)).not.toContain('annotation fixture');
  });

  it('denominator zero renders «—», future and non-Saturday periods are 400', async () => {
    const beforeModule = addServiceDays(WEEK_START, -40);
    const report = (await daily('MAINTENANCE_MANAGER', `?date=${beforeModule}`).expect(200)).body;
    expect(report.summary.denominator).toBe(0);
    expect(report.summary.compliancePercent).toBeNull();
    expect(report.summary.complianceLabel).toBe('—');
    expect(report.summary.notExpected).toBe(5);

    const future = addServiceDays(TODAY, 1);
    const futureDaily = await daily('MAINTENANCE_MANAGER', `?date=${future}`).expect(400);
    expect(futureDaily.body.error?.code ?? futureDaily.body.code).toBeTruthy();

    const notSaturday = addServiceDays(WEEK_START, 1);
    const badWeek = await weekly('MAINTENANCE_MANAGER', `?weekStart=${notSaturday}`).expect(400);
    expect(JSON.stringify(badWeek.body)).toContain('WEEK_START_NOT_SATURDAY');

    const futureWeek = addServiceDays(weekStartSaturday(TODAY), 7);
    await weekly('MAINTENANCE_MANAGER', `?weekStart=${futureWeek}`).expect(400);
    await daily('MAINTENANCE_MANAGER', '?date=not-a-date').expect(400);
    await daily('MAINTENANCE_MANAGER', '?areaCode=NOPE').expect(400);
  });

  it('permission gates: weekly manager/admin only, technician/student none (SC-006)', async () => {
    await weekly('ENGINEER').expect(403);
    await weekly('TECHNICIAN').expect(403);
    await weekly('STUDENT_EMPLOYEE').expect(403);
    await daily('TECHNICIAN', `?date=${day(0)}`).expect(403);
    await daily('STUDENT_EMPLOYEE', `?date=${day(0)}`).expect(403);
    await daily('ENGINEER', `?date=${day(0)}`).expect(200);
    await weekly('SUPER_ADMIN').expect(200);
  });

  it('manager dashboard checklist summary equals the daily report for today (T056)', async () => {
    await insertSubmission({
      serviceDate: TODAY,
      areaCode: 'DATA_CENTER',
      templateCode: 'DC_RECEIVING',
      shift: 'MORNING',
      performerKey: 'ENGINEER',
      temperature: 22,
    });
    const dashboard = await request(app)
      .get('/api/v1/dashboard?period=7d')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    const report = (await daily('MAINTENANCE_MANAGER', `?date=${TODAY}`).expect(200)).body;
    const checklist = dashboard.body.checklist;
    expect(checklist).toBeTruthy();
    expect(checklist.expectedToday).toBe(report.summary.expected);
    expect(checklist.doneToday).toBe(report.summary.done);
    expect(checklist.missedToday).toBe(report.summary.missed);
    expect(checklist.excusedToday).toBe(report.summary.excused);
    expect(checklist.pendingToday).toBe(report.summary.pending);
    expect(checklist.complianceLabel).toBe(report.summary.complianceLabel);
    expect(checklist.slots).toHaveLength(5);
    expect(typeof checklist.overduePreviousDays).toBe('number');
    expect(checklist.openFaults).toBe(1);

    const adminDashboard = await request(app)
      .get('/api/v1/dashboard?period=7d')
      .set('Authorization', bearer('SUPER_ADMIN'))
      .expect(200);
    expect(adminDashboard.body.checklist.doneToday).toBe(checklist.doneToday);

    const studentDashboard = await request(app)
      .get('/api/v1/dashboard?period=7d')
      .set('Authorization', bearer('STUDENT_EMPLOYEE'))
      .expect(200);
    expect(studentDashboard.body.checklist).toBeUndefined();
  });
});
