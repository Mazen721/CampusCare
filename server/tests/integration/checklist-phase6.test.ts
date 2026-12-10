import type { Express } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addServiceDays, cairoDateString } from '../../src/shared/utils/cairoTime';

// Spec 003 Phase 6 (T048–T052): handover minutes — mandatory approval,
// separation of duties, receiver acceptance / external-paper marker,
// approval-time device snapshot, rejection clone, immutability, KPI rules.

let replSet: MongoMemoryReplSet;
let app: Express;
const tokens = new Map<string, string>();
/* eslint-disable @typescript-eslint/no-explicit-any */
let Notification: any;
let ActivityLog: any;
let User: any;
/* eslint-enable @typescript-eslint/no-explicit-any */

const TODAY = cairoDateString();
const YESTERDAY = addServiceDays(TODAY, -1);
const WEEK_AGO = addServiceDays(TODAY, -7);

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

async function createUserAndLogin(
  name: string,
  nameAr: string,
  email: string,
  role: string,
): Promise<{ id: string; token: string }> {
  const created = await request(app)
    .post('/api/v1/users')
    .set('Authorization', bearer('SUPER_ADMIN'))
    .send({ name, nameAr, email, password: 'Phase6Pass123', role })
    .expect(201);
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'Phase6Pass123' })
    .expect(200);
  return { id: created.body.user.id as string, token: login.body.token as string };
}

interface Reference {
  handover: {
    maintenanceTasks: Record<string, Array<{ key: string }>>;
    operationalChecks: Record<string, Array<{ key: string }>>;
    kpis: Array<{ kpiKey: string }>;
  };
}

let reference: Reference;
const userIds = new Map<string, string>();

async function devices(areaCode: string) {
  const response = await request(app)
    .get(`/api/v1/checklist/devices?areaCode=${areaCode}&includeInactive=true&limit=100`)
    .set('Authorization', bearer('MAINTENANCE_MANAGER'))
    .expect(200);
  return response.body.data as Array<{
    id: string;
    name: string;
    isActive: boolean;
  }>;
}

type HandoverBody = Record<string, unknown>;

async function buildBody(
  areaCode: 'DATA_CENTER' | 'CCTV_ROOM',
  handingOver: Record<string, unknown>,
  receiving: Record<string, unknown>,
  mutate?: (body: HandoverBody) => void,
): Promise<HandoverBody> {
  const areaDevices = (await devices(areaCode)).filter((d) => d.isActive);
  const body: HandoverBody = {
    areaCode,
    issueDate: TODAY,
    issuingParty: 'إدارة التحول الرقمي',
    assignmentReference: 'تكليف رقم 12',
    handoverDate: YESTERDAY,
    receivingDate: TODAY,
    department: 'مركز التحول الرقمي',
    handingOver,
    receiving,
    recordType: 'نقل عهدة',
    purpose: 'نقل عهدة المنطقة إلى الطرف المستلم',
    areaState: 'OK',
    generalNotes: 'تم الجرد بحضور الطرفين',
    deviceConditions: areaDevices.map((device) => ({
      deviceId: device.id,
      condition: 'OK',
    })),
    maintenanceTasks: reference.handover.maintenanceTasks[areaCode]!.map(
      (task) => ({ taskKey: task.key, done: true }),
    ),
    operationalChecks: reference.handover.operationalChecks[areaCode]!.map(
      (check) => ({ checkKey: check.key, state: 'OK' }),
    ),
    kpis: [
      { kpiKey: 'uptimePercent', value: 99.95 },
      { kpiKey: 'roomTemperature', value: 22.5 },
      { kpiKey: 'networkLatencyMs', value: 3 },
    ],
    kpiSourceNote: 'تقارير نظام المراقبة الداخلي',
    kpiPeriodStart: WEEK_AGO,
    kpiPeriodEnd: TODAY,
    undertakings: 'الحفاظ على العهدة وإبلاغ الإدارة بأي عطل',
    notesRecommendations: 'متابعة أسبوعية لحالة الأجهزة',
  };
  mutate?.(body);
  return body;
}

function create(body: HandoverBody, key = 'ENGINEER') {
  return request(app)
    .post('/api/v1/checklist/handovers')
    .set('Authorization', bearer(key))
    .send(body);
}

async function getHandover(id: string, key = 'MAINTENANCE_MANAGER') {
  const response = await request(app)
    .get(`/api/v1/checklist/handovers/${id}`)
    .set('Authorization', bearer(key))
    .expect(200);
  return response.body.handover;
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-checklist-phase6');
  process.env.JWT_SECRET = 'phase6-test-secret-0123456789abcdef';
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
  const { bootstrapChecklist } = await import(
    '../../src/modules/checklist/bootstrap'
  );
  ({ Notification } = await import('../../src/shared/models/Notification.model'));
  ({ ActivityLog } = await import('../../src/shared/models/ActivityLog.model'));
  ({ User } = await import('../../src/modules/auth/user.model'));
  await seedDatabase({ silent: true });
  await bootstrapChecklist();

  for (const role of [
    'SUPER_ADMIN',
    'MAINTENANCE_MANAGER',
    'ENGINEER',
    'TECHNICIAN',
    'STUDENT_EMPLOYEE',
  ]) {
    tokens.set(role, await demoLogin(role));
    const user = await User.findOne({ role }).lean();
    userIds.set(role, user._id.toString());
  }
  const engineer2 = await createUserAndLogin(
    'Phase Six Engineer Two',
    'مهندس المرحلة السادسة الثاني',
    'phase6.engineer2@mansnu.edu.eg',
    'ENGINEER',
  );
  tokens.set('ENGINEER2', engineer2.token);
  userIds.set('ENGINEER2', engineer2.id);
  const manager2 = await createUserAndLogin(
    'Phase Six Manager Two',
    'مدير المرحلة السادسة الثاني',
    'phase6.manager2@mansnu.edu.eg',
    'MAINTENANCE_MANAGER',
  );
  tokens.set('MANAGER2', manager2.token);
  userIds.set('MANAGER2', manager2.id);

  const ref = await request(app)
    .get('/api/v1/checklist/reference')
    .set('Authorization', bearer('ENGINEER'))
    .expect(200);
  reference = ref.body as Reference;
}, 240_000);

afterAll(async () => {
  await mongoose.disconnect();
  await replSet.stop();
});

describe('003 phase 6 handover minutes', () => {
  it('reference pins 9 tasks, 9 operational checks per area and 3 KPIs', () => {
    expect(reference.handover.maintenanceTasks.CCTV_ROOM).toHaveLength(9);
    expect(reference.handover.maintenanceTasks.DATA_CENTER).toHaveLength(9);
    expect(reference.handover.operationalChecks.CCTV_ROOM).toHaveLength(9);
    expect(reference.handover.operationalChecks.DATA_CENTER).toHaveLength(9);
    expect(reference.handover.kpis.map((kpi) => kpi.kpiKey)).toEqual([
      'uptimePercent',
      'roomTemperature',
      'networkLatencyMs',
    ]);
  });

  it('acceptance is required, then approval freezes an immutable record', async () => {
    const body = await buildBody(
      'CCTV_ROOM',
      { userId: userIds.get('ENGINEER') },
      { userId: userIds.get('ENGINEER2'), acceptanceMode: 'ACCOUNT' },
    );
    // Admin never creates; technician/student have no access (FR-048).
    await create(body, 'SUPER_ADMIN').expect(403);
    await create(body, 'TECHNICIAN').expect(403);
    await request(app)
      .get('/api/v1/checklist/handovers')
      .set('Authorization', bearer('STUDENT_EMPLOYEE'))
      .expect(403);

    const created = await create(body).expect(201);
    const handover = created.body.handover;
    expect(handover.number).toMatch(/^HND-\d+$/);
    expect(handover.status).toBe('PENDING_APPROVAL');
    expect(handover.pendingApproval).toBe(true);
    expect(handover.approvalBlockers).toContain('RECEIVER_ACCEPTANCE_REQUIRED');
    expect(handover.deviceConditions).toHaveLength(7);
    expect(handover.maintenanceTasks).toHaveLength(9);
    expect(handover.operationalChecks).toHaveLength(9);
    expect(handover.kpis).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kpiKey: 'uptimePercent',
          attained: true,
          selfReported: true,
        }),
        expect.objectContaining({ kpiKey: 'networkLatencyMs', attained: true }),
      ]),
    );
    // Approvers + receiver were notified.
    expect(
      await Notification.countDocuments({
        userId: userIds.get('MAINTENANCE_MANAGER'),
        type: 'HANDOVER_PENDING_APPROVAL',
      }),
    ).toBeGreaterThanOrEqual(1);
    expect(
      await Notification.countDocuments({
        userId: userIds.get('ENGINEER2'),
        type: 'HANDOVER_PENDING_APPROVAL',
      }),
    ).toBeGreaterThanOrEqual(1);

    // Engineer cannot approve (route gate); manager cannot approve before
    // receiver acceptance; the wrong account cannot accept.
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/approve`)
      .set('Authorization', bearer('ENGINEER'))
      .send({})
      .expect(403);
    const early = await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(409);
    expect(early.body.error.code).toBe('HANDOVER_ACCEPTANCE_REQUIRED');
    await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/accept`)
      .set('Authorization', bearer('ENGINEER'))
      .send({})
      .expect(403);

    const accepted = await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/accept`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({})
      .expect(200);
    expect(accepted.body.handover.receiving.acceptance.acceptedAt).toBeTruthy();
    expect(accepted.body.handover.approvalBlockers).toEqual([]);

    const approved = await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(200);
    expect(approved.body.handover.status).toBe('APPROVED');
    expect(approved.body.handover.approval.decision).toBe('APPROVED');
    expect(approved.body.handover.approval.approverId).toBe(
      userIds.get('MAINTENANCE_MANAGER'),
    );

    // Immutable: edit / withdraw / re-approve / reject all refused.
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ generalNotes: 'تعديل بعد الاعتماد' })
      .expect(409);
    await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/withdraw`)
      .set('Authorization', bearer('ENGINEER'))
      .send({})
      .expect(409);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/approve`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({})
      .expect(409);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/reject`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({ reason: 'متأخر' })
      .expect(409);

    // Amendment note appends (manager/admin) and is stripped for engineers.
    await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/amendments`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ text: 'ملاحظة مهندس' })
      .expect(403);
    const amended = await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/amendments`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({ text: 'تمت مراجعة العهدة بعد الاعتماد' })
      .expect(201);
    expect(amended.body.handover.amendments).toHaveLength(1);
    const engineerView = await getHandover(handover.id, 'ENGINEER');
    expect('amendments' in engineerView).toBe(false);
    const managerView = await getHandover(handover.id, 'MAINTENANCE_MANAGER');
    expect(managerView.amendments).toHaveLength(1);

    // Audit trail covers create / accept / approve / amend.
    const actions = await ActivityLog.find({
      entityType: 'HandoverRecord',
      entityId: handover.id,
    })
      .select('action')
      .lean();
    expect(actions.map((entry: { action: string }) => entry.action)).toEqual(
      expect.arrayContaining([
        'CHECKLIST_HANDOVER_CREATED',
        'CHECKLIST_HANDOVER_ACCEPTED',
        'CHECKLIST_HANDOVER_APPROVED',
        'CHECKLIST_HANDOVER_AMENDED',
      ]),
    );
  });

  it('separation of duties: approver is neither creator nor either party', async () => {
    // Manager creates + hands over: cannot approve own record; admin can.
    const managerCreated = await create(
      await buildBody(
        'DATA_CENTER',
        { userId: userIds.get('MAINTENANCE_MANAGER') },
        { userId: userIds.get('ENGINEER2'), acceptanceMode: 'ACCOUNT' },
      ),
      'MAINTENANCE_MANAGER',
    ).expect(201);
    const first = managerCreated.body.handover;
    await request(app)
      .post(`/api/v1/checklist/handovers/${first.id}/accept`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({})
      .expect(200);
    const ownApproval = await request(app)
      .patch(`/api/v1/checklist/handovers/${first.id}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(403);
    expect(ownApproval.body.error.code).toBe('HANDOVER_SEPARATION_OF_DUTIES');
    await request(app)
      .patch(`/api/v1/checklist/handovers/${first.id}/approve`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({})
      .expect(200);

    // Manager is the handing-over party (engineer created): manager cannot
    // approve; the second manager can.
    const partyCreated = await create(
      await buildBody(
        'DATA_CENTER',
        { userId: userIds.get('MAINTENANCE_MANAGER') },
        { userId: userIds.get('ENGINEER2'), acceptanceMode: 'ACCOUNT' },
      ),
    ).expect(201);
    const second = partyCreated.body.handover;
    await request(app)
      .post(`/api/v1/checklist/handovers/${second.id}/accept`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({})
      .expect(200);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${second.id}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(403);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${second.id}/approve`)
      .set('Authorization', bearer('MANAGER2'))
      .send({})
      .expect(200);

    // Manager is the receiving party: accepts, but cannot then approve.
    const receiverCreated = await create(
      await buildBody(
        'CCTV_ROOM',
        { userId: userIds.get('ENGINEER') },
        { userId: userIds.get('MAINTENANCE_MANAGER'), acceptanceMode: 'ACCOUNT' },
      ),
    ).expect(201);
    const third = receiverCreated.body.handover;
    await request(app)
      .post(`/api/v1/checklist/handovers/${third.id}/accept`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(200);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${third.id}/reject`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ reason: 'أنا طرف' })
      .expect(403);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${third.id}/approve`)
      .set('Authorization', bearer('SUPER_ADMIN'))
      .send({})
      .expect(200);
  });

  it('snapshot merges at approval: new device blocks, deactivated is marked, then frozen', async () => {
    const created = await create(
      await buildBody(
        'CCTV_ROOM',
        { userId: userIds.get('ENGINEER') },
        { name: 'شركة خارجية للتشغيل', acceptanceMode: 'EXTERNAL_PAPER' },
      ),
    ).expect(201);
    const handover = created.body.handover;
    expect(handover.receiving.acceptance.externalPaperMarker).toBe(
      'توقيع ورقي — طرف خارجي',
    );
    expect(handover.approvalBlockers).toEqual([]);

    // A device registered after the draft appears unset and blocks approval.
    const added = await request(app)
      .post('/api/v1/checklist/devices')
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({
        areaCode: 'CCTV_ROOM',
        name: 'Phase Six Added Camera',
        nameAr: 'كاميرا مضافة بالمرحلة السادسة',
        category: 'Cameras',
        categoryAr: 'كاميرات',
        granularity: 'ROLLUP',
        quantity: 2,
      })
      .expect(201);
    const addedId = added.body.device.id as string;
    const pendingView = await getHandover(handover.id, 'ENGINEER');
    expect(pendingView.approvalBlockers).toContain('DEVICE_CONDITION_UNSET');
    expect(pendingView.unsetDeviceIds).toContain(addedId);
    const blocked = await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(409);
    expect(blocked.body.error.code).toBe('HANDOVER_DEVICE_CONDITION_UNSET');

    // Creator sets the new condition; a draft device is then deactivated.
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({ deviceConditions: [{ deviceId: addedId, condition: 'PARTIAL' }] })
      .expect(403);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}`)
      .set('Authorization', bearer('ENGINEER'))
      .send({
        deviceConditions: [
          { deviceId: addedId, condition: 'PARTIAL', notes: 'كاميرا من الاثنتين لا تعمل' },
        ],
      })
      .expect(200);
    const original = (await devices('CCTV_ROOM')).find(
      (device) => device.isActive && device.id !== addedId,
    )!;
    await request(app)
      .patch(`/api/v1/checklist/devices/${original.id}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ isActive: false })
      .expect(200);

    const approved = await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/approve`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({})
      .expect(200);
    const snapshot = approved.body.handover.deviceConditions as Array<
      Record<string, unknown>
    >;
    expect(snapshot.find((row) => row.deviceId === addedId)).toMatchObject({
      condition: 'PARTIAL',
      quantity: 2,
      deactivated: false,
    });
    expect(snapshot.find((row) => row.deviceId === original.id)).toMatchObject({
      condition: 'OK',
      deactivated: true,
    });

    // Registry changes after approval never rewrite the frozen snapshot.
    await request(app)
      .patch(`/api/v1/checklist/devices/${addedId}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ name: 'Renamed After Approval', quantity: 9, isActive: false })
      .expect(200);
    const frozen = await getHandover(handover.id, 'ENGINEER');
    expect(
      frozen.deviceConditions.find(
        (row: { deviceId: string }) => row.deviceId === addedId,
      ),
    ).toMatchObject({
      name: 'Phase Six Added Camera',
      quantity: 2,
      condition: 'PARTIAL',
      deactivated: false,
    });

    // Restore registry state for later tests.
    await request(app)
      .patch(`/api/v1/checklist/devices/${original.id}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ isActive: true })
      .expect(200);
    await request(app)
      .patch(`/api/v1/checklist/devices/${addedId}`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ isActive: true })
      .expect(200);
  });

  it('rejection needs a reason, clone is rejected-only and resets acceptance, withdraw is terminal', async () => {
    const created = await create(
      await buildBody(
        'DATA_CENTER',
        { userId: userIds.get('ENGINEER') },
        { userId: userIds.get('ENGINEER2'), acceptanceMode: 'ACCOUNT' },
      ),
    ).expect(201);
    const handover = created.body.handover;

    // Clone while pending is refused; rejection without reason is refused.
    await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/clone`)
      .set('Authorization', bearer('ENGINEER'))
      .send({})
      .expect(409);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/reject`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ reason: '  ' })
      .expect(400);
    await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/accept`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({})
      .expect(200);
    const rejected = await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}/reject`)
      .set('Authorization', bearer('MAINTENANCE_MANAGER'))
      .send({ reason: 'بيانات العهدة ناقصة' })
      .expect(200);
    expect(rejected.body.handover.status).toBe('REJECTED');
    expect(rejected.body.handover.approval.rejectionReason).toBe(
      'بيانات العهدة ناقصة',
    );

    // Only the creator clones; the clone is a fresh pending draft whose
    // receiver must accept again.
    await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/clone`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({})
      .expect(403);
    const cloned = await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/clone`)
      .set('Authorization', bearer('ENGINEER'))
      .send({})
      .expect(201);
    expect(cloned.body.handover.id).not.toBe(handover.id);
    expect(cloned.body.handover.number).not.toBe(handover.number);
    expect(cloned.body.handover.clonedFromId).toBe(handover.id);
    expect(cloned.body.handover.status).toBe('PENDING_APPROVAL');
    expect(cloned.body.handover.receiving.acceptance.acceptedAt).toBeNull();
    expect(cloned.body.handover.approval).toBeNull();

    // Withdraw is creator-only and terminal; withdrawn cannot clone.
    const cloneId = cloned.body.handover.id as string;
    await request(app)
      .post(`/api/v1/checklist/handovers/${cloneId}/withdraw`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({})
      .expect(403);
    const withdrawn = await request(app)
      .post(`/api/v1/checklist/handovers/${cloneId}/withdraw`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ reason: 'سيعاد إصداره لاحقًا' })
      .expect(200);
    expect(withdrawn.body.handover.status).toBe('WITHDRAWN');
    await request(app)
      .post(`/api/v1/checklist/handovers/${cloneId}/clone`)
      .set('Authorization', bearer('ENGINEER'))
      .send({})
      .expect(409);
    await request(app)
      .patch(`/api/v1/checklist/handovers/${cloneId}`)
      .set('Authorization', bearer('ENGINEER'))
      .send({ generalNotes: 'بعد السحب' })
      .expect(409);
  });

  it('edit while pending resets acceptance when the receiver changes', async () => {
    const created = await create(
      await buildBody(
        'CCTV_ROOM',
        { userId: userIds.get('ENGINEER') },
        { userId: userIds.get('ENGINEER2'), acceptanceMode: 'ACCOUNT' },
      ),
    ).expect(201);
    const handover = created.body.handover;
    await request(app)
      .post(`/api/v1/checklist/handovers/${handover.id}/accept`)
      .set('Authorization', bearer('ENGINEER2'))
      .send({})
      .expect(200);
    const edited = await request(app)
      .patch(`/api/v1/checklist/handovers/${handover.id}`)
      .set('Authorization', bearer('ENGINEER'))
      .send({
        receiving: {
          userId: userIds.get('MAINTENANCE_MANAGER'),
          acceptanceMode: 'ACCOUNT',
        },
      })
      .expect(200);
    expect(edited.body.handover.receiving.userId).toBe(
      userIds.get('MAINTENANCE_MANAGER'),
    );
    expect(edited.body.handover.receiving.acceptance.acceptedAt).toBeNull();
    expect(edited.body.handover.approvalBlockers).toContain(
      'RECEIVER_ACCEPTANCE_REQUIRED',
    );
  });

  it('KPI ranges, period, exact sets, location and party rules are validated', async () => {
    const base = () =>
      buildBody(
        'DATA_CENTER',
        { userId: userIds.get('ENGINEER') },
        { userId: userIds.get('ENGINEER2'), acceptanceMode: 'ACCOUNT' },
      );

    const outOfBand = await base();
    (outOfBand.kpis as Array<Record<string, unknown>>)[0]!.value = 100.5;
    await create(outOfBand).expect(400);

    const futurePeriod = await base();
    futurePeriod.kpiPeriodEnd = addServiceDays(TODAY, 1);
    await create(futurePeriod).expect(400);

    const reversedPeriod = await base();
    reversedPeriod.kpiPeriodStart = TODAY;
    reversedPeriod.kpiPeriodEnd = WEEK_AGO;
    await create(reversedPeriod).expect(400);

    const missingSource = await base();
    missingSource.kpiSourceNote = '   ';
    await create(missingSource).expect(400);

    const missingTask = await base();
    missingTask.maintenanceTasks = (
      missingTask.maintenanceTasks as unknown[]
    ).slice(1);
    await create(missingTask).expect(400);

    const wrongLocation = await base();
    const areas = await request(app)
      .get('/api/v1/checklist/areas')
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    const cctvLocation = areas.body.areas.find(
      (area: { code: string }) => area.code === 'CCTV_ROOM',
    ).location.id;
    wrongLocation.locationId = cctvLocation;
    await create(wrongLocation).expect(400);

    const technicianReceiver = await buildBody(
      'DATA_CENTER',
      { userId: userIds.get('ENGINEER') },
      { userId: userIds.get('TECHNICIAN'), acceptanceMode: 'ACCOUNT' },
    );
    await create(technicianReceiver).expect(400);

    const sameParties = await buildBody(
      'DATA_CENTER',
      { userId: userIds.get('ENGINEER') },
      { userId: userIds.get('ENGINEER'), acceptanceMode: 'ACCOUNT' },
    );
    await create(sameParties).expect(400);

    // KPI attainment is honest: below-target values record attained=false.
    const belowTarget = await base();
    belowTarget.kpis = [
      { kpiKey: 'uptimePercent', value: 99.5 },
      { kpiKey: 'roomTemperature', value: 30 },
      { kpiKey: 'networkLatencyMs', value: 12 },
    ];
    const created = await create(belowTarget).expect(201);
    expect(
      created.body.handover.kpis.map(
        (kpi: { attained: boolean }) => kpi.attained,
      ),
    ).toEqual([false, false, false]);
  });

  it('only approved handovers are final: pending stays visibly pending and out of the approved feed', async () => {
    const approvedList = await request(app)
      .get('/api/v1/checklist/handovers?status=APPROVED&limit=100')
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    expect(approvedList.body.total).toBeGreaterThanOrEqual(4);
    for (const row of approvedList.body.data) {
      expect(row.status).toBe('APPROVED');
      expect(row.pendingApproval).toBe(false);
    }
    const pendingList = await request(app)
      .get('/api/v1/checklist/handovers?status=PENDING_APPROVAL&limit=100')
      .set('Authorization', bearer('ENGINEER'))
      .expect(200);
    for (const row of pendingList.body.data) {
      expect(row.pendingApproval).toBe(true);
      expect(row.statusLabelAr).toBe('بانتظار الاعتماد');
    }
    const approvedIds = new Set(
      approvedList.body.data.map((row: { id: string }) => row.id),
    );
    for (const row of pendingList.body.data) {
      expect(approvedIds.has(row.id)).toBe(false);
    }
  });
});
