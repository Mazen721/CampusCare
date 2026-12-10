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
import { EXPECTED_DAILY_SLOTS, isExpectedSlot } from '../../src/modules/checklist/slots';
import {
  CHECKLIST_TEMPLATES,
  HANDOVER_KPI_DEFINITIONS,
  HANDOVER_MAINTENANCE_TASKS,
  HANDOVER_OPERATIONAL_CHECKS,
} from '../../src/modules/checklist/templates';
import { CHECKLIST_ACTION_KINDS } from '../../src/config/constants';

// Spec 003 Phase 8 (T060–T063): demo seed (rotation, seeded marking,
// age caps, module-start reconciliation), audit completeness + scoped
// read (FR-048/FR-056), the full permission-matrix sweep (SC-006), and
// paper-form section coverage assertions (SC-007). The seed under test is
// the real full demo seed (fullDemoData), relative to the Cairo date the
// suite runs on, exactly like a showcase reseed.

let replSet: MongoMemoryReplSet;
let app: Express;
const tokens = new Map<string, string>();
const userIds = new Map<string, string>();
/* eslint-disable @typescript-eslint/no-explicit-any */
let models: Record<string, any>;
let seedReport: any;
/* eslint-enable @typescript-eslint/no-explicit-any */

const TODAY = cairoDateString();
const YESTERDAY = addServiceDays(TODAY, -1);
const MODULE_START = addServiceDays(TODAY, -13);
const FAKE_ID = '64b64c2f4f1a2b3c4d5e6f70';
const ROLES = [
  'ENGINEER',
  'MAINTENANCE_MANAGER',
  'SUPER_ADMIN',
  'TECHNICIAN',
  'STUDENT_EMPLOYEE',
] as const;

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

interface TemplatePayload {
  code: string;
  areaCode: string;
  templateVersion: number;
  registryFingerprint: string;
  deviceItems: Array<{ itemKey: string; granularity: string; quantity: number }>;
  facilityItems: Array<{ itemKey: string }>;
  readings: Array<{
    readingKey: string;
    bandMin: number;
    bandMax: number;
    allowedMin?: number;
    allowedMax?: number;
  }>;
}

async function fetchTemplate(code: string): Promise<TemplatePayload> {
  const response = await request(app)
    .get(`/api/v1/checklist/templates/${code}`)
    .set('Authorization', bearer('ENGINEER'))
    .expect(200);
  return response.body.template as TemplatePayload;
}

function allOkBody(
  template: TemplatePayload,
  overrides: Record<string, unknown> = {},
) {
  return {
    areaCode: template.areaCode,
    templateCode: template.code,
    serviceDate: YESTERDAY,
    shift: 'MORNING',
    inspectedAt: cairoWallTimeToUtc(YESTERDAY, 9).toISOString(),
    templateVersion: template.templateVersion,
    registryFingerprint: template.registryFingerprint,
    idempotencyKey: `phase8-${Math.random().toString(36).slice(2)}-${Date.now()}`,
    itemResults: [
      ...template.deviceItems.map((item) => ({
        itemKey: item.itemKey,
        state: 'OK',
        ...(item.granularity === 'ROLLUP' ? { downCount: 0 } : {}),
      })),
      ...template.facilityItems.map((item) => ({ itemKey: item.itemKey, state: 'OK' })),
    ],
    readings: template.readings.map((reading) => ({
      readingKey: reading.readingKey,
      value:
        reading.allowedMin !== undefined && reading.allowedMax !== undefined
          ? (reading.allowedMin + reading.allowedMax) / 2
          : Math.min(reading.bandMax, Math.max(reading.bandMin, 50)),
    })),
    ...overrides,
  };
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-checklist-phase8');
  process.env.JWT_SECRET = 'phase8-test-secret-0123456789abcdef';
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.DEMO_MODE = 'true';
  process.env.GEMINI_API_KEY = 'phase8-test-key';
  process.env.GEMINI_MODEL = 'gemini-2.5-flash';
  process.env.CLOUDINARY_CLOUD_NAME = '';
  process.env.CLOUDINARY_API_KEY = 'phase8-test-key';
  process.env.CLOUDINARY_API_SECRET = 'phase8-test-secret-0123456789abcdef';

  await mongoose.connect(process.env.MONGODB_URI);
  const { seedDatabase, SEED_PASSWORD } = await import('../../src/seed/seed');
  ({ app } = await import('../../src/app'));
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
  const { Notification } = await import('../../src/shared/models/Notification.model');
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
    Notification,
  };

  seedReport = await seedDatabase({ silent: true, fullDemoData: true });

  for (const role of ROLES) {
    tokens.set(role, await demoLogin(role));
    const user = (await User.findOne({ role }).sort({ createdAt: 1 }).lean())!;
    userIds.set(role, user._id.toString());
  }
  const engineer2 = (await User.findOne({
    email: 'demo.engineer2@mansnu.edu.eg',
  }).lean())!;
  userIds.set('ENGINEER2', engineer2._id.toString());
  const login2 = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'demo.engineer2@mansnu.edu.eg', password: SEED_PASSWORD })
    .expect(200);
  tokens.set('ENGINEER2', login2.body.token);
});

afterAll(async () => {
  await mongoose.disconnect();
  await replSet.stop();
});

// ---------------------------------------------------------------------------
// T060 — demo seed
// ---------------------------------------------------------------------------

describe('T060 demo seed (FR-003/FR-006/FR-041/FR-057/FR-060)', () => {
  it('reports the seeded checklist dataset', () => {
    expect(seedReport.checklist).toMatchObject({
      engineers: 2,
      areas: 2,
      devices: 15,
      excusedSlots: 1,
      missedSlots: 1,
      emergencyChecks: 1,
      faults: 3,
      openFaults: 1,
      handovers: 2,
      pendingHandovers: 1,
      moduleStartDate: MODULE_START,
    });
    // 13 full past days x 5 slots, minus the missed and excused slots,
    // plus whatever of today had already been inspected at seed time.
    expect(seedReport.checklist.submissions).toBe(
      63 + seedReport.checklist.todaySubmissions,
    );
    expect(seedReport.checklist.todaySubmissions).toBeLessThan(5);
  });

  it('seeds exactly two clearly-marked demo engineers, never real names', async () => {
    const engineers = await models.User.find({ role: 'ENGINEER' }).lean();
    expect(engineers).toHaveLength(2);
    for (const engineer of engineers) {
      expect(engineer.name).toMatch(/demo/i);
      expect(engineer.nameAr).toContain('تجريبي');
      expect(engineer.email).toMatch(/^demo\.engineer2?@/);
    }
  });

  it('splits the 5 daily checks across both engineers in rotation', async () => {
    const submissions = await models.ChecklistSubmission.find({
      seeded: true,
      serviceDate: { $lt: TODAY },
    }).lean();
    const byDay = new Map<string, typeof submissions>();
    for (const submission of submissions) {
      const rows = byDay.get(submission.serviceDate) ?? [];
      rows.push(submission);
      byDay.set(submission.serviceDate, rows);
    }
    expect(byDay.size).toBe(13);
    const totals = new Map<string, number>();
    for (const rows of byDay.values()) {
      const perPerformer = new Map<string, number>();
      for (const row of rows) {
        const key = row.performerId.toString();
        perPerformer.set(key, (perPerformer.get(key) ?? 0) + 1);
        if (row.performerRole === 'ENGINEER') {
          totals.set(key, (totals.get(key) ?? 0) + 1);
        }
      }
      // Never one person doing all five; engineers carry the day 3/2
      // (the emergency day hands one slot to the manager instead).
      expect(Math.max(...perPerformer.values())).toBeLessThanOrEqual(3);
      const engineerPerformers = rows.filter(
        (row: { performerRole: string }) => row.performerRole === 'ENGINEER',
      );
      expect(
        new Set(engineerPerformers.map((row: any) => row.performerId.toString()))
          .size,
      ).toBe(2);
    }
    expect(totals.size).toBe(2);
    for (const total of totals.values()) expect(total).toBeGreaterThan(20);
  });

  it('marks every sample seeded, in expected slots only, exact-set answers', async () => {
    const [submissions, faults, handovers, excused, areas, devices] =
      await Promise.all([
        models.ChecklistSubmission.find({}).lean(),
        models.FaultReport.find({}).lean(),
        models.HandoverRecord.find({}).lean(),
        models.ChecklistExcusedSlot.find({}).lean(),
        models.ChecklistArea.find({}).lean(),
        models.ChecklistDevice.find({ isActive: true }).lean(),
      ]);
    expect(submissions.every((row: any) => row.seeded)).toBe(true);
    expect(faults.every((row: any) => row.seeded)).toBe(true);
    expect(handovers.every((row: any) => row.seeded)).toBe(true);
    expect(excused.every((row: any) => row.seeded)).toBe(true);
    // Module-start reconciliation: no seeded check in a not-expected slot.
    for (const area of areas) expect(area.moduleStartDate).toBe(MODULE_START);

    const slotKeys = new Set<string>();
    for (const submission of submissions) {
      expect(isExpectedSlot(submission)).toBe(true);
      expect(submission.serviceDate >= MODULE_START).toBe(true);
      expect(submission.serviceDate <= TODAY).toBe(true);
      const key = `${submission.serviceDate}|${submission.areaCode}|${submission.templateCode}|${submission.shift}`;
      expect(slotKeys.has(key)).toBe(false);
      slotKeys.add(key);

      const template = CHECKLIST_TEMPLATES[submission.templateCode as never] as any;
      const expectedItems = new Set([
        ...devices
          .filter((device: any) => device.areaCode === submission.areaCode)
          .map((device: any) => `device:${device._id.toString()}`),
        ...template.facilityItems.map((item: any) => item.itemKey),
      ]);
      expect(new Set(submission.itemResults.map((item: any) => item.itemKey))).toEqual(
        expectedItems,
      );
      expect(new Set(submission.readings.map((reading: any) => reading.readingKey))).toEqual(
        new Set(template.readings.map((reading: any) => reading.readingKey)),
      );
      // Every critical finding links its fault; nothing critical is dropped.
      for (const entry of [...submission.itemResults, ...submission.readings]) {
        const critical =
          entry.critical ||
          entry.state === 'DOWN' ||
          entry.inRange === false;
        if (critical) expect(entry.faultReportId).toBeTruthy();
      }
    }
  });

  it('age-caps the open fault and the pending handover', async () => {
    const openFault = await models.FaultReport.findOne({
      openFaultKey: { $exists: true },
    }).lean();
    expect(openFault).toBeTruthy();
    expect(Date.now() - new Date(openFault.createdAt).getTime()).toBeLessThan(
      3 * 24 * 3600 * 1000,
    );
    expect(openFault.occurrences.length).toBeGreaterThanOrEqual(3);
    // Not assessed yet: nulls, never fabricated (FR-063).
    expect(openFault.impact.affectedUsers).toBeNull();
    expect(openFault.impact.expectedDowntime).toBeNull();
    expect(openFault.impact.workImpact).toBeNull();
    const requestRow = await models.MaintenanceRequest.findById(
      openFault.maintenanceRequestId,
    ).lean();
    expect(requestRow.status).toBe('SUBMITTED');
    expect(requestRow.originType).toBe('CHECKLIST_FAULT');

    const pending = await models.HandoverRecord.findOne({
      status: 'PENDING_APPROVAL',
    }).lean();
    expect(Date.now() - new Date(pending.createdAt).getTime()).toBeLessThan(
      2 * 24 * 3600 * 1000,
    );
    expect(pending.receiving.acceptance.mode).toBe('ACCOUNT');
    expect(pending.receiving.acceptance.acceptedAt).toBeTruthy();

    const approved = await models.HandoverRecord.findOne({
      status: 'APPROVED',
    }).lean();
    expect(approved.deviceConditions).toHaveLength(7);
    expect(approved.approval.approverId.toString()).not.toBe(
      approved.createdBy.toString(),
    );
    expect(approved.approval.approverId.toString()).not.toBe(
      approved.handingOver.userId.toString(),
    );
    expect(approved.approval.approverId.toString()).not.toBe(
      approved.receiving.userId.toString(),
    );
  });

  it('today board and reports look alive on the seed date', async () => {
    const board = await request(app)
      .get('/api/v1/checklist/today')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(board.body.slots).toHaveLength(5);
    expect(board.body.summary.missed).toBe(0);
    expect(board.body.summary.done).toBe(seedReport.checklist.todaySubmissions);
    // One current-shift slot stays open for the live demo submission.
    expect(board.body.summary.pending).toBeGreaterThanOrEqual(1);
    // The single seeded missed slot drives the overdue strip.
    expect(board.body.overdue.count).toBe(1);
    expect(board.body.overdue.slots[0].serviceDate).toBe(MODULE_START);

    const daily = await request(app)
      .get(`/api/v1/checklist/reports/daily?date=${YESTERDAY}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(daily.body.summary.seededDone).toBe(5);
    // Seeded slots never fabricate compliance (FR-045/FR-057).
    expect(daily.body.summary.denominator).toBe(0);
    expect(daily.body.summary.complianceLabel).toBe('—');

    const weekly = await request(app)
      .get(
        `/api/v1/checklist/reports/weekly?weekStart=${weekStartSaturday(TODAY)}`,
      )
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(weekly.body.seededExcluded.submissions).toBeGreaterThan(0);
  });

  it('seed refuses production (FR-057)', async () => {
    const { seedDatabase } = await import('../../src/seed/seed');
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await expect(seedDatabase({ silent: true })).rejects.toThrow(/production/i);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});

// ---------------------------------------------------------------------------
// T061 — audit completeness + scoped read (FR-020/FR-048/FR-056)
// ---------------------------------------------------------------------------

describe('T061 audit completeness (FR-056)', () => {
  it('every enumerated action is logged with actor name/role snapshot', async () => {
    const manager = bearer('MAINTENANCE_MANAGER');
    const engineer = bearer('ENGINEER');

    // Registry writes + area relink.
    const createdDevice = await request(app)
      .post('/api/v1/checklist/devices')
      .set('Authorization', manager)
      .send({
        areaCode: 'DATA_CENTER',
        name: 'Phase Eight Probe',
        nameAr: 'جهاز اختبار المرحلة الثامنة',
        category: 'Monitoring',
        categoryAr: 'المراقبة',
        granularity: 'UNIT',
        quantity: 1,
      })
      .expect(201);
    const probeDeviceId = createdDevice.body.device.id;
    await request(app)
      .patch(`/api/v1/checklist/devices/${probeDeviceId}`)
      .set('Authorization', manager)
      .send({ notes: 'probe note' })
      .expect(200);
    await request(app)
      .patch(`/api/v1/checklist/devices/${probeDeviceId}`)
      .set('Authorization', manager)
      .send({ isActive: false })
      .expect(200);
    const areas = await request(app)
      .get('/api/v1/checklist/areas')
      .set('Authorization', manager)
      .expect(200);
    const dcArea = areas.body.areas.find((area: any) => area.code === 'DATA_CENTER');
    await request(app)
      .patch('/api/v1/checklist/areas/DATA_CENTER')
      .set('Authorization', manager)
      .send({ locationId: dcArea.location.id })
      .expect(200);

    // Excuse / un-excuse on a future slot; acknowledge the seeded overdue.
    const tomorrow = addServiceDays(TODAY, 1);
    const excuseBody = {
      areaCode: 'CCTV_ROOM',
      templateCode: 'CCTV_RECEIVING',
      serviceDate: tomorrow,
      shift: 'EVENING',
      reason: 'لا يوجد مهندس مناوب',
    };
    await request(app)
      .post('/api/v1/checklist/slots/excuse')
      .set('Authorization', manager)
      .send(excuseBody)
      .expect(201);
    await request(app)
      .post('/api/v1/checklist/slots/unexcuse')
      .set('Authorization', manager)
      .send({ ...excuseBody, reason: 'تم تأكيد المناوبة' })
      .expect(200);
    await request(app)
      .post('/api/v1/checklist/overdue/acknowledge')
      .set('Authorization', manager)
      .send({
        areaCode: 'CCTV_ROOM',
        templateCode: 'CCTV_RECEIVING',
        serviceDate: MODULE_START,
        shift: 'EVENING',
      })
      .expect(200);

    // Manual fault lifecycle: create, assess, escalate, clear, occurrence.
    const firewall = await models.ChecklistDevice.findOne({ name: 'Firewall' }).lean();
    const manualBody = {
      areaCode: 'DATA_CENTER',
      deviceId: firewall._id.toString(),
      faultType: 'FIREWALL',
      description: 'تنبيهات متكررة من الجدار الناري',
      occurredAt: new Date(Date.now() - 3600_000).toISOString(),
      impactDegree: 'LOW',
    };
    const manualFault = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', engineer)
      .send(manualBody)
      .expect(201);
    const manualFaultId = manualFault.body.fault.id;
    await request(app)
      .patch(`/api/v1/checklist/faults/${manualFaultId}/assess`)
      .set('Authorization', manager)
      .send({ expectedDowntime: 'LT_1H', workImpact: 'MINOR', affectedUsers: 3 })
      .expect(200);
    await request(app)
      .patch(`/api/v1/checklist/faults/${manualFaultId}/escalate`)
      .set('Authorization', manager)
      .send({ note: 'تصعيد للمتابعة' })
      .expect(200);
    await request(app)
      .patch(`/api/v1/checklist/faults/${manualFaultId}/clear-escalation`)
      .set('Authorization', manager)
      .send({ note: 'استقر الوضع' })
      .expect(200);
    await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', engineer)
      .send({ ...manualBody, confirmOccurrenceAppend: true })
      .expect(200);

    // Amendment that raises a linked fault (source AMENDMENT).
    const seededMorning = await models.ChecklistSubmission.findOne({
      serviceDate: YESTERDAY,
      templateCode: 'DC_RECEIVING',
      shift: 'MORNING',
    }).lean();
    const routers = await models.ChecklistDevice.findOne({ name: 'Routers' }).lean();
    const amendment = await request(app)
      .post(`/api/v1/checklist/submissions/${seededMorning._id.toString()}/amendments`)
      .set('Authorization', manager)
      .send({
        text: 'لوحظ صوت غير طبيعي أثناء المراجعة',
        raiseFault: {
          description: 'صوت غير طبيعي من أجهزة التوجيه',
          impactDegree: 'LOW',
          deviceId: routers._id.toString(),
        },
      })
      .expect(201);
    expect(
      amendment.body.submission.amendments.at(-1).raisedFaultReportId,
    ).toBeTruthy();

    // Critical submission → correction removing criticality → auto-close.
    await models.ChecklistSubmission.deleteOne({
      serviceDate: YESTERDAY,
      templateCode: 'DC_MAINTENANCE',
      shift: 'MORNING',
    });
    const dcMaintenance = await fetchTemplate('DC_MAINTENANCE');
    const monitoringDevice = await models.ChecklistDevice.findOne({
      name: 'Monitoring/BMS',
    }).lean();
    const monitoring = dcMaintenance.deviceItems.find((item: any) =>
      item.itemKey.includes(monitoringDevice._id.toString()),
    )!;
    const criticalBody = allOkBody(dcMaintenance);
    criticalBody.itemResults = criticalBody.itemResults.map((item: any) =>
      item.itemKey === monitoring.itemKey
        ? {
            ...item,
            state: 'DOWN',
            note: 'نظام المراقبة متوقف',
            critical: true,
            impactDegree: 'HIGH',
          }
        : item,
    );
    const criticalSubmission = await request(app)
      .post('/api/v1/checklist/submissions')
      .set('Authorization', engineer)
      .send(criticalBody)
      .expect(201);
    const criticalSubmissionId = criticalSubmission.body.submission.id;
    const correction = await request(app)
      .post(`/api/v1/checklist/submissions/${criticalSubmissionId}/corrections`)
      .set('Authorization', engineer)
      .send({
        reason: 'تسجيل خاطئ، النظام يعمل',
        changes: [
          { fieldPath: `item:${monitoring.itemKey}.state`, proposedValue: 'OK' },
          { fieldPath: `item:${monitoring.itemKey}.critical`, proposedValue: false },
          { fieldPath: `item:${monitoring.itemKey}.note`, proposedValue: null },
          { fieldPath: `item:${monitoring.itemKey}.impactDegree`, proposedValue: null },
        ],
      })
      .expect(201);
    await request(app)
      .patch(`/api/v1/checklist/corrections/${correction.body.correction.id}/approve`)
      .set('Authorization', manager)
      .send({})
      .expect(200);

    // Correction rejected.
    const rejectedCorrection = await request(app)
      .post(
        `/api/v1/checklist/submissions/${seededMorning._id.toString()}/corrections`,
      )
      .set('Authorization', engineer)
      .send({
        reason: 'طلب تصحيح للاختبار',
        changes: [
          { fieldPath: 'reading:roomTemperature.value', proposedValue: 23.5 },
        ],
      })
      .expect(201);
    await request(app)
      .patch(
        `/api/v1/checklist/corrections/${rejectedCorrection.body.correction.id}/reject`,
      )
      .set('Authorization', manager)
      .send({ reason: 'القراءة الأصلية صحيحة' })
      .expect(200);

    // Void a seeded check, then manager emergency-fills the freed slot.
    const seededEvening = await models.ChecklistSubmission.findOne({
      serviceDate: YESTERDAY,
      templateCode: 'DC_RECEIVING',
      shift: 'EVENING',
    }).lean();
    await request(app)
      .post(`/api/v1/checklist/submissions/${seededEvening._id.toString()}/void`)
      .set('Authorization', manager)
      .send({ reason: 'فحص مسجل بالخطأ' })
      .expect(200);
    const dcReceiving = await fetchTemplate('DC_RECEIVING');
    await request(app)
      .post('/api/v1/checklist/submissions/emergency')
      .set('Authorization', manager)
      .send({
        ...allOkBody(dcReceiving, {
          shift: 'EVENING',
          inspectedAt: cairoWallTimeToUtc(YESTERDAY, 17).toISOString(),
        }),
        emergencyReason: 'لا يوجد مهندس مناوب',
      })
      .expect(201);

    // Handover lifecycle: create/edit/accept/approve/amend, reject/clone/withdraw.
    const reference = await request(app)
      .get('/api/v1/checklist/reference')
      .set('Authorization', engineer)
      .expect(200);
    const dcDevices = await models.ChecklistDevice.find({
      areaCode: 'DATA_CENTER',
      isActive: true,
    }).lean();
    const handoverBody = {
      areaCode: 'DATA_CENTER',
      issueDate: TODAY,
      issuingParty: 'وحدة تكنولوجيا المعلومات',
      handoverDate: YESTERDAY,
      receivingDate: TODAY,
      department: 'وحدة تكنولوجيا المعلومات',
      handingOver: { userId: userIds.get('ENGINEER') },
      receiving: { userId: userIds.get('ENGINEER2'), acceptanceMode: 'ACCOUNT' },
      recordType: 'نقل عهدة',
      purpose: 'نقل عهدة مركز البيانات',
      areaState: 'OK',
      deviceConditions: dcDevices.map((device: any) => ({
        deviceId: device._id.toString(),
        condition: 'OK',
      })),
      maintenanceTasks: reference.body.handover.maintenanceTasks.DATA_CENTER.map(
        (task: any) => ({ taskKey: task.key, done: true }),
      ),
      operationalChecks:
        reference.body.handover.operationalChecks.DATA_CENTER.map((check: any) => ({
          checkKey: check.key,
          state: 'OK',
        })),
      kpis: [
        { kpiKey: 'uptimePercent', value: 99.95 },
        { kpiKey: 'roomTemperature', value: 22.5 },
        { kpiKey: 'networkLatencyMs', value: 3 },
      ],
      kpiSourceNote: 'تقارير نظام المراقبة',
      kpiPeriodStart: addServiceDays(TODAY, -7),
      kpiPeriodEnd: TODAY,
    };
    const handover = await request(app)
      .post('/api/v1/checklist/handovers')
      .set('Authorization', engineer)
      .send(handoverBody)
      .expect(201);
    const handoverId = handover.body.handover.id;
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handoverId}`)
      .set('Authorization', engineer)
      .send({ generalNotes: 'تم الجرد بحضور الطرفين' })
      .expect(200);
    await request(app)
      .post(`/api/v1/checklist/handovers/${handoverId}/accept`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({})
      .expect(200);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handoverId}/approve`)
      .set('Authorization', manager)
      .send({})
      .expect(200);
    await request(app)
      .post(`/api/v1/checklist/handovers/${handoverId}/amendments`)
      .set('Authorization', manager)
      .send({ text: 'ملاحظة لاحقة على المحضر المعتمد' })
      .expect(201);

    const rejected = await request(app)
      .post('/api/v1/checklist/handovers')
      .set('Authorization', engineer)
      .send(handoverBody)
      .expect(201);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${rejected.body.handover.id}/reject`)
      .set('Authorization', manager)
      .send({ reason: 'بيانات غير مكتملة' })
      .expect(200);
    const clone = await request(app)
      .post(`/api/v1/checklist/handovers/${rejected.body.handover.id}/clone`)
      .set('Authorization', engineer)
      .send({})
      .expect(201);
    await request(app)
      .post(`/api/v1/checklist/handovers/${clone.body.handover.id}/withdraw`)
      .set('Authorization', engineer)
      .send({ reason: 'سحب المسودة' })
      .expect(200);

    // The contracts enumeration, each with an actor snapshot.
    const expectedActions = [
      'CHECKLIST_BOOTSTRAP_RUN',
      'CHECKLIST_SUBMISSION_CREATED',
      'CHECKLIST_EMERGENCY_SUBMISSION_CREATED',
      'CHECKLIST_SUBMISSION_VOIDED',
      'CHECKLIST_SLOT_EXCUSED',
      'CHECKLIST_SLOT_UNEXCUSED',
      'CHECKLIST_OVERDUE_ACKNOWLEDGED',
      'CHECKLIST_AMENDMENT_CREATED',
      'CHECKLIST_CORRECTION_REQUESTED',
      'CHECKLIST_CORRECTION_APPROVED',
      'CHECKLIST_CORRECTION_REJECTED',
      'CHECKLIST_FAULT_CREATED',
      'CHECKLIST_FAULT_OCCURRENCE_APPENDED',
      'CHECKLIST_FAULT_ASSESSED',
      'CHECKLIST_FAULT_ESCALATED',
      'CHECKLIST_FAULT_ESCALATION_CLEARED',
      'CHECKLIST_FAULT_AUTO_CLOSED_CREATED_IN_ERROR',
      'CHECKLIST_HANDOVER_CREATED',
      'CHECKLIST_HANDOVER_EDITED',
      'CHECKLIST_HANDOVER_WITHDRAWN',
      'CHECKLIST_HANDOVER_ACCEPTED',
      'CHECKLIST_HANDOVER_CLONED',
      'CHECKLIST_HANDOVER_APPROVED',
      'CHECKLIST_HANDOVER_REJECTED',
      'CHECKLIST_HANDOVER_AMENDED',
      'CHECKLIST_DEVICE_CREATED',
      'CHECKLIST_DEVICE_UPDATED',
      'CHECKLIST_DEVICE_DEACTIVATED',
      'CHECKLIST_AREA_RELINKED',
    ];
    for (const action of expectedActions) {
      const entries = await models.ActivityLog.find({ action }).lean();
      expect(entries.length, action).toBeGreaterThanOrEqual(1);
      for (const entry of entries) {
        expect(entry.actorName, action).toBeTruthy();
        expect(entry.actorRole, action).toBeTruthy();
      }
    }
    // Amendment-raised fault is audited as a fault creation with its source.
    const amendmentFaults = await models.FaultReport.find({
      source: 'AMENDMENT',
    }).lean();
    expect(amendmentFaults.length).toBeGreaterThanOrEqual(1);
  });

  it('manager reads checklist-scoped audit only; admin reads all; others 403', async () => {
    const checklistEntityTypes = new Set([
      'ChecklistArea',
      'ChecklistBootstrap',
      'ChecklistCorrectionRequest',
      'ChecklistDevice',
      'ChecklistExcusedSlot',
      'ChecklistOverdueAcknowledgement',
      'ChecklistSubmission',
      'FaultReport',
      'HandoverRecord',
    ]);
    const assertChecklistOnly = (rows: any[]) => {
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(
          row.action.startsWith('CHECKLIST_') ||
            checklistEntityTypes.has(row.entityType),
        ).toBe(true);
        expect(row.actor?.name).toBeTruthy();
        expect(row.actor?.role).toBeTruthy();
      }
    };

    // No scope param: the manager scope is forced server-side.
    const managerAll = await request(app)
      .get('/api/v1/activity-logs?limit=100')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    assertChecklistOnly(managerAll.body.data);
    const managerScoped = await request(app)
      .get('/api/v1/activity-logs?scope=checklist&limit=100')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    assertChecklistOnly(managerScoped.body.data);
    expect(managerScoped.body.total).toBe(managerAll.body.total);
    // A foreign entityType cannot widen the manager scope.
    const managerForeign = await request(app)
      .get('/api/v1/activity-logs?entityType=User&limit=100')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(managerForeign.body.total).toBe(0);

    const adminScoped = await request(app)
      .get('/api/v1/activity-logs?scope=checklist&limit=100')
      .set('Authorization', bearer('SUPER_ADMIN'))
      .expect(200);
    assertChecklistOnly(adminScoped.body.data);
    expect(adminScoped.body.total).toBe(managerAll.body.total);

    const adminAll = await request(app)
      .get('/api/v1/activity-logs?limit=100')
      .set('Authorization', bearer('SUPER_ADMIN'))
      .expect(200);
    expect(adminAll.body.total).toBeGreaterThan(adminScoped.body.total);
    expect(
      adminAll.body.data.some(
        (row: any) => !row.action.startsWith('CHECKLIST_'),
      ),
    ).toBe(true);

    for (const role of ['ENGINEER', 'TECHNICIAN', 'STUDENT_EMPLOYEE']) {
      await request(app)
        .get('/api/v1/activity-logs')
        .set('Authorization', bearer(role))
        .expect(403);
      await request(app)
        .get('/api/v1/activity-logs?scope=checklist')
        .set('Authorization', bearer(role))
        .expect(403);
    }
  });

  it('actor snapshot wins over a later account rename', async () => {
    const manager = await models.User.findById(
      userIds.get('MAINTENANCE_MANAGER'),
    ).lean();
    await models.User.updateOne(
      { _id: manager._id },
      { $set: { name: 'Renamed After The Fact' } },
    );
    try {
      const logs = await request(app)
        .get('/api/v1/activity-logs?scope=checklist&limit=100')
        .set('Authorization', bearer('SUPER_ADMIN'))
        .expect(200);
      const managerEntries = logs.body.data.filter(
        (row: any) => row.actor?.role === 'MAINTENANCE_MANAGER',
      );
      expect(managerEntries.length).toBeGreaterThan(0);
      for (const row of managerEntries) {
        expect(row.actor.name).toBe(manager.name);
      }
    } finally {
      await models.User.updateOne(
        { _id: manager._id },
        { $set: { name: manager.name } },
      );
    }
  });
});

// ---------------------------------------------------------------------------
// T062 — full permission-matrix sweep (FR-001/FR-004/FR-048, SC-006)
// ---------------------------------------------------------------------------

describe('T062 permission matrix (FR-048/SC-006)', () => {
  it('every role x every checklist route follows the matrix', async () => {
    const submission = await models.ChecklistSubmission.findOne({
      serviceDate: YESTERDAY,
      templateCode: 'DC_RECEIVING',
      shift: 'MORNING',
    }).lean();
    const fault = await models.FaultReport.findOne({
      openFaultKey: { $exists: true },
    }).lean();
    const handover = await models.HandoverRecord.findOne({
      status: 'PENDING_APPROVAL',
    }).lean();
    const device = await models.ChecklistDevice.findOne({
      areaCode: 'DATA_CENTER',
      isActive: true,
    }).lean();
    const subId = submission._id.toString();
    const faultId = fault._id.toString();
    const handoverId = handover._id.toString();
    const deviceId = device._id.toString();

    const ENG = 'ENGINEER';
    const MGR = 'MAINTENANCE_MANAGER';
    const ADM = 'SUPER_ADMIN';
    // [method, path, roles allowed past the gate (anything but 403)].
    // Mutations use a fake id / empty body so allowed roles reach
    // validation or not-found without changing state.
    const routes: Array<[string, string, string[]]> = [
      ['get', '/api/v1/checklist/reference', [ENG, MGR, ADM]],
      ['get', '/api/v1/checklist/areas', [ENG, MGR, ADM]],
      ['patch', '/api/v1/checklist/areas/DATA_CENTER', [MGR, ADM]],
      ['get', '/api/v1/checklist/devices', [ENG, MGR, ADM]],
      ['post', '/api/v1/checklist/devices', [MGR, ADM]],
      ['get', `/api/v1/checklist/devices/${deviceId}/history`, [ENG, MGR, ADM]],
      ['patch', `/api/v1/checklist/devices/${FAKE_ID}`, [MGR, ADM]],
      ['get', '/api/v1/checklist/engineers', [ENG, MGR, ADM]],
      ['get', '/api/v1/checklist/templates/DC_RECEIVING', [ENG, MGR, ADM]],
      ['get', '/api/v1/checklist/templates/DC_MAINTENANCE', [ENG, MGR, ADM]],
      ['get', '/api/v1/checklist/templates/CCTV_RECEIVING', [ENG, MGR, ADM]],
      ['get', '/api/v1/checklist/today', [ENG, MGR, ADM]],
      ['post', '/api/v1/checklist/submissions', [ENG]],
      ['get', '/api/v1/checklist/submissions', [ENG, MGR, ADM]],
      ['get', `/api/v1/checklist/submissions/${subId}`, [ENG, MGR, ADM]],
      ['post', '/api/v1/checklist/faults', [ENG, MGR, ADM]],
      ['get', '/api/v1/checklist/faults', [ENG, MGR, ADM]],
      ['get', `/api/v1/checklist/faults/${faultId}`, [ENG, MGR, ADM]],
      ['patch', `/api/v1/checklist/faults/${FAKE_ID}/assess`, [MGR, ADM]],
      ['patch', `/api/v1/checklist/faults/${FAKE_ID}/escalate`, [MGR, ADM]],
      ['patch', `/api/v1/checklist/faults/${FAKE_ID}/clear-escalation`, [MGR, ADM]],
      ['post', '/api/v1/checklist/submissions/emergency', [MGR]],
      ['post', '/api/v1/checklist/slots/excuse', [MGR, ADM]],
      ['post', '/api/v1/checklist/slots/unexcuse', [MGR, ADM]],
      ['post', '/api/v1/checklist/overdue/acknowledge', [MGR, ADM]],
      ['post', `/api/v1/checklist/submissions/${FAKE_ID}/corrections`, [ENG, MGR]],
      ['get', '/api/v1/checklist/corrections', [MGR, ADM]],
      ['patch', `/api/v1/checklist/corrections/${FAKE_ID}/approve`, [MGR, ADM]],
      ['patch', `/api/v1/checklist/corrections/${FAKE_ID}/reject`, [MGR, ADM]],
      ['post', `/api/v1/checklist/submissions/${FAKE_ID}/void`, [MGR, ADM]],
      ['post', `/api/v1/checklist/submissions/${FAKE_ID}/amendments`, [MGR, ADM]],
      ['get', '/api/v1/checklist/handovers', [ENG, MGR, ADM]],
      ['post', '/api/v1/checklist/handovers', [ENG, MGR]],
      ['get', `/api/v1/checklist/handovers/${handoverId}`, [ENG, MGR, ADM]],
      ['patch', `/api/v1/checklist/handovers/${FAKE_ID}`, [ENG, MGR]],
      ['post', `/api/v1/checklist/handovers/${FAKE_ID}/withdraw`, [ENG, MGR]],
      ['post', `/api/v1/checklist/handovers/${FAKE_ID}/accept`, [ENG, MGR]],
      ['post', `/api/v1/checklist/handovers/${FAKE_ID}/clone`, [ENG, MGR]],
      ['patch', `/api/v1/checklist/handovers/${FAKE_ID}/approve`, [MGR, ADM]],
      ['patch', `/api/v1/checklist/handovers/${FAKE_ID}/reject`, [MGR, ADM]],
      ['post', `/api/v1/checklist/handovers/${FAKE_ID}/amendments`, [MGR, ADM]],
      ['get', `/api/v1/checklist/reports/daily?date=${YESTERDAY}`, [ENG, MGR, ADM]],
      [
        'get',
        `/api/v1/checklist/reports/weekly?weekStart=${weekStartSaturday(TODAY)}`,
        [MGR, ADM],
      ],
      ['get', '/api/v1/activity-logs', [MGR, ADM]],
      ['get', '/api/v1/activity-logs?scope=checklist', [MGR, ADM]],
    ];

    let assertions = 0;
    for (const [method, path, allowed] of routes) {
      for (const role of ROLES) {
        const call = (request(app) as any)[method](path)
          .set('Authorization', bearer(role))
          .send({});
        const response = await call;
        assertions += 1;
        if (allowed.includes(role)) {
          expect(response.status, `${role} ${method} ${path}`).not.toBe(403);
          expect(response.status, `${role} ${method} ${path}`).not.toBe(401);
        } else {
          expect(response.status, `${role} ${method} ${path}`).toBe(403);
        }
      }
    }
    expect(assertions).toBe(routes.length * ROLES.length);

    // Unauthenticated callers get nothing either.
    await request(app).get('/api/v1/checklist/today').expect(401);
    await request(app).get('/api/v1/checklist/reference').expect(401);
  });

  it('meta, locations, dashboard and notifications leak nothing', async () => {
    for (const role of ROLES) {
      const meta = await request(app)
        .get('/api/v1/meta')
        .set('Authorization', bearer(role))
        .expect(200);
      const metaJson = JSON.stringify(meta.body);
      expect(metaJson).not.toMatch(/checklist/i);
      expect(metaJson).not.toContain('DC_RECEIVING');
      expect(metaJson).not.toContain('CCTV_ROOM');
      // The ENGINEER role name alone is expected (contracts amendment).
      expect(metaJson).toContain('ENGINEER');
    }

    const engineerLocations = await request(app)
      .get('/api/v1/locations?limit=100')
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    const engineerRows = engineerLocations.body.data ?? engineerLocations.body;
    expect(engineerRows).toHaveLength(2);
    expect(
      engineerRows.map((row: any) => row.room).sort(),
    ).toEqual(['CCTV Monitoring Room', 'Data Center']);

    for (const role of ['TECHNICIAN', 'STUDENT_EMPLOYEE']) {
      const dashboard = await request(app)
        .get('/api/v1/dashboard')
        .set('Authorization', bearer(role))
        .expect(200);
      expect(JSON.stringify(dashboard.body)).not.toMatch(/checklist/i);

      const notifications = await request(app)
        .get('/api/v1/notifications?limit=100')
        .set('Authorization', bearer(role))
        .expect(200);
      const rows = notifications.body.data ?? notifications.body;
      for (const row of rows) {
        expect(row.type).not.toMatch(/^(CHECKLIST_|HANDOVER_)/);
        expect(row.linkUrl ?? '').not.toContain('/checklist/');
      }
    }

    for (const role of ['MAINTENANCE_MANAGER', 'SUPER_ADMIN']) {
      const dashboard = await request(app)
        .get('/api/v1/dashboard')
        .set('Authorization', bearer(role))
        .expect(200);
      expect(JSON.stringify(dashboard.body)).toMatch(/checklist/i);
    }
    const engineerDashboard = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(engineerDashboard.body.role).toBe('ENGINEER');

    // A technician cannot mark a manager's checklist notification read.
    const managerNotification = await models.Notification.findOne({
      userId: userIds.get('MAINTENANCE_MANAGER'),
      type: 'CHECKLIST_FAULT_CREATED',
    }).lean();
    expect(managerNotification).toBeTruthy();
    const markRead = await request(app)
      .patch(`/api/v1/notifications/${managerNotification._id.toString()}/read`)
      .set('Authorization', bearer('TECHNICIAN'))
      .send({});
    expect(markRead.status).not.toBe(200);
  });

  it('engineers receive 0 amendments, no per-engineer report, no audit', async () => {
    const submission = await models.ChecklistSubmission.findOne({
      serviceDate: YESTERDAY,
      templateCode: 'DC_RECEIVING',
      shift: 'MORNING',
    }).lean();
    const submissionId = submission._id.toString();

    const engineerDetail = await request(app)
      .get(`/api/v1/checklist/submissions/${submissionId}`)
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(engineerDetail.body.submission.amendments ?? []).toHaveLength(0);
    expect(JSON.stringify(engineerDetail.body)).not.toContain('لوحظ صوت');
    expect(JSON.stringify(engineerDetail.body)).not.toContain(
      'تمت مراجعة قراءات التبريد والتحقق',
    );

    const managerDetail = await request(app)
      .get(`/api/v1/checklist/submissions/${submissionId}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(managerDetail.body.submission.amendments.length).toBeGreaterThanOrEqual(2);

    const engineerList = await request(app)
      .get(`/api/v1/checklist/submissions?from=${YESTERDAY}&to=${YESTERDAY}&limit=100`)
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(JSON.stringify(engineerList.body)).not.toContain('لوحظ صوت');

    const device = await models.ChecklistDevice.findOne({
      areaCode: 'DATA_CENTER',
      isActive: true,
    }).lean();
    const engineerHistory = await request(app)
      .get(`/api/v1/checklist/devices/${device._id.toString()}/history?limit=100`)
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(JSON.stringify(engineerHistory.body)).not.toContain('لوحظ صوت');

    // Correction originals are stripped for engineers too.
    const corrected = await models.ChecklistSubmission.findOne({
      serviceDate: YESTERDAY,
      templateCode: 'DC_MAINTENANCE',
      shift: 'MORNING',
      'corrections.0': { $exists: true },
    }).lean();
    expect(corrected).toBeTruthy();
    const engineerCorrected = await request(app)
      .get(`/api/v1/checklist/submissions/${corrected._id.toString()}`)
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(
      engineerCorrected.body.submission.corrections[0].originalValue,
    ).toBeUndefined();
    const managerCorrected = await request(app)
      .get(`/api/v1/checklist/submissions/${corrected._id.toString()}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(
      managerCorrected.body.submission.corrections[0].originalValue,
    ).toBeDefined();

    const engineerDaily = await request(app)
      .get(`/api/v1/checklist/reports/daily?date=${YESTERDAY}`)
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(engineerDaily.body.perEngineer).toBeUndefined();
    const managerWeekly = await request(app)
      .get(
        `/api/v1/checklist/reports/weekly?weekStart=${weekStartSaturday(TODAY)}`,
      )
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(Array.isArray(managerWeekly.body.perEngineer)).toBe(true);

    // Reporter contact stripped for the other engineer, visible to the
    // reporter and to the manager.
    const openFault = await models.FaultReport.findOne({
      seeded: true,
      openFaultKey: { $exists: true },
    }).lean();
    const reporterKey =
      openFault.reporter.userId.toString() === userIds.get('ENGINEER')
        ? 'ENGINEER'
        : 'ENGINEER2';
    const otherKey = reporterKey === 'ENGINEER' ? 'ENGINEER2' : 'ENGINEER';
    const otherView = await request(app)
      .get(`/api/v1/checklist/faults/${openFault._id.toString()}`)
      .set('Authorization', bearer(otherKey))
      .expect(200);
    expect(otherView.body.fault.reporter.email).toBeUndefined();
    expect(otherView.body.fault.reporter.internalPhone).toBeUndefined();
    const ownView = await request(app)
      .get(`/api/v1/checklist/faults/${openFault._id.toString()}`)
      .set('Authorization', bearer(reporterKey))
      .expect(200);
    expect(ownView.body.fault.reporter.email).toBeTruthy();
    const managerView = await request(app)
      .get(`/api/v1/checklist/faults/${openFault._id.toString()}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(managerView.body.fault.reporter.email).toBeTruthy();

    // Own fault-origin request readable; the other engineer is refused;
    // engineers have no general request list/create (FR-065).
    const ownRequest = await request(app)
      .get(`/api/v1/maintenance/requests/${openFault.maintenanceRequestId.toString()}`)
      .set('Authorization', bearer(reporterKey))
      .expect(200);
    expect(ownRequest.body.request?.id ?? ownRequest.body.id).toBeTruthy();
    const otherRequest = await request(app)
      .get(`/api/v1/maintenance/requests/${openFault.maintenanceRequestId.toString()}`)
      .set('Authorization', bearer(otherKey));
    expect([403, 404]).toContain(otherRequest.status);
    await request(app)
      .get('/api/v1/maintenance/requests')
      .set('Authorization', bearer('ENGINEER'))
      .expect(403);
    await request(app)
      .post('/api/v1/maintenance/requests')
      .set('Authorization', bearer('ENGINEER'))
      .send({})
      .expect(403);
  });
});

// ---------------------------------------------------------------------------
// T063 — paper-form section coverage (SC-007), machine-checked half.
// The section-by-section mapping lives in
// specs/003-daily-checklist/checklists/paper-form-coverage.md; these
// assertions pin the digital side so a dropped section fails the suite.
// ---------------------------------------------------------------------------

describe('T063 paper-form coverage (SC-007)', () => {
  it('three templates carry every cleaned form section', () => {
    const dcReceiving = CHECKLIST_TEMPLATES.DC_RECEIVING;
    const dcMaintenance = CHECKLIST_TEMPLATES.DC_MAINTENANCE;
    const cctv = CHECKLIST_TEMPLATES.CCTV_RECEIVING;

    const facilityKeys = (template: typeof dcReceiving) =>
      template.facilityItems.map((item) => item.itemKey);
    const readingKeys = (template: typeof dcReceiving) =>
      template.readings.map((reading) => reading.readingKey);

    // DC receiving: access/fire/CCTV state, CRAC + filters, UPS state;
    // room temp/humidity, supply/return air, UPS charge/load/battery temp.
    expect(facilityKeys(dcReceiving)).toEqual([
      'accessControl',
      'fireSmokeAlarm',
      'cctvSystemState',
      'cracInRowCooling',
      'filtersCleaning',
      'upsOperatingState',
    ]);
    expect(readingKeys(dcReceiving)).toEqual([
      'roomTemperature',
      'roomHumidity',
      'supplyAirTemperature',
      'returnAirTemperature',
      'upsChargePercent',
      'upsLoadPercent',
      'batteryTemperature',
    ]);
    // DC maintenance adds water-leak + UPS alarms on the same sections,
    // morning shift only.
    expect(facilityKeys(dcMaintenance)).toContain('waterLeakAbsence');
    expect(facilityKeys(dcMaintenance)).toContain('upsAlarmsFaults');
    expect(dcMaintenance.shifts).toEqual(['MORNING']);
    expect(readingKeys(dcMaintenance)).toEqual(readingKeys(dcReceiving));
    // Allowed-range judgment pinned on both DC templates.
    for (const template of [dcReceiving, dcMaintenance, cctv]) {
      const temperature = template.readings.find(
        (reading) => reading.readingKey === 'roomTemperature',
      )!;
      expect([temperature.allowedMin, temperature.allowedMax]).toEqual([18, 27]);
      const humidity = template.readings.find(
        (reading) => reading.readingKey === 'roomHumidity',
      )!;
      expect([humidity.allowedMin, humidity.allowedMax]).toEqual([40, 60]);
      // Every item/reading carries both labels (FR-062).
      for (const item of template.facilityItems) {
        expect(item.label).toBeTruthy();
        expect(item.labelAr).toBeTruthy();
      }
      for (const reading of template.readings) {
        expect(reading.label).toBeTruthy();
        expect(reading.labelAr).toBeTruthy();
      }
    }

    // CCTV receiving: ventilation, cleanliness, cables, UPS state;
    // temp/humidity, UPS charge/load/backup runtime.
    expect(facilityKeys(cctv)).toEqual([
      'ventilationAirConditioning',
      'roomCleanliness',
      'cableOrganization',
      'upsOperatingState',
    ]);
    expect(readingKeys(cctv)).toEqual([
      'roomTemperature',
      'roomHumidity',
      'upsChargePercent',
      'upsLoadPercent',
      'backupRuntimeMinutes',
    ]);
  });

  it('registry seed covers the harmonized DC 8 and CCTV 7 systems', async () => {
    const devices = await models.ChecklistDevice.find({ isActive: true }).lean();
    const names = (areaCode: string) =>
      devices
        .filter((device: any) => device.areaCode === areaCode)
        .map((device: any) => device.name)
        .sort();
    expect(names('DATA_CENTER')).toEqual(
      [
        'Servers',
        'Storage (SAN/NAS)',
        'Core Switches',
        'Routers',
        'Firewall',
        'PDU',
        'Backup System',
        'Monitoring/BMS',
      ].sort(),
    );
    expect(names('CCTV_ROOM')).toEqual(
      [
        'NVR/DVR',
        'Storage/NAS',
        'Monitoring Screens/Video Wall',
        'Network Switches/PoE',
        'CCTV Cameras',
        'VMS',
        'UPS',
      ].sort(),
    );
    // The dropped load-balancer line stays dropped (recorded cleanup).
    expect(devices.some((device: any) => /load balancer/i.test(device.name))).toBe(
      false,
    );
    for (const device of devices) {
      expect(device.categoryAr).toBeTruthy();
      expect(device.model).toBeTruthy();
      expect(device.serialNumber).toBeTruthy();
      expect(device.quantity).toBeGreaterThanOrEqual(1);
    }
  });

  it('fault + handover definitions carry their form sections', () => {
    // MNU-DC-F-01 actions-taken kinds (FR-023).
    expect([...CHECKLIST_ACTION_KINDS].sort()).toEqual(
      [
        'ESCALATION',
        'LOG_REVIEW',
        'OTHER',
        'RESTART',
        'SERVICE_CHECK',
        'WORKAROUND',
      ].sort(),
    );
    // Nine maintenance tasks in both areas; operational checks adapted
    // per area; exactly the three retained KPIs (broken power KPI dropped).
    expect(HANDOVER_MAINTENANCE_TASKS.CCTV_ROOM).toHaveLength(9);
    expect(HANDOVER_MAINTENANCE_TASKS.DATA_CENTER).toHaveLength(9);
    expect(
      HANDOVER_OPERATIONAL_CHECKS.CCTV_ROOM.map((check) => check.key),
    ).toEqual([
      'recordingContinuity',
      'playbackRetention',
      'cameraAvailability',
      'networkLinkStability',
      'displayWall',
      'storageHeadroom',
      'upsPowerStability',
      'coolingTemperature',
      'roomAccessControl',
    ]);
    expect(HANDOVER_OPERATIONAL_CHECKS.DATA_CENTER).toHaveLength(9);
    expect(HANDOVER_KPI_DEFINITIONS.map((kpi) => kpi.kpiKey)).toEqual([
      'uptimePercent',
      'roomTemperature',
      'networkLatencyMs',
    ]);
    for (const list of [
      ...Object.values(HANDOVER_MAINTENANCE_TASKS),
      ...Object.values(HANDOVER_OPERATIONAL_CHECKS),
    ]) {
      for (const entry of list) {
        expect(entry.label).toBeTruthy();
        expect(entry.labelAr).toBeTruthy();
      }
    }
  });
});
