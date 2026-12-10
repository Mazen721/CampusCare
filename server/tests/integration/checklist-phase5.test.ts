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
    idempotencyKey: `phase5-${code}-${serviceDate}-${shift}-${Math.random().toString(36).slice(2, 10)}`,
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

let engineerId: mongoose.Types.ObjectId;
let managerId: mongoose.Types.ObjectId;
let adminId: mongoose.Types.ObjectId;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-checklist-phase5');
  process.env.JWT_SECRET = 'phase5-test-secret-0123456789abcdef';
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
  engineerId = (await User.findOne({ role: 'ENGINEER' }).lean())!._id;
  managerId = (await User.findOne({ role: 'MAINTENANCE_MANAGER' }).lean())!._id;
  adminId = (await User.findOne({ role: 'SUPER_ADMIN' }).lean())!._id;
}, 240_000);

afterAll(async () => {
  await mongoose.disconnect();
  await replSet.stop();
});

async function board(date: string, role = 'MAINTENANCE_MANAGER') {
  const response = await request(app)
    .get(`/api/v1/checklist/today?date=${date}`)
    .set('Authorization', bearer(role))
    .expect(200);
  return response.body;
}

function slotOf(boardBody: { slots: Array<Record<string, unknown>> }, templateCode: string, shift: string) {
  return boardBody.slots.find(
    (slot) => slot.templateCode === templateCode && slot.shift === shift,
  ) as Record<string, unknown>;
}

describe('003 phase 5 exceptions', () => {
  let criticalSubmissionId = '';
  let criticalFaultId = '';
  let criticalDeviceKey = '';
  let okSubmissionId = '';
  let okDeviceKey = '';
  let emergencySubmissionId = '';

  it('excused slot: board state, submission refusal, un-excuse, excuse-after-done refused', async () => {
    const excuseBody = {
      areaCode: 'CCTV_ROOM',
      templateCode: 'CCTV_RECEIVING',
      serviceDate: YESTERDAY,
      shift: 'MORNING',
      reason: 'لا يوجد مهندس مناوب',
    };
    // Engineer cannot excuse (FR-048).
    await request(app)
      .post('/api/v1/checklist/slots/excuse')
      .set('Authorization', bearer('ENGINEER'))
      .send(excuseBody)
      .expect(403);
    // Reason is mandatory.
    await request(app)
      .post('/api/v1/checklist/slots/excuse')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ ...excuseBody, reason: '  ' })
      .expect(400);
    const excused = await request(app)
      .post('/api/v1/checklist/slots/excuse')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send(excuseBody)
      .expect(201);
    expect(excused.body.slot.reason).toBe('لا يوجد مهندس مناوب');

    const boardBody = await board(YESTERDAY);
    const slot = slotOf(boardBody, 'CCTV_RECEIVING', 'MORNING');
    expect(slot.state).toBe('EXCUSED');
    expect(boardBody.summary.excused).toBe(1);
    // Denominator excludes excused: expected counts it, done does not.
    expect(boardBody.summary.done).toBe(0);

    // Submission on an excused slot is refused 409 SLOT_EXCUSED.
    const body = await buildBody('CCTV_RECEIVING', YESTERDAY, 'MORNING');
    const refused = await submitCheck(body);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('SLOT_EXCUSED');

    // Double excuse refused; un-excuse before cutoff restores the slot.
    await request(app)
      .post('/api/v1/checklist/slots/excuse')
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send(excuseBody)
      .expect(409);
    await request(app)
      .post('/api/v1/checklist/slots/unexcuse')
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({ ...excuseBody, reason: 'المهندس وصل' })
      .expect(200);
    const submitted = await submitCheck(body);
    expect(submitted.status).toBe(201);
    okSubmissionId = submitted.body.submission.id;
    const tpl = await template('CCTV_RECEIVING');
    okDeviceKey = tpl.items.find((i) => i.kind === 'DEVICE')!.itemKey;

    // Excuse after submission is refused.
    const afterDone = await request(app)
      .post('/api/v1/checklist/slots/excuse')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send(excuseBody);
    expect(afterDone.status).toBe(409);
    expect(afterDone.body.error.code).toBe('SLOT_ALREADY_DONE');
  });

  it('critical check creates fault; emergency check appends occurrence and stamps manager', async () => {
    const tpl = await template('DC_RECEIVING');
    const deviceItem = tpl.items.find((i) => i.kind === 'DEVICE')!;
    criticalDeviceKey = deviceItem.itemKey;
    const body = await buildBody('DC_RECEIVING', YESTERDAY, 'MORNING', (b) => {
      setItem(b, deviceItem.itemKey, {
        state: 'DOWN',
        critical: true,
        note: 'الجهاز لا يستجيب',
        impactDegree: 'HIGH',
      });
    });
    const submitted = await submitCheck(body);
    expect(submitted.status).toBe(201);
    criticalSubmissionId = submitted.body.submission.id;
    const row = submitted.body.submission.itemResults.find(
      (r: { itemKey: string }) => r.itemKey === deviceItem.itemKey,
    );
    criticalFaultId = row.faultReportId;
    expect(criticalFaultId).toBeTruthy();

    // Emergency: admin always refused, engineer refused, reason required.
    const emergencyBody = await buildBody('DC_RECEIVING', YESTERDAY, 'EVENING', (b) => {
      setItem(b, deviceItem.itemKey, {
        state: 'DOWN',
        critical: true,
        note: 'لسه واقع',
        impactDegree: 'HIGH',
      });
    });
    await request(app)
      .post('/api/v1/checklist/submissions/emergency')
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({ ...emergencyBody, emergencyReason: 'طارئ' })
      .expect(403);
    await request(app)
      .post('/api/v1/checklist/submissions/emergency')
      .set('Authorization', bearer('ENGINEER'))
      .send({ ...emergencyBody, emergencyReason: 'طارئ' })
      .expect(403);
    await request(app)
      .post('/api/v1/checklist/submissions/emergency')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ ...emergencyBody, emergencyReason: '' })
      .expect(400);

    const before = await faultNotificationCount(adminId, 'CHECKLIST_EMERGENCY_CHECK');
    const emergency = await request(app)
      .post('/api/v1/checklist/submissions/emergency')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ ...emergencyBody, emergencyReason: 'المهندس في إجازة مفاجئة' })
      .expect(201);
    emergencySubmissionId = emergency.body.submission.id;
    expect(emergency.body.submission.emergency).toBe(true);
    expect(emergency.body.submission.performerRole).toBe('MAINTENANCE_MANAGER');
    expect(emergency.body.submission.emergencyReason).toContain('إجازة');
    const after = await faultNotificationCount(adminId, 'CHECKLIST_EMERGENCY_CHECK');
    expect(after).toBe(before + 1);

    // Repeat critical appended an occurrence to the same fault (FR-047).
    const fault = await getFault(criticalFaultId);
    expect(fault.occurrenceCount).toBe(2);
    expect(fault.isOpen).toBe(true);

    const boardBody = await board(YESTERDAY);
    const slot = slotOf(boardBody, 'DC_RECEIVING', 'EVENING');
    expect(slot.state).toBe('DONE');
    expect(slot.emergency).toBe(true);
  });

  it('manager correction on own emergency: decider != requester, occurrence annotated not auto-closed', async () => {
    const created = await request(app)
      .post(`/api/v1/checklist/submissions/${emergencySubmissionId}/corrections`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({
        reason: 'الجهاز كان شغال واتسجل غلط',
        changes: [
          { fieldPath: `item:${criticalDeviceKey}.state`, proposedValue: 'OK' },
          { fieldPath: `item:${criticalDeviceKey}.critical`, proposedValue: false },
          { fieldPath: `item:${criticalDeviceKey}.note`, proposedValue: null },
          { fieldPath: `item:${criticalDeviceKey}.impactDegree`, proposedValue: null },
        ],
      })
      .expect(201);
    const correctionId = created.body.correction.id;

    // The requesting manager cannot decide his own correction.
    await request(app)
      .patch(`/api/v1/checklist/corrections/${correctionId}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(403);

    const approved = await request(app)
      .patch(`/api/v1/checklist/corrections/${correctionId}/approve`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({})
      .expect(200);
    expect(approved.body.correction.status).toBe('APPROVED');
    expect(approved.body.correction.effects.autoClosedFaultIds).toHaveLength(0);
    expect(approved.body.correction.effects.annotatedFaultIds).toContain(criticalFaultId);

    // Fault stays open (creating finding still stands), annotated.
    const fault = await getFault(criticalFaultId);
    expect(fault.isOpen).toBe(true);
    expect(fault.derivedStatus).not.toBe('CREATED_IN_ERROR');
    expect(fault.occurrenceCount).toBe(3);

    // Overlay visible on the emergency check detail.
    const detail = await request(app)
      .get(`/api/v1/checklist/submissions/${emergencySubmissionId}`)
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    const row = detail.body.submission.itemResults.find(
      (r: { itemKey: string }) => r.itemKey === criticalDeviceKey,
    );
    expect(row.state).toBe('OK');
    expect(detail.body.submission.criticalCount).toBe(0);
    // Engineer sees correction applied without originals (FR-048).
    expect(detail.body.submission.corrections.length).toBeGreaterThan(0);
    expect(detail.body.submission.corrections[0].originalValue).toBeUndefined();
  });

  it('correction removing the creating critical auto-closes ticket created-in-error', async () => {
    const created = await request(app)
      .post(`/api/v1/checklist/submissions/${criticalSubmissionId}/corrections`)
      .set('Authorization', bearer('ENGINEER'))
      .send({
        reason: 'قراءة خاطئة، الجهاز يعمل',
        changes: [
          { fieldPath: `item:${criticalDeviceKey}.state`, proposedValue: 'OK' },
          { fieldPath: `item:${criticalDeviceKey}.critical`, proposedValue: false },
          { fieldPath: `item:${criticalDeviceKey}.note`, proposedValue: null },
          { fieldPath: `item:${criticalDeviceKey}.impactDegree`, proposedValue: null },
        ],
      })
      .expect(201);
    const correctionId = created.body.correction.id;

    // Queue is manager/admin only.
    await request(app)
      .get('/api/v1/checklist/corrections?status=PENDING')
      .set('Authorization', bearer('ENGINEER'))
      .expect(403);
    const queue = await request(app)
      .get('/api/v1/checklist/corrections?status=PENDING')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(queue.body.data.some((c: { id: string }) => c.id === correctionId)).toBe(true);

    const approved = await request(app)
      .patch(`/api/v1/checklist/corrections/${correctionId}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(200);
    expect(approved.body.correction.effects.autoClosedFaultIds).toContain(criticalFaultId);
    expect(approved.body.submission.overallState).toBe('OK');
    expect(approved.body.submission.criticalCount).toBe(0);
    // Manager sees originals in the overlay trail.
    const overlay = approved.body.submission.corrections.find(
      (c: { fieldPath: string }) => c.fieldPath.endsWith('.state'),
    );
    expect(overlay.originalValue).toBe('DOWN');
    expect(overlay.correctedValue).toBe('OK');

    const fault = await getFault(criticalFaultId);
    expect(fault.derivedStatus).toBe('CREATED_IN_ERROR');
    expect(fault.isOpen).toBe(false);
    expect(fault.request.status).toBe('CLOSED');

    // Deciding twice is refused.
    await request(app)
      .patch(`/api/v1/checklist/corrections/${correctionId}/approve`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({})
      .expect(409);
  });

  it('correction introducing a new critical raises a CORRECTION fault; reject keeps original', async () => {
    const created = await request(app)
      .post(`/api/v1/checklist/submissions/${okSubmissionId}/corrections`)
      .set('Authorization', bearer('ENGINEER'))
      .send({
        reason: 'الجهاز كان واقع فعلًا',
        changes: [
          { fieldPath: `item:${okDeviceKey}.state`, proposedValue: 'DOWN' },
          { fieldPath: `item:${okDeviceKey}.critical`, proposedValue: true },
          { fieldPath: `item:${okDeviceKey}.note`, proposedValue: 'لا يستجيب' },
          { fieldPath: `item:${okDeviceKey}.impactDegree`, proposedValue: 'MEDIUM' },
        ],
      })
      .expect(201);
    const approved = await request(app)
      .patch(`/api/v1/checklist/corrections/${created.body.correction.id}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(200);
    expect(approved.body.correction.effects.createdFaultIds).toHaveLength(1);
    const fault = await getFault(approved.body.correction.effects.createdFaultIds[0]);
    expect(fault.source).toBe('CORRECTION');
    expect(fault.derivedStatus).toBe('IN_QUEUE');

    // Reject path: reason mandatory, original stands.
    const second = await request(app)
      .post(`/api/v1/checklist/submissions/${okSubmissionId}/corrections`)
      .set('Authorization', bearer('ENGINEER'))
      .send({
        reason: 'تعديل ملاحظة',
        changes: [
          { fieldPath: `item:${okDeviceKey}.note`, proposedValue: 'ملاحظة أخرى' },
        ],
      })
      .expect(201);
    await request(app)
      .patch(`/api/v1/checklist/corrections/${second.body.correction.id}/reject`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(400);
    const rejected = await request(app)
      .patch(`/api/v1/checklist/corrections/${second.body.correction.id}/reject`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ reason: 'الملاحظة الأصلية صحيحة' })
      .expect(200);
    expect(rejected.body.correction.status).toBe('REJECTED');
    const detail = await request(app)
      .get(`/api/v1/checklist/submissions/${okSubmissionId}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    const row = detail.body.submission.itemResults.find(
      (r: { itemKey: string }) => r.itemKey === okDeviceKey,
    );
    expect(row.note).toBe('لا يستجيب');
  });

  it('amendment raises linked fault + report annotation, stripped for engineers', async () => {
    const detail = await request(app)
      .get(`/api/v1/checklist/submissions/${okSubmissionId}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    const deviceRow = detail.body.submission.itemResults.filter(
      (r: { deviceId: string | null }) => r.deviceId,
    )[1];
    await request(app)
      .post(`/api/v1/checklist/submissions/${okSubmissionId}/amendments`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ text: 'محاولة مهندس' })
      .expect(403);
    const amended = await request(app)
      .post(`/api/v1/checklist/submissions/${okSubmissionId}/amendments`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({
        text: 'تمت مراجعة القائمة مع المهندس المناوب',
        reportAnnotation: { text: 'يوم استثنائي بسبب انقطاع كهرباء', appliesTo: 'DAILY' },
      })
      .expect(201);
    const amendment = amended.body.submission.amendments.at(-1);
    expect(amendment.reportAnnotation.periodKey).toBe(YESTERDAY);
    expect(amendment.reportAnnotation.appliesTo).toBe('DAILY');

    const withFault = await request(app)
      .post(`/api/v1/checklist/submissions/${okSubmissionId}/amendments`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({
        text: 'لوحظ عطل إضافي أثناء المراجعة',
        raiseFault: {
          description: 'صوت غير طبيعي من الجهاز',
          impactDegree: 'LOW',
          deviceId: deviceRow.deviceId,
        },
      })
      .expect(201);
    const raisedId = withFault.body.submission.amendments.at(-1).raisedFaultReportId;
    expect(raisedId).toBeTruthy();
    const fault = await getFault(raisedId);
    expect(fault.source).toBe('AMENDMENT');

    const engineerView = await request(app)
      .get(`/api/v1/checklist/submissions/${okSubmissionId}`)
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(engineerView.body.submission.amendments).toBeUndefined();
  });

  it('void-and-replace frees the slot; past-cutoff replacement carries voidExceptionOf', async () => {
    const body = await buildBody('CCTV_RECEIVING', YESTERDAY, 'EVENING');
    const submitted = await submitCheck(body);
    expect(submitted.status).toBe(201);
    const submissionId = submitted.body.submission.id;

    await request(app)
      .post(`/api/v1/checklist/submissions/${submissionId}/void`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ reason: 'غلط' })
      .expect(403);
    const voided = await request(app)
      .post(`/api/v1/checklist/submissions/${submissionId}/void`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ reason: 'اتسجلت على وردية غلط' })
      .expect(200);
    expect(voided.body.submission.voided.reason).toContain('وردية');

    const boardBody = await board(YESTERDAY);
    expect(slotOf(boardBody, 'CCTV_RECEIVING', 'EVENING').state).toBe('MISSED');

    // Replacement within cutoff succeeds.
    const replacement = await submitCheck(
      await buildBody('CCTV_RECEIVING', YESTERDAY, 'EVENING'),
    );
    expect(replacement.status).toBe(201);
    const replacementId = replacement.body.submission.id;

    // Move both records past the cutoff in the DB, void the replacement,
    // then a further replacement is the single FR-044 exception.
    const pastDate = addServiceDays(TODAY, -4);
    await mongoose.connection
      .collection('checklistsubmissions')
      .updateMany(
        { _id: { $in: [new mongoose.Types.ObjectId(submissionId), new mongoose.Types.ObjectId(replacementId)] } },
        { $set: { serviceDate: pastDate } },
      );
    await request(app)
      .post(`/api/v1/checklist/submissions/${replacementId}/void`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({ reason: 'إلغاء متأخر بعد المراجعة' })
      .expect(200);
    const exceptionBody = await buildBody('CCTV_RECEIVING', pastDate, 'EVENING');
    const exception = await submitCheck(exceptionBody);
    expect(exception.status).toBe(201);
    expect(exception.body.submission.voidExceptionOf).toBe(replacementId);
    expect(exception.body.submission.voidReplacement).toBe(true);
  });

  it('overdue strip, acknowledgement persistence, dashboard badge count', async () => {
    const boardBody = await board(TODAY);
    expect(boardBody.overdue).toBeTruthy();
    expect(boardBody.overdue.count).toBeGreaterThan(0);
    const first = boardBody.overdue.slots[0];

    const engineerBoard = await board(TODAY, 'ENGINEER');
    expect(engineerBoard.overdue).toBeNull();

    const dashboard = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(dashboard.body.checklist.overduePreviousDays).toBe(boardBody.overdue.count);

    const acked = await request(app)
      .post('/api/v1/checklist/overdue/acknowledge')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({
        areaCode: first.areaCode,
        templateCode: first.templateCode,
        serviceDate: first.serviceDate,
        shift: first.shift,
      })
      .expect(200);
    expect(acked.body.acknowledged).toBe(1);
    expect(acked.body.overdue.count).toBe(boardBody.overdue.count - 1);

    // Acknowledging the same slot again is refused; engineer cannot ack.
    await request(app)
      .post('/api/v1/checklist/overdue/acknowledge')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({
        areaCode: first.areaCode,
        templateCode: first.templateCode,
        serviceDate: first.serviceDate,
        shift: first.shift,
      })
      .expect(409);
    await request(app)
      .post('/api/v1/checklist/overdue/acknowledge')
      .set('Authorization', bearer('ENGINEER'))
      .send({ date: first.serviceDate })
      .expect(403);

    // Per-day acknowledgement clears the rest of that date.
    const dayAck = await request(app)
      .post('/api/v1/checklist/overdue/acknowledge')
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({ date: first.serviceDate })
      .expect(200);
    expect(dayAck.body.acknowledged).toBeGreaterThan(0);
    const after = await board(TODAY);
    expect(
      after.overdue.slots.some(
        (slot: { serviceDate: string }) => slot.serviceDate === first.serviceDate,
      ),
    ).toBe(false);
  });

  it('permission matrix: technician/student have no phase-5 access', async () => {
    for (const role of ['TECHNICIAN', 'STUDENT_EMPLOYEE']) {
      await request(app)
        .post('/api/v1/checklist/slots/excuse')
        .set('Authorization', bearer(role))
        .send({
          areaCode: 'DATA_CENTER',
          templateCode: 'DC_RECEIVING',
          serviceDate: TODAY,
          shift: 'MORNING',
          reason: 'x',
        })
        .expect(403);
      await request(app)
        .get('/api/v1/checklist/corrections')
        .set('Authorization', bearer(role))
        .expect(403);
      await request(app)
        .post('/api/v1/checklist/overdue/acknowledge')
        .set('Authorization', bearer(role))
        .send({ date: YESTERDAY })
        .expect(403);
      await request(app)
        .post(`/api/v1/checklist/submissions/${okSubmissionId}/void`)
        .set('Authorization', bearer(role))
        .send({ reason: 'x' })
        .expect(403);
      await request(app)
        .post(`/api/v1/checklist/submissions/${okSubmissionId}/amendments`)
        .set('Authorization', bearer(role))
        .send({ text: 'x' })
        .expect(403);
    }
    expect(engineerId).toBeTruthy();
    expect(managerId).toBeTruthy();
  });
});
