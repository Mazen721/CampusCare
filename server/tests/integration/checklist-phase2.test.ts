import type { Express } from 'express';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Spec 003 Phase 2 (T010-T015, T017 server side): bootstrap, registry,
// reference, engineers directory, locations scoping.
// FR-001/FR-004/FR-005/FR-006/FR-007/FR-040/FR-048/FR-056/FR-057/FR-060/FR-062.

let replSet: MongoMemoryReplSet;
let app: Express;
let bootstrapChecklist: typeof import('../../src/modules/checklist/bootstrap').bootstrapChecklist;
const tokens: Record<string, string> = {};

const NOT_RECORDED = 'غير مسجل';
let serversDeviceId = '';
let cctvLocationId = '';

function auth(role: string) {
  return { Authorization: `Bearer ${tokens[role]}` };
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });

  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-checklist-phase2');
  process.env.JWT_SECRET = 'checklist-phase2-test-secret-0123456789';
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
  ({ bootstrapChecklist } = await import('../../src/modules/checklist/bootstrap'));
  await seedDatabase({ silent: true });

  for (const role of [
    'SUPER_ADMIN',
    'MAINTENANCE_MANAGER',
    'ENGINEER',
    'TECHNICIAN',
    'STUDENT_EMPLOYEE',
  ]) {
    const response = await request(app)
      .post('/api/v1/auth/demo-login')
      .send({ role })
      .expect(200);
    tokens[role] = response.body.token as string;
  }
}, 240_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

describe('Spec 003 Phase 2 before bootstrap (FR-001, FR-048)', () => {
  it('engineer locations list is empty until areas exist', async () => {
    const response = await request(app)
      .get('/api/v1/locations?limit=100')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.total).toBe(0);
  });

  it('areas list is empty and reference still answers for checklist roles', async () => {
    const areas = await request(app)
      .get('/api/v1/checklist/areas')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(areas.body.areas).toEqual([]);

    const reference = await request(app)
      .get('/api/v1/checklist/reference')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(reference.body.areas.map((area: { code: string }) => area.code)).toEqual([
      'DATA_CENTER',
      'CCTV_ROOM',
    ]);
  });
});

describe('Spec 003 Phase 2 bootstrap (FR-005, FR-006, FR-056, FR-057, FR-060)', () => {
  it('creates two areas, 15 devices (8 DC + 7 CCTV), locations and counters', async () => {
    const summary = await bootstrapChecklist();
    expect(summary.areas).toBe(2);
    expect(summary.areasCreated).toBe(2);
    expect(summary.devices).toBe(15);
    expect(summary.devicesCreated).toBe(15);
    expect(summary.devicesExisting).toBe(0);
    expect(summary.locations).toBe(2);
    expect(summary.locationsCreated).toBe(2);
    expect(summary.moduleStartDates.DATA_CENTER).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(summary.moduleStartDates.CCTV_ROOM).toBe(
      summary.moduleStartDates.DATA_CENTER,
    );

    const areas = await request(app)
      .get('/api/v1/checklist/areas')
      .set(auth('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(areas.body.areas).toHaveLength(2);
    const [dc, cctv] = areas.body.areas;
    expect(dc.code).toBe('DATA_CENTER');
    expect(dc.nameAr).toBe('مركز البيانات');
    expect(dc.deviceCount).toBe(8);
    expect(dc.activeDeviceCount).toBe(8);
    expect(dc.location.room).toBe('Data Center');
    expect(dc.location.roomAr).toBe('مركز البيانات');
    expect(dc.location.buildingName).toBe('Mansoura National University');
    expect(cctv.code).toBe('CCTV_ROOM');
    expect(cctv.deviceCount).toBe(7);
    expect(cctv.location.room).toBe('CCTV Monitoring Room');
    expect(cctv.location.roomAr).toBe('غرفة المراقبة بالكاميرات');
    cctvLocationId = cctv.location.id;

    const devices = await request(app)
      .get('/api/v1/checklist/devices?limit=100')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(devices.body.total).toBe(15);
    const dcNames = devices.body.data
      .filter((device: { areaCode: string }) => device.areaCode === 'DATA_CENTER')
      .map((device: { name: string }) => device.name);
    expect(dcNames).toEqual([
      'Servers',
      'Storage (SAN/NAS)',
      'Core Switches',
      'Routers',
      'Firewall',
      'PDU',
      'Backup System',
      'Monitoring/BMS',
    ]);
    const cctvNames = devices.body.data
      .filter((device: { areaCode: string }) => device.areaCode === 'CCTV_ROOM')
      .map((device: { name: string }) => device.name);
    expect(cctvNames).toEqual([
      'NVR/DVR',
      'Storage/NAS',
      'Monitoring Screens/Video Wall',
      'Network Switches/PoE',
      'CCTV Cameras',
      'VMS',
      'UPS',
    ]);
    for (const device of devices.body.data) {
      expect(device.nameAr).toBeTruthy();
      expect(device.categoryAr).toBeTruthy();
      expect(device.model).toBe(NOT_RECORDED);
      expect(device.serialNumber).toBe(NOT_RECORDED);
      expect(device.quantity).toBeGreaterThanOrEqual(1);
      expect(device.notes).toContain('Initial values');
      expect(device.seeded).toBe(false);
    }
    serversDeviceId = devices.body.data.find(
      (device: { name: string }) => device.name === 'Servers',
    ).id;

    const counters = await mongoose.connection
      .collection<{ _id: string; seq: number }>('counters')
      .find({ _id: { $in: ['CHK', 'DCF', 'HND'] } })
      .toArray();
    expect(counters).toHaveLength(3);
    for (const counter of counters) expect(counter.seq).toBe(0);

    const audit = await mongoose.connection
      .collection('activitylogs')
      .find({ action: 'CHECKLIST_BOOTSTRAP_RUN' })
      .toArray();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.entityType).toBe('ChecklistBootstrap');
    expect(audit[0]?.actorName).toBe('system:bootstrap');
    expect(audit[0]?.actorRole).toBe('SYSTEM');
  });

  it('is idempotent: second run keeps counts, edits, start date and counters', async () => {
    const before = await request(app)
      .get('/api/v1/checklist/areas')
      .set(auth('SUPER_ADMIN'))
      .expect(200);
    const startDates = before.body.areas.map(
      (area: { moduleStartDate: string }) => area.moduleStartDate,
    );

    // Manager corrects a placeholder quantity and note against custody.
    const edited = await request(app)
      .patch(`/api/v1/checklist/devices/${serversDeviceId}`)
      .set(auth('MAINTENANCE_MANAGER'))
      .send({ quantity: 9, notes: 'Verified against custody record' })
      .expect(200);
    expect(edited.body.device.quantity).toBe(9);

    await mongoose.connection
      .collection<{ _id: string; seq: number }>('counters')
      .updateOne({ _id: 'CHK' }, { $set: { seq: 5 } });

    const summary = await bootstrapChecklist();
    expect(summary.areasCreated).toBe(0);
    expect(summary.areasExisting).toBe(2);
    expect(summary.devicesCreated).toBe(0);
    expect(summary.devicesExisting).toBe(15);
    expect(summary.locationsCreated).toBe(0);
    expect(summary.locationsExisting).toBe(2);

    const after = await request(app)
      .get('/api/v1/checklist/areas')
      .set(auth('SUPER_ADMIN'))
      .expect(200);
    expect(
      after.body.areas.map(
        (area: { moduleStartDate: string }) => area.moduleStartDate,
      ),
    ).toEqual(startDates);
    expect(after.body.areas[0].deviceCount).toBe(8);
    expect(after.body.areas[1].deviceCount).toBe(7);

    const devices = await request(app)
      .get('/api/v1/checklist/devices?areaCode=DATA_CENTER&limit=100')
      .set(auth('ENGINEER'))
      .expect(200);
    const servers = devices.body.data.find(
      (device: { name: string }) => device.name === 'Servers',
    );
    expect(servers.quantity).toBe(9);
    expect(servers.notes).toBe('Verified against custody record');

    const counter = await mongoose.connection
      .collection<{ _id: string; seq: number }>('counters')
      .findOne({ _id: 'CHK' });
    expect(counter?.seq).toBe(5);

    const audit = await mongoose.connection
      .collection('activitylogs')
      .find({ action: 'CHECKLIST_BOOTSTRAP_RUN' })
      .toArray();
    expect(audit).toHaveLength(2);
  });
});

describe('Spec 003 Phase 2 reference, engineers, meta (FR-040, FR-048)', () => {
  it('reference payload carries templates, shifts and labelled enums', async () => {
    const response = await request(app)
      .get('/api/v1/checklist/reference')
      .set(auth('MAINTENANCE_MANAGER'))
      .expect(200);

    expect(response.body.templates).toEqual([
      expect.objectContaining({
        code: 'DC_RECEIVING',
        areaCode: 'DATA_CENTER',
        shifts: ['MORNING', 'EVENING'],
      }),
      expect.objectContaining({
        code: 'DC_MAINTENANCE',
        areaCode: 'DATA_CENTER',
        shifts: ['MORNING'],
      }),
      expect.objectContaining({
        code: 'CCTV_RECEIVING',
        areaCode: 'CCTV_ROOM',
        shifts: ['MORNING', 'EVENING'],
      }),
    ]);
    for (const template of response.body.templates) {
      expect(template.label).toBeTruthy();
      expect(template.labelAr).toBeTruthy();
    }
    expect(response.body.shifts).toEqual([
      expect.objectContaining({ code: 'MORNING', startHour: 8, endHour: 16 }),
      expect.objectContaining({ code: 'EVENING', startHour: 16, endHour: 24 }),
    ]);
    expect(
      response.body.itemStates.map((state: { code: string }) => state.code),
    ).toEqual(['OK', 'PARTIAL', 'DOWN']);
    expect(
      response.body.faultTypes.map((type: { code: string }) => type.code),
    ).toEqual([
      'SERVER',
      'STORAGE',
      'NETWORK',
      'FIREWALL',
      'BACKUP',
      'COOLING',
      'UPS',
      'OTHER',
    ]);
    expect(
      response.body.impactDegrees.map((degree: { code: string }) => degree.code),
    ).toEqual(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
    for (const entry of [
      ...response.body.itemStates,
      ...response.body.faultTypes,
      ...response.body.impactDegrees,
    ]) {
      expect(entry.label).toBeTruthy();
      expect(entry.labelAr).toBeTruthy();
    }
  });

  it('engineers directory is minimal: id/name/nameAr/role only', async () => {
    const response = await request(app)
      .get('/api/v1/checklist/engineers')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(response.body.engineers.length).toBeGreaterThanOrEqual(1);
    for (const engineer of response.body.engineers) {
      expect(Object.keys(engineer).sort()).toEqual([
        'id',
        'name',
        'nameAr',
        'role',
      ]);
      expect(engineer.role).toBe('ENGINEER');
      expect(engineer.nameAr).toBeTruthy();
    }
    expect(JSON.stringify(response.body)).not.toContain('@');
  });

  it('meta carries no checklist keys for any role (spot check)', async () => {
    for (const role of ['ENGINEER', 'TECHNICIAN', 'STUDENT_EMPLOYEE']) {
      const response = await request(app)
        .get('/api/v1/meta')
        .set(auth(role))
        .expect(200);
      for (const key of Object.keys(response.body)) {
        expect(key.toLowerCase()).not.toContain('checklist');
      }
      expect(JSON.stringify(response.body)).not.toContain('DATA_CENTER');
    }
  });
});

describe('Spec 003 Phase 2 locations scoping (FR-001, FR-048)', () => {
  it('engineer sees exactly the two area locations', async () => {
    const response = await request(app)
      .get('/api/v1/locations?limit=100')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(response.body.total).toBe(2);
    expect(
      response.body.data.map((location: { room: string }) => location.room).sort(),
    ).toEqual(['CCTV Monitoring Room', 'Data Center']);
  });

  it.each(['TECHNICIAN', 'STUDENT_EMPLOYEE', 'MAINTENANCE_MANAGER'])(
    '%s keeps the general locations list',
    async (role) => {
      const response = await request(app)
        .get('/api/v1/locations?limit=100')
        .set(auth(role))
        .expect(200);
      expect(response.body.total).toBeGreaterThan(2);
      const rooms = response.body.data.map(
        (location: { room: string }) => location.room,
      );
      expect(rooms.some((room: string) => room !== 'Data Center' && room !== 'CCTV Monitoring Room')).toBe(true);
    },
  );
});

describe('Spec 003 Phase 2 permission matrix (FR-001, FR-004, FR-048)', () => {
  it.each(['TECHNICIAN', 'STUDENT_EMPLOYEE'])(
    '%s gets 403 on every checklist route',
    async (role) => {
      await request(app).get('/api/v1/checklist/reference').set(auth(role)).expect(403);
      await request(app).get('/api/v1/checklist/areas').set(auth(role)).expect(403);
      await request(app).get('/api/v1/checklist/devices').set(auth(role)).expect(403);
      await request(app).get('/api/v1/checklist/engineers').set(auth(role)).expect(403);
      await request(app)
        .get(`/api/v1/checklist/devices/${serversDeviceId}/history`)
        .set(auth(role))
        .expect(403);
      await request(app)
        .post('/api/v1/checklist/devices')
        .set(auth(role))
        .send({
          areaCode: 'DATA_CENTER',
          name: 'Forbidden Device',
          nameAr: 'جهاز ممنوع',
          category: 'Other',
          categoryAr: 'أخرى',
          granularity: 'UNIT',
        })
        .expect(403);
      await request(app)
        .patch(`/api/v1/checklist/devices/${serversDeviceId}`)
        .set(auth(role))
        .send({ notes: 'forbidden' })
        .expect(403);
      await request(app)
        .patch('/api/v1/checklist/areas/CCTV_ROOM')
        .set(auth(role))
        .send({ locationId: cctvLocationId })
        .expect(403);
    },
  );

  it('engineer reads everything but cannot write the registry or areas', async () => {
    await request(app).get('/api/v1/checklist/reference').set(auth('ENGINEER')).expect(200);
    await request(app).get('/api/v1/checklist/areas').set(auth('ENGINEER')).expect(200);
    await request(app).get('/api/v1/checklist/devices').set(auth('ENGINEER')).expect(200);
    await request(app).get('/api/v1/checklist/engineers').set(auth('ENGINEER')).expect(200);
    await request(app)
      .get(`/api/v1/checklist/devices/${serversDeviceId}/history`)
      .set(auth('ENGINEER'))
      .expect(200);

    await request(app)
      .post('/api/v1/checklist/devices')
      .set(auth('ENGINEER'))
      .send({
        areaCode: 'DATA_CENTER',
        name: 'Engineer Device',
        nameAr: 'جهاز المهندس',
        category: 'Other',
        categoryAr: 'أخرى',
        granularity: 'UNIT',
      })
      .expect(403);
    await request(app)
      .patch(`/api/v1/checklist/devices/${serversDeviceId}`)
      .set(auth('ENGINEER'))
      .send({ notes: 'engineer edit' })
      .expect(403);
    await request(app)
      .patch('/api/v1/checklist/areas/CCTV_ROOM')
      .set(auth('ENGINEER'))
      .send({ locationId: cctvLocationId })
      .expect(403);
  });

  it('unauthenticated requests get 401', async () => {
    await request(app).get('/api/v1/checklist/reference').expect(401);
    await request(app).get('/api/v1/checklist/devices').expect(401);
  });
});

describe('Spec 003 Phase 2 registry validation (FR-005, FR-060, FR-062)', () => {
  const baseDevice = {
    areaCode: 'CCTV_ROOM',
    name: 'Spare Recorder',
    nameAr: 'مسجل احتياطي',
    category: 'Recording',
    categoryAr: 'التسجيل',
    granularity: 'UNIT',
  };

  it('rejects a device without categoryAr', async () => {
    const { categoryAr: _omitted, ...withoutCategoryAr } = baseDevice;
    await request(app)
      .post('/api/v1/checklist/devices')
      .set(auth('MAINTENANCE_MANAGER'))
      .send(withoutCategoryAr)
      .expect(400);
  });

  it('rejects a roll-up without quantity', async () => {
    await request(app)
      .post('/api/v1/checklist/devices')
      .set(auth('MAINTENANCE_MANAGER'))
      .send({ ...baseDevice, name: 'Extra Cameras', granularity: 'ROLLUP' })
      .expect(400);
  });

  it('creates a unit device with sentinel model/serial and quantity 1', async () => {
    const response = await request(app)
      .post('/api/v1/checklist/devices')
      .set(auth('MAINTENANCE_MANAGER'))
      .send({ ...baseDevice, model: '', serialNumber: '   ' })
      .expect(201);
    expect(response.body.device.model).toBe(NOT_RECORDED);
    expect(response.body.device.serialNumber).toBe(NOT_RECORDED);
    expect(response.body.device.quantity).toBe(1);
    expect(response.body.device.isActive).toBe(true);
    // Location defaults to the area location.
    expect(response.body.device.locationId).toBe(cctvLocationId);
    expect(Object.keys(response.body.device).sort()).toEqual(
      [
        'areaCode',
        'category',
        'categoryAr',
        'createdAt',
        'granularity',
        'id',
        'isActive',
        'locationId',
        'model',
        'name',
        'nameAr',
        'notes',
        'quantity',
        'seeded',
        'serialNumber',
        'sortOrder',
        'updatedAt',
      ].sort(),
    );
  });

  it('rejects a duplicate device name within the same area with 409', async () => {
    await request(app)
      .post('/api/v1/checklist/devices')
      .set(auth('SUPER_ADMIN'))
      .send({
        areaCode: 'DATA_CENTER',
        name: 'Servers',
        nameAr: 'خوادم أخرى',
        category: 'Servers',
        categoryAr: 'الخوادم',
        granularity: 'ROLLUP',
        quantity: 3,
      })
      .expect(409);
  });

  it('admin can write; switching unit to roll-up needs an explicit quantity', async () => {
    const devices = await request(app)
      .get('/api/v1/checklist/devices?areaCode=CCTV_ROOM&limit=100')
      .set(auth('SUPER_ADMIN'))
      .expect(200);
    const spare = devices.body.data.find(
      (device: { name: string }) => device.name === 'Spare Recorder',
    );

    await request(app)
      .patch(`/api/v1/checklist/devices/${spare.id}`)
      .set(auth('SUPER_ADMIN'))
      .send({ granularity: 'ROLLUP' })
      .expect(400);

    const switched = await request(app)
      .patch(`/api/v1/checklist/devices/${spare.id}`)
      .set(auth('SUPER_ADMIN'))
      .send({ granularity: 'ROLLUP', quantity: 2 })
      .expect(200);
    expect(switched.body.device.granularity).toBe('ROLLUP');
    expect(switched.body.device.quantity).toBe(2);

    await request(app)
      .patch(`/api/v1/checklist/devices/${spare.id}`)
      .set(auth('SUPER_ADMIN'))
      .send({})
      .expect(400);
  });

  it('deactivation hides the device by default; includeInactive reveals it', async () => {
    const devices = await request(app)
      .get('/api/v1/checklist/devices?areaCode=CCTV_ROOM&limit=100')
      .set(auth('MAINTENANCE_MANAGER'))
      .expect(200);
    const spare = devices.body.data.find(
      (device: { name: string }) => device.name === 'Spare Recorder',
    );

    const deactivated = await request(app)
      .patch(`/api/v1/checklist/devices/${spare.id}`)
      .set(auth('MAINTENANCE_MANAGER'))
      .send({ isActive: false })
      .expect(200);
    expect(deactivated.body.device.isActive).toBe(false);

    const defaultList = await request(app)
      .get('/api/v1/checklist/devices?areaCode=CCTV_ROOM&limit=100')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(
      defaultList.body.data.some(
        (device: { name: string }) => device.name === 'Spare Recorder',
      ),
    ).toBe(false);

    const withInactive = await request(app)
      .get('/api/v1/checklist/devices?areaCode=CCTV_ROOM&includeInactive=true&limit=100')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(
      withInactive.body.data.some(
        (device: { name: string }) => device.name === 'Spare Recorder',
      ),
    ).toBe(true);

    const reactivated = await request(app)
      .patch(`/api/v1/checklist/devices/${spare.id}`)
      .set(auth('MAINTENANCE_MANAGER'))
      .send({ isActive: true })
      .expect(200);
    expect(reactivated.body.device.isActive).toBe(true);

    // No hard delete route exists.
    await request(app)
      .delete(`/api/v1/checklist/devices/${spare.id}`)
      .set(auth('SUPER_ADMIN'))
      .expect(404);

    const audit = await mongoose.connection
      .collection('activitylogs')
      .find({
        action: {
          $in: [
            'CHECKLIST_DEVICE_CREATED',
            'CHECKLIST_DEVICE_UPDATED',
            'CHECKLIST_DEVICE_DEACTIVATED',
            'CHECKLIST_DEVICE_REACTIVATED',
          ],
        },
      })
      .toArray();
    const actions = audit.map((entry) => entry.action);
    expect(actions).toContain('CHECKLIST_DEVICE_CREATED');
    expect(actions).toContain('CHECKLIST_DEVICE_DEACTIVATED');
    expect(actions).toContain('CHECKLIST_DEVICE_REACTIVATED');
    for (const entry of audit) {
      expect(entry.actorName).toBeTruthy();
      expect(entry.actorRole).toBeTruthy();
    }
  });
});

describe('Spec 003 Phase 2 area relink (FR-004, FR-056)', () => {
  it('manager relinks an area location and the change is audited', async () => {
    const locations = await request(app)
      .get('/api/v1/locations?limit=100')
      .set(auth('MAINTENANCE_MANAGER'))
      .expect(200);
    const other = locations.body.data.find(
      (location: { id: string }) => location.id !== cctvLocationId,
    );
    expect(other).toBeTruthy();

    const relinked = await request(app)
      .patch('/api/v1/checklist/areas/CCTV_ROOM')
      .set(auth('MAINTENANCE_MANAGER'))
      .send({ locationId: other.id })
      .expect(200);
    expect(relinked.body.area.location.id).toBe(other.id);

    const restored = await request(app)
      .patch('/api/v1/checklist/areas/CCTV_ROOM')
      .set(auth('SUPER_ADMIN'))
      .send({ locationId: cctvLocationId })
      .expect(200);
    expect(restored.body.area.location.id).toBe(cctvLocationId);

    const audit = await mongoose.connection
      .collection('activitylogs')
      .find({ action: 'CHECKLIST_AREA_RELINKED' })
      .toArray();
    expect(audit).toHaveLength(2);
    expect(audit[0]?.entityType).toBe('ChecklistArea');
    expect(audit[0]?.actorRole).toBe('MAINTENANCE_MANAGER');
  });

  it('rejects an unknown location and an unknown area code', async () => {
    await request(app)
      .patch('/api/v1/checklist/areas/CCTV_ROOM')
      .set(auth('MAINTENANCE_MANAGER'))
      .send({ locationId: '507f1f77bcf86cd799439011' })
      .expect(400);
    await request(app)
      .patch('/api/v1/checklist/areas/UNKNOWN_AREA')
      .set(auth('MAINTENANCE_MANAGER'))
      .send({ locationId: cctvLocationId })
      .expect(400);
  });
});

describe('Spec 003 Phase 2 device history shell (FR-007)', () => {
  it('returns the device, empty entries and the current-check entry', async () => {
    const response = await request(app)
      .get(`/api/v1/checklist/devices/${serversDeviceId}/history`)
      .set(auth('ENGINEER'))
      .expect(200);
    expect(response.body.device.id).toBe(serversDeviceId);
    expect(response.body.entries).toEqual([]);
    expect(response.body.total).toBe(0);
    expect(response.body.page).toBe(1);
    expect(response.body.currentChecks.length).toBeGreaterThanOrEqual(1);
    const [first] = response.body.currentChecks;
    expect(first.areaCode).toBe('DATA_CENTER');
    expect(first.templateCode).toBe('DC_RECEIVING');
    expect(['MORNING', 'EVENING']).toContain(first.shift);
    expect(first.serviceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(first.href).toBe(`/checklist/check/${first.templateCode}?date=${first.serviceDate}&shift=${first.shift}`);
    if (first.shift === 'MORNING') {
      expect(response.body.currentChecks).toHaveLength(2);
      expect(response.body.currentChecks[1].templateCode).toBe('DC_MAINTENANCE');
    } else {
      expect(response.body.currentChecks).toHaveLength(1);
    }
  });

  it('404s an unknown device', async () => {
    await request(app)
      .get('/api/v1/checklist/devices/507f1f77bcf86cd799439011/history')
      .set(auth('ENGINEER'))
      .expect(404);
  });
});

describe('Spec 003 Phase 2 audit actor rendering (FR-056)', () => {
  it('bootstrap system actor is not rendered as a historical actor', async () => {
    const response = await request(app)
      .get('/api/v1/activity-logs?limit=100')
      .set(auth('SUPER_ADMIN'))
      .expect(200);
    const bootstrapEntries = response.body.data.filter(
      (entry: { action: string }) => entry.action === 'CHECKLIST_BOOTSTRAP_RUN',
    );
    expect(bootstrapEntries.length).toBeGreaterThanOrEqual(1);
    for (const entry of bootstrapEntries) {
      expect(entry.actor.role).toBe('SYSTEM');
      expect(entry.actor.historical).toBe(false);
      expect(entry.descriptionKey).toBe('checklistBootstrapRun');
    }
  });
});
