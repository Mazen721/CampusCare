import type { Express } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addServiceDays, cairoDateString, cairoWallTimeToUtc } from '../../src/shared/utils/cairoTime';

// Spec 003 Phase 4 (T029-T038): critical faults, occurrences, manual faults,
// engineer follow-through, derived status, notification discipline.

let replSet: MongoMemoryReplSet;
let app: Express;
const tokens = new Map<string, string>();
/* eslint-disable @typescript-eslint/no-explicit-any */
let Notification: any;
let User: any;
let FaultReport: any;
let MaintenanceRequest: any;
/* eslint-enable @typescript-eslint/no-explicit-any */

const TODAY = cairoDateString();
const YESTERDAY = addServiceDays(TODAY, -1);

function bearer(role: string): string {
  const token = tokens.get(role);
  if (!token) throw new Error(`Missing token for ${role}`);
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
  deviceItems: Array<{ itemKey: string; deviceId: string; label: string; granularity: string }>;
  facilityItems: Array<{ itemKey: string; label: string }>;
  readings: Array<{ readingKey: string }>;
}

async function template(code: string, role = 'ENGINEER') {
  const response = await request(app)
    .get(`/api/v1/checklist/templates/${code}`)
    .set('Authorization', bearer(role))
    .expect(200);
  const tpl = response.body.template as TemplatePayload;
  return {
    ...tpl,
    items: [
      ...tpl.deviceItems.map((i) => ({ ...i, kind: 'DEVICE' as const })),
      ...tpl.facilityItems.map((i) => ({ ...i, kind: 'FACILITY' as const, deviceId: undefined as string | undefined, granularity: 'SINGLE' })),
    ],
  };
}

type Body = {
  areaCode: string;
  templateCode: string;
  serviceDate: string;
  shift: string;
  inspectedAt: string;
  templateVersion: number;
  registryFingerprint: string;
  itemResults: Array<Record<string, unknown>>;
  readings: Array<Record<string, unknown>>;
  overallNote?: string;
  notesActions?: string;
  affectedUsers?: number;
  affectedServices?: string;
  actionsTakenKinds?: string[];
  idempotencyKey: string;
};

const READING_VALUES: Record<string, number> = {
  roomTemperature: 22,
  roomHumidity: 50,
  supplyAirTemperature: 18,
  returnAirTemperature: 24,
  batteryTemperature: 25,
  upsChargePercent: 100,
  upsLoadPercent: 40,
  upsRuntimeMinutes: 45,
};

async function buildBody(
  code: string,
  serviceDate: string,
  shift: string,
  mutate?: (body: Body, tpl: Awaited<ReturnType<typeof template>>) => void,
): Promise<Body> {
  const tpl = await template(code);
  const body: Body = {
    areaCode: tpl.areaCode,
    templateCode: code,
    serviceDate,
    shift,
    inspectedAt: cairoWallTimeToUtc(serviceDate, shift === 'EVENING' ? 17 : 9).toISOString(),
    templateVersion: tpl.templateVersion,
    registryFingerprint: tpl.registryFingerprint,
    itemResults: tpl.items.map((item) => ({
      itemKey: item.itemKey,
      state: 'OK',
      ...(item.granularity === 'ROLLUP' ? { downCount: 0 } : {}),
    })),
    readings: tpl.readings.map((reading) => ({
      readingKey: reading.readingKey,
      value: READING_VALUES[reading.readingKey] ?? 10,
    })),
    idempotencyKey: `phase4-${code}-${serviceDate}-${shift}-${Math.random().toString(36).slice(2, 10)}`,
  };
  mutate?.(body, tpl);
  return body;
}

function setItem(body: Body, itemKey: string, patch: Record<string, unknown>) {
  const row = body.itemResults.find((r) => r.itemKey === itemKey);
  if (!row) throw new Error(`item ${itemKey} missing`);
  Object.assign(row, patch);
}
function setReading(body: Body, readingKey: string, patch: Record<string, unknown>) {
  const row = body.readings.find((r) => r.readingKey === readingKey);
  if (!row) throw new Error(`reading ${readingKey} missing`);
  Object.assign(row, patch);
}

async function submitCheck(body: Body, role = 'ENGINEER') {
  return request(app)
    .post('/api/v1/checklist/submissions')
    .set('Authorization', bearer(role))
    .send(body);
}

async function getFault(id: string, role = 'MAINTENANCE_MANAGER') {
  const response = await request(app)
    .get(`/api/v1/checklist/faults/${id}`)
    .set('Authorization', bearer(role))
    .expect(200);
  return response.body.fault;
}

async function faultNotificationCount(userId: mongoose.Types.ObjectId, type: string) {
  return Notification.countDocuments({ userId, type });
}

let secondEngineerId: mongoose.Types.ObjectId;
let engineerId: mongoose.Types.ObjectId;
let managerId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;
let studentId: mongoose.Types.ObjectId;
let technicianId: mongoose.Types.ObjectId;
let baselineManagerTotalRequests = 0;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-checklist-phase4');
  process.env.JWT_SECRET = 'phase4-test-secret-at-least-32-chars-long';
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
  ({ Notification } = await import('../../src/shared/models/Notification.model'));
  ({ User } = await import('../../src/modules/auth/user.model'));
  ({ FaultReport } = await import('../../src/modules/checklist/fault.model'));
  ({ MaintenanceRequest } = await import(
    '../../src/modules/maintenance/requests/maintenanceRequest.model'
  ));
  await seedDatabase({ silent: true });
  await bootstrapChecklist();
  await mongoose.connection
    .collection('checklistareas')
    .updateMany({}, { $set: { moduleStartDate: addServiceDays(TODAY, -30) } });

  for (const role of ['SUPER_ADMIN', 'MAINTENANCE_MANAGER', 'ENGINEER', 'TECHNICIAN', 'STUDENT_EMPLOYEE']) {
    tokens.set(role, await demoLogin(role));
  }
  const engineer = await User.findOne({ role: 'ENGINEER' }).lean();
  if (!engineer) throw new Error('seed engineer missing');
  engineerId = engineer._id;
  await User.updateOne(
    { _id: engineerId },
    { $set: { contactPhone: '0100-111-2222', department: 'IT Department', departmentAr: 'إدارة تكنولوجيا المعلومات' } },
  );
  const created = await request(app)
    .post('/api/v1/users')
    .set('Authorization', bearer('SUPER_ADMIN'))
    .send({
      name: 'Second Engineer',
      nameAr: 'مهندس ثانٍ',
      email: 'second.engineer@mansnu.edu.eg',
      password: 'EngineerPass123',
      role: 'ENGINEER',
    })
    .expect(201);
  secondEngineerId = new mongoose.Types.ObjectId(created.body.user.id as string);
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'second.engineer@mansnu.edu.eg', password: 'EngineerPass123' })
    .expect(200);
  tokens.set('ENGINEER2', login.body.token as string);
  managerId = (await User.findOne({ role: 'MAINTENANCE_MANAGER' }).lean())!._id;
  adminId = (await User.findOne({ role: 'SUPER_ADMIN' }).lean())!._id;
  studentId = (await User.findOne({ role: 'STUDENT_EMPLOYEE' }).lean())!._id;
  technicianId = (await User.findOne({ role: 'TECHNICIAN' }).lean())!._id;

  const dashboard = await request(app)
    .get('/api/v1/dashboard')
    .set('Authorization', bearer('MAINTENANCE_MANAGER'))
    .expect(200);
  baselineManagerTotalRequests = dashboard.body.metrics.totalRequests as number;
}, 240_000);

afterAll(async () => {
  await mongoose.disconnect();
  await replSet.stop();
});

describe('003 phase 4 critical faults', () => {
  let mainFaultId = '';
  let mainRequestId = '';
  let mainDeviceId = '';

  it('critical DOWN device auto-creates fault + queue request with null-until-assessed impact', async () => {
    const tpl = await template('DC_RECEIVING');
    const deviceItem = tpl.items.find((i) => i.kind === 'DEVICE')!;
    mainDeviceId = deviceItem.deviceId!;
    const body = await buildBody('DC_RECEIVING', YESTERDAY, 'MORNING', (b) => {
      setItem(b, deviceItem.itemKey, {
        state: 'DOWN',
        critical: true,
        note: 'الجهاز لا يستجيب',
        impactDegree: 'HIGH',
      });
    });
    const response = await submitCheck(body);
    expect(response.status).toBe(201);
    expect(response.body.faultNumbers).toHaveLength(1);
    expect(response.body.faultNumbers[0]).toMatch(/^DCF-\d{4}$/);

    const submission = response.body.submission;
    const row = submission.itemResults.find((r: { itemKey: string }) => r.itemKey === deviceItem.itemKey);
    expect(row.faultReportId).toBeTruthy();
    mainFaultId = row.faultReportId;

    const fault = await getFault(mainFaultId);
    expect(fault.number).toBe(response.body.faultNumbers[0]);
    expect(fault.documentCode).toBe('MNU-DC-F-01');
    expect(fault.source).toBe('CHECKLIST');
    expect(fault.derivedStatus).toBe('IN_QUEUE');
    expect(fault.occurrenceCount).toBe(1);
    // Never fabricated: downtime/work impact/affected users stay null.
    expect(fault.impact.expectedDowntime).toBeNull();
    expect(fault.impact.workImpact).toBeNull();
    expect(fault.impact.affectedUsers).toBeNull();
    // Reporter stamp from profile.
    expect(fault.reporter.userId).toBe(engineerId.toString());
    expect(fault.reporter.internalPhone).toBe('0100-111-2222');
    expect(fault.reporter.departmentAr).toBe('إدارة تكنولوجيا المعلومات');
    mainRequestId = fault.maintenanceRequestId;

    const reqDoc = await MaintenanceRequest.findById(mainRequestId).lean();
    expect(reqDoc?.originType).toBe('CHECKLIST_FAULT');
    expect(reqDoc?.status).toBe('SUBMITTED');
    expect(reqDoc?.priority).toBe('HIGH');
    expect(reqDoc?.title).toContain(fault.number);
    expect(reqDoc?.locationId).toBeTruthy();

    // Manager queue shows it with occurrence count/age summary.
    const queue = await request(app)
      .get('/api/v1/maintenance/requests?status=SUBMITTED&limit=50')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    const queued = (queue.body.data ?? []).find((r: { id: string }) => r.id === mainRequestId);
    expect(queued).toBeTruthy();
    expect(queued.fault.faultNumber).toBe(fault.number);
    expect(queued.fault.occurrenceCount).toBe(1);

    // Manager + admin notified; student/technician never.
    expect(await faultNotificationCount(managerId, 'CHECKLIST_FAULT_CREATED')).toBeGreaterThanOrEqual(1);
    expect(await faultNotificationCount(adminId, 'CHECKLIST_FAULT_CREATED')).toBeGreaterThanOrEqual(1);
    expect(await faultNotificationCount(studentId, 'CHECKLIST_FAULT_CREATED')).toBe(0);
    expect(await faultNotificationCount(technicianId, 'CHECKLIST_FAULT_CREATED')).toBe(0);
    const mgrNotif = await Notification.findOne({ userId: managerId, type: 'CHECKLIST_FAULT_CREATED' }).lean();
    expect(mgrNotif?.linkUrl).toBe(`/checklist/faults/${mainFaultId}`);
  });

  it('repeat critical appends an occurrence to the open fault, no new ticket, no repeat notification', async () => {
    const before = await faultNotificationCount(managerId, 'CHECKLIST_FAULT_CREATED');
    const tpl = await template('DC_MAINTENANCE');
    const item = tpl.items.find((i) => i.deviceId === mainDeviceId) ?? tpl.items.find((i) => i.kind === 'DEVICE')!;
    // DC_MAINTENANCE covers a subset; if the main device is not in it, append
    // via the evening receiving slot instead.
    const code = item.deviceId === mainDeviceId ? 'DC_MAINTENANCE' : 'DC_RECEIVING';
    const shift = code === 'DC_MAINTENANCE' ? 'MORNING' : 'EVENING';
    const body = await buildBody(code, YESTERDAY, shift, (b, t) => {
      const target = t.items.find((i) => i.deviceId === mainDeviceId)!;
      setItem(b, target.itemKey, {
        state: 'DOWN',
        critical: true,
        note: 'لسه واقع',
        impactDegree: 'CRITICAL',
      });
    });
    const response = await submitCheck(body);
    expect(response.status).toBe(201);
    expect(response.body.faultNumbers).toHaveLength(1);

    const fault = await getFault(mainFaultId);
    expect(fault.occurrenceCount).toBe(2);
    expect(response.body.faultNumbers[0]).toBe(fault.number);
    const faultCount = await FaultReport.countDocuments({ deviceId: mainDeviceId });
    expect(faultCount).toBe(1);
    const requestCount = await MaintenanceRequest.countDocuments({ faultReportId: mainFaultId });
    expect(requestCount).toBe(1);
    expect(await faultNotificationCount(managerId, 'CHECKLIST_FAULT_CREATED')).toBe(before);
  });

  it('critical matrix: out-of-range humidity, flagged OK facility, flagged in-range reading', async () => {
    const tpl = await template('CCTV_RECEIVING');
    const facility = tpl.items.find((i) => i.kind === 'FACILITY')!;
    const body = await buildBody('CCTV_RECEIVING', YESTERDAY, 'MORNING', (b) => {
      setReading(b, 'roomHumidity', { value: 78, note: 'الرطوبة عالية', impactDegree: 'HIGH' });
      setItem(b, facility.itemKey, {
        state: 'OK',
        critical: true,
        note: 'ملاحظة حرجة رغم الحالة',
        impactDegree: 'MEDIUM',
      });
      setReading(b, 'upsChargePercent', {
        value: 95,
        critical: true,
        note: 'الشحن بينزل بسرعة',
        impactDegree: 'LOW',
      });
      b.affectedUsers = 12;
      b.actionsTakenKinds = ['LOG_REVIEW'];
    });
    const response = await submitCheck(body);
    expect(response.status).toBe(201);
    expect(response.body.faultNumbers).toHaveLength(3);

    const list = await request(app)
      .get('/api/v1/checklist/faults?areaCode=CCTV_ROOM&limit=50')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    const faults = list.body.data as Array<Record<string, unknown>>;
    const humidity = faults.find((f) => f.facilityItemKey === 'roomHumidity');
    expect(humidity?.faultType).toBe('COOLING');
    const ups = faults.find((f) => f.facilityItemKey === 'upsChargePercent');
    expect(ups?.faultType).toBe('UPS');
    const facilityFault = faults.find((f) => f.facilityItemKey === facility.itemKey);
    expect(facilityFault).toBeTruthy();
    // Engineer-entered affected users carried; downtime still null.
    expect((humidity?.impact as { affectedUsers: number }).affectedUsers).toBe(12);
    expect((humidity?.impact as { expectedDowntime: unknown }).expectedDowntime).toBeNull();
    expect((humidity?.actionsTaken as Array<{ kind: string }>).map((a) => a.kind)).toContain('LOG_REVIEW');

    // Derived-status filter works.
    const filtered = await request(app)
      .get('/api/v1/checklist/faults?derivedStatus=IN_QUEUE&limit=50')
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(filtered.body.data.length).toBeGreaterThanOrEqual(3);
    expect(filtered.body.data.every((f: { derivedStatus: string }) => f.derivedStatus === 'IN_QUEUE')).toBe(true);
  });

  it('permission matrix: technician/student get nothing, engineer cannot assess/escalate', async () => {
    for (const role of ['TECHNICIAN', 'STUDENT_EMPLOYEE']) {
      await request(app).get('/api/v1/checklist/faults').set('Authorization', bearer(role)).expect(403);
      await request(app).get(`/api/v1/checklist/faults/${mainFaultId}`).set('Authorization', bearer(role)).expect(403);
      await request(app)
        .post('/api/v1/checklist/faults')
        .set('Authorization', bearer(role))
        .send({ faultType: 'OTHER', description: 'x', occurredAt: new Date().toISOString(), impactDegree: 'LOW', areaCode: 'DATA_CENTER' })
        .expect(403);
    }
    await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/assess`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ expectedDowntime: 'LT_1H' })
      .expect(403);
    await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/escalate`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ note: 'x' })
      .expect(403);
    await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/clear-escalation`)
      .set('Authorization', bearer('ENGINEER'))
      .send({})
      .expect(403);
  });

  it('manual fault validation + open-fault confirm-append flow', async () => {
    const base = {
      deviceId: mainDeviceId,
      faultType: 'SERVER',
      description: 'عطل يدوي للاختبار',
      occurredAt: new Date(Date.now() - 3600_000).toISOString(),
      impactDegree: 'MEDIUM',
    };
    // Future occurredAt.
    const future = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send({ ...base, occurredAt: new Date(Date.now() + 3600_000).toISOString() });
    expect(future.status).toBe(400);
    expect(future.body.error.code).toBe('OCCURRED_AT_IN_FUTURE');
    // Device not in stated area.
    const wrongArea = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send({ ...base, areaCode: 'CCTV_ROOM' });
    expect(wrongArea.status).toBe(400);
    expect(wrongArea.body.error.code).toBe('DEVICE_NOT_IN_AREA');
    // Reporter fields in body rejected (strict schema).
    const reporterField = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send({ ...base, reporterName: 'Someone Else' });
    expect(reporterField.status).toBe(400);
    // Open fault exists → 409 with summary, then confirm appends.
    const conflict = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send(base);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('OPEN_FAULT_EXISTS');
    expect(conflict.body.error.details.fault.id).toBe(mainFaultId);
    const appended = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send({ ...base, confirmOccurrenceAppend: true })
      .expect(200);
    expect(appended.body.appended).toBe(true);
    expect(appended.body.fault.id).toBe(mainFaultId);
    expect(appended.body.fault.occurrenceCount).toBe(3);
  });

  it('assess + escalate + clear with priority sync and reporter notification', async () => {
    const assessed = await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/assess`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ expectedDowntime: 'H1_4', workImpact: 'MAJOR', affectedUsers: 40, impactDegree: 'CRITICAL' })
      .expect(200);
    expect(assessed.body.fault.impact.expectedDowntime).toBe('H1_4');
    expect(assessed.body.fault.impact.assessedByName).toBeTruthy();
    expect(assessed.body.fault.impact.assessedAt).toBeTruthy();
    const reqDoc = await MaintenanceRequest.findById(mainRequestId).lean();
    expect(reqDoc?.priority).toBe('CRITICAL');

    await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/escalate`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(400);
    const escalated = await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/escalate`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ note: 'العطل مأثر على الخدمة كلها' })
      .expect(200);
    expect(escalated.body.fault.derivedStatus).toBe('ESCALATED');
    expect(await faultNotificationCount(engineerId, 'CHECKLIST_FAULT_ESCALATED')).toBeGreaterThanOrEqual(1);
    await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/escalate`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({ note: 'again' })
      .expect(409);
    const cleared = await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/clear-escalation`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({})
      .expect(200);
    expect(cleared.body.fault.derivedStatus).toBe('IN_QUEUE');
    await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/clear-escalation`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({})
      .expect(409);
  });

  it('lifecycle: approve → complete (still open, appends) → engineer confirm closes → new fault links previous', async () => {
    // Escalate first so completion auto-clear is observable.
    await request(app)
      .patch(`/api/v1/checklist/faults/${mainFaultId}/escalate`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ note: 'تصعيد قبل التنفيذ' })
      .expect(200);
    const approved = await request(app)
      .patch(`/api/v1/maintenance/requests/${mainRequestId}/review`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ action: 'APPROVE', notes: 'Approved for dispatch' })
      .expect(200);
    const workOrderId = approved.body.workOrder.id as string;
    let fault = await getFault(mainFaultId);
    expect(fault.derivedStatus).toBe('ESCALATED');

    await request(app)
      .patch(`/api/v1/work-orders/${workOrderId}/assign`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({
        technicianId: technicianId.toString(),
        scheduledStart: new Date(Date.now() + 60_000).toISOString(),
        expectedCompletion: new Date(Date.now() + 3 * 3600_000).toISOString(),
      })
      .expect(200);
    await request(app)
      .patch(`/api/v1/work-orders/${workOrderId}/start`)
      .set('Authorization', bearer('TECHNICIAN'))
      .expect(200);
    await request(app)
      .patch(`/api/v1/work-orders/${workOrderId}/complete`)
      .set('Authorization', bearer('TECHNICIAN'))
      .send({ resolutionDetails: 'تم الإصلاح والاختبار.' })
      .expect(200);

    fault = await getFault(mainFaultId);
    expect(fault.derivedStatus).toBe('RESOLVED');
    expect(fault.awaitingConfirmation).toBe(true);
    expect(fault.escalation).toBeNull();

    // COMPLETED awaiting confirmation still counts open: manual confirm appends.
    const appended = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send({
        deviceId: mainDeviceId,
        faultType: 'SERVER',
        description: 'العطل رجع قبل التأكيد',
        occurredAt: new Date().toISOString(),
        impactDegree: 'HIGH',
        confirmOccurrenceAppend: true,
      })
      .expect(200);
    expect(appended.body.fault.id).toBe(mainFaultId);

    // Engineer reads + confirms own fault-origin request.
    const own = await request(app)
      .get(`/api/v1/maintenance/requests/${mainRequestId}`)
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(own.body.request.originType).toBe('CHECKLIST_FAULT');
    const confirmResponse = await request(app)
      .patch(`/api/v1/maintenance/requests/${mainRequestId}/confirm`)
      .set('Authorization', bearer('ENGINEER'))
      .send({});
    if (confirmResponse.status !== 200) {
      console.log('CONFIRM ERROR', confirmResponse.status, JSON.stringify(confirmResponse.body));
    }
    expect(confirmResponse.status).toBe(200);
    fault = await getFault(mainFaultId);
    expect(fault.derivedStatus).toBe('CLOSED');
    expect(fault.isOpen).toBe(false);
    const faultDoc = await FaultReport.findById(mainFaultId).lean();
    expect(faultDoc?.openFaultKey).toBeUndefined();

    // New critical after closure → new fault linked to previous.
    const recreated = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send({
        deviceId: mainDeviceId,
        faultType: 'SERVER',
        description: 'العطل اتكرر بعد الإغلاق',
        occurredAt: new Date().toISOString(),
        impactDegree: 'HIGH',
      })
      .expect(201);
    expect(recreated.body.appended).toBe(false);
    expect(recreated.body.fault.id).not.toBe(mainFaultId);
    expect(recreated.body.fault.previousFaultReportId).toBe(mainFaultId);
    expect(recreated.body.fault.source).toBe('MANUAL');
  });

  it('engineer boundaries: no request list/create, feedback excluded, other-fault contact stripped', async () => {
    await request(app).get('/api/v1/maintenance/requests').set('Authorization', bearer('ENGINEER')).expect(403);
    await request(app)
      .post('/api/v1/maintenance/requests')
      .set('Authorization', bearer('ENGINEER'))
      .send({ title: 'x', description: 'y', category: 'General Maintenance', priority: 'LOW', locationId: new mongoose.Types.ObjectId().toString() })
      .expect(403);
    // Feedback on a fault-origin request is refused with the exclusion code.
    const feedback = await request(app)
      .post('/api/v1/feedback')
      .set('Authorization', bearer('STUDENT_EMPLOYEE'))
      .send({ maintenanceRequestId: mainRequestId, rating: 5, comment: 'great' });
    expect(feedback.status).toBe(403);
    expect(feedback.body.error.code).toBe('FEEDBACK_EXCLUDED');
    // Own contact visible to reporter; manager sees full stamp.
    const asReporter = await getFault(mainFaultId, 'ENGINEER');
    expect(asReporter.reporter.internalPhone).toBe('0100-111-2222');
    // Another engineer sees the team fault with reporter contact keys absent.
    const asOther = await getFault(mainFaultId, 'ENGINEER2');
    expect(asOther.reporter.name).toBeTruthy();
    expect('internalPhone' in asOther.reporter).toBe(false);
    expect('email' in asOther.reporter).toBe(false);
    expect(secondEngineerId).toBeTruthy();
  });

  it('rejection releases the open key; next report creates a fresh fault', async () => {
    const created = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({
        areaCode: 'CCTV_ROOM',
        facilityItemKey: 'roomCleanliness',
        faultType: 'OTHER',
        description: 'ملاحظة نظافة حرجة',
        occurredAt: new Date().toISOString(),
        impactDegree: 'LOW',
      })
      .expect(201);
    const faultId = created.body.fault.id as string;
    const requestId = created.body.fault.maintenanceRequestId as string;
    await request(app)
      .patch(`/api/v1/maintenance/requests/${requestId}/review`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ action: 'REJECT', notes: 'ليست عطلًا' })
      .expect(200);
    const fault = await getFault(faultId);
    expect(fault.derivedStatus).toBe('CLOSED');
    expect(fault.isOpen).toBe(false);
    const recreated = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send({
        areaCode: 'CCTV_ROOM',
        facilityItemKey: 'roomCleanliness',
        faultType: 'OTHER',
        description: 'اتكررت الملاحظة',
        occurredAt: new Date().toISOString(),
        impactDegree: 'LOW',
      })
      .expect(201);
    expect(recreated.body.fault.previousFaultReportId).toBe(faultId);
  });

  it('age notification dedupes on manager board read', async () => {
    const old = await FaultReport.findOne({ openFaultKey: { $exists: true } }).sort({ createdAt: 1 }).lean();
    expect(old).toBeTruthy();
    await mongoose.connection.collection('faultreports').updateOne(
      { _id: old!._id },
      { $set: { createdAt: new Date(Date.now() - 49 * 3600_000) }, $unset: { lastAgeNotifiedAt: '' } },
    );
    const before = await faultNotificationCount(managerId, 'CHECKLIST_FAULT_AGED');
    await request(app)
      .get(`/api/v1/checklist/today?date=${TODAY}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    const afterFirst = await faultNotificationCount(managerId, 'CHECKLIST_FAULT_AGED');
    expect(afterFirst).toBeGreaterThan(before);
    await request(app)
      .get(`/api/v1/checklist/today?date=${TODAY}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(await faultNotificationCount(managerId, 'CHECKLIST_FAULT_AGED')).toBe(afterFirst);
  });

  it('dashboard request aggregates exclude fault-origin requests (T035)', async () => {
    const dashboard = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(dashboard.body.metrics.totalRequests).toBe(baselineManagerTotalRequests);
  });

  it('manual fault rate limit: 20/hour/user then 429', async () => {
    // Fresh manager-side user is not available; use admin (no manual faults yet
    // in this suite) with subject-less reports in an area.
    let lastStatus = 0;
    for (let i = 0; i < 21; i += 1) {
      const response = await request(app)
        .post('/api/v1/checklist/faults')
        .set('Authorization', bearer('SUPER_ADMIN'))
        .send({
          areaCode: 'CCTV_ROOM',
          faultType: 'OTHER',
          description: `بلاغ حد المعدل ${i}`,
          occurredAt: new Date().toISOString(),
          impactDegree: 'LOW',
        });
      lastStatus = response.status;
      if (i < 20) expect(response.status).toBe(201);
    }
    expect(lastStatus).toBe(429);
  });

  it('persistent fault over two weeks stays one ticket with occurrences (T038)', async () => {
    const tpl = await template('DC_RECEIVING');
    const deviceItem = tpl.items.filter((i) => i.kind === 'DEVICE')[1] ?? tpl.items.find((i) => i.kind === 'DEVICE')!;
    const created = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER'))
      .send({
        deviceId: deviceItem.deviceId,
        faultType: 'OTHER',
        description: 'عطل مستمر للاختبار',
        occurredAt: new Date(Date.now() - 14 * 24 * 3600_000).toISOString(),
        impactDegree: 'MEDIUM',
      })
      .expect(201);
    const faultId = created.body.fault.id as string;
    for (let day = 13; day >= 0; day -= 1) {
      const response = await request(app)
        .post('/api/v1/checklist/faults')
        .set('Authorization', bearer('ENGINEER'))
        .send({
          deviceId: deviceItem.deviceId,
          faultType: 'OTHER',
          description: `لسه العطل موجود يوم ${day}`,
          occurredAt: new Date(Date.now() - day * 24 * 3600_000).toISOString(),
          impactDegree: 'MEDIUM',
          confirmOccurrenceAppend: true,
        });
      expect(response.status).toBe(200);
      expect(response.body.fault.id).toBe(faultId);
    }
    const fault = await getFault(faultId);
    expect(fault.occurrenceCount).toBe(15);
    const tickets = await MaintenanceRequest.countDocuments({ faultReportId: faultId });
    expect(tickets).toBe(1);
  });

  it('occurrence concurrency: two slots same device concurrently produce one fault', async () => {
    const tpl = await template('DC_RECEIVING');
    const deviceItem = tpl.items.filter((i) => i.kind === 'DEVICE')[2] ?? tpl.items.find((i) => i.kind === 'DEVICE')!;
    const mk = (shift: string) =>
      buildBody('DC_RECEIVING', TODAY, shift, (b) => {
        setItem(b, deviceItem.itemKey, {
          state: 'DOWN',
          critical: true,
          note: 'عطل متزامن',
          impactDegree: 'HIGH',
          ...(b.itemResults.find((r) => r.itemKey === deviceItem.itemKey)?.downCount !== undefined
            ? { downCount: 1 }
            : {}),
        });
      });
    const [morning, evening] = await Promise.all([mk('MORNING'), mk('EVENING')]);
    const [r1, r2] = await Promise.all([submitCheck(morning), submitCheck(evening)]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    expect(r1.body.faultNumbers[0]).toBe(r2.body.faultNumbers[0]);
    const faults = await FaultReport.find({ deviceId: deviceItem.deviceId }).lean();
    expect(faults).toHaveLength(1);
    expect(faults[0].occurrences).toHaveLength(2);
  });

  it('engineer reopen own completed fault request, manager closes reopened', async () => {
    const tpl = await template('CCTV_RECEIVING');
    const deviceItem = tpl.items.filter((i) => i.kind === 'DEVICE')[1] ?? tpl.items.find((i) => i.kind === 'DEVICE')!;
    const created = await request(app)
      .post('/api/v1/checklist/faults')
      .set('Authorization', bearer('ENGINEER2'))
      .send({
        deviceId: deviceItem.deviceId,
        faultType: 'OTHER',
        description: 'عطل لإعادة الفتح',
        occurredAt: new Date().toISOString(),
        impactDegree: 'MEDIUM',
      })
      .expect(201);
    const faultId = created.body.fault.id as string;
    const requestId = created.body.fault.maintenanceRequestId as string;
    const approved = await request(app)
      .patch(`/api/v1/maintenance/requests/${requestId}/review`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ action: 'APPROVE', notes: 'ok' })
      .expect(200);
    const workOrderId = approved.body.workOrder.id as string;
    await request(app)
      .patch(`/api/v1/work-orders/${workOrderId}/assign`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({
        technicianId: technicianId.toString(),
        scheduledStart: new Date(Date.now() + 60_000).toISOString(),
        expectedCompletion: new Date(Date.now() + 3 * 3600_000).toISOString(),
      })
      .expect(200);
    await request(app).patch(`/api/v1/work-orders/${workOrderId}/start`).set('Authorization', bearer('TECHNICIAN')).expect(200);
    await request(app)
      .patch(`/api/v1/work-orders/${workOrderId}/complete`)
      .set('Authorization', bearer('TECHNICIAN'))
      .send({ resolutionDetails: 'تم الإصلاح والاختبار بنجاح' })
      .expect(200);
    // Another engineer cannot reopen it.
    await request(app)
      .patch(`/api/v1/maintenance/requests/${requestId}/reopen`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ reason: 'مش بتاعي' })
      .expect(403);
    await request(app)
      .patch(`/api/v1/maintenance/requests/${requestId}/reopen`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({ reason: 'العطل لسه موجود' })
      .expect(200);
    const fault = await getFault(faultId);
    expect(fault.derivedStatus).toBe('IN_PROGRESS');
    expect(fault.isOpen).toBe(true);
    await request(app)
      .patch(`/api/v1/maintenance/requests/${requestId}/confirm`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(200);
    const closed = await getFault(faultId);
    expect(closed.derivedStatus).toBe('CLOSED');
    expect(closed.isOpen).toBe(false);
  });
});
