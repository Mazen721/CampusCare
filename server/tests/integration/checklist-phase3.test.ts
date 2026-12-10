import type { Express } from 'express';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addServiceDays,
  cairoDateString,
  cairoWallTimeToUtc,
} from '../../src/shared/utils/cairoTime';

// Spec 003 Phase 3 (T019–T027): templates, Cairo windows, locked submission
// (exact-set/stale/duplicate/idempotency), today board derivation, history.
// FR-008–FR-021, FR-033, FR-034, FR-040, FR-044, FR-048, FR-049, FR-051,
// FR-059, FR-060, SC-002, SC-004, SC-006, SC-007.

let replSet: MongoMemoryReplSet;
let app: Express;
const tokens: Record<string, string> = {};
let secondEngineerToken = '';
let secondEngineerId = '';

const today = cairoDateString();
const yesterday = addServiceDays(today, -1);
const threeDaysAgo = addServiceDays(today, -3);

function auth(role: string) {
  return { Authorization: `Bearer ${tokens[role]}` };
}

interface TemplatePayload {
  code: string;
  areaCode: string;
  templateVersion: number;
  registryFingerprint: string;
  deviceItems: Array<{
    itemKey: string;
    deviceId: string;
    label: string;
    granularity: string;
    quantity: number;
  }>;
  facilityItems: Array<{ itemKey: string; label: string }>;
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
    .set(auth('ENGINEER'))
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
    serviceDate: yesterday,
    shift: 'MORNING',
    inspectedAt: cairoWallTimeToUtc(yesterday, 9).toISOString(),
    templateVersion: template.templateVersion,
    registryFingerprint: template.registryFingerprint,
    idempotencyKey: `key-${Math.random().toString(36).slice(2)}-${Date.now()}`,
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
  process.env.MONGODB_URI = replSet.getUri('campuscare-checklist-phase3');
  process.env.JWT_SECRET = 'checklist-phase3-test-secret-0123456789';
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
  await seedDatabase({ silent: true });
  await bootstrapChecklist();
  // Simulate a module that has been running for a month so yesterday's
  // slots are expected (bootstrap stamps moduleStartDate = today).
  await mongoose.connection
    .collection('checklistareas')
    .updateMany({}, { $set: { moduleStartDate: addServiceDays(today, -30) } });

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

  const created = await request(app)
    .post('/api/v1/users')
    .set(auth('SUPER_ADMIN'))
    .send({
      name: 'Second Engineer',
      nameAr: 'مهندس ثانٍ',
      email: 'second.engineer@mansnu.edu.eg',
      password: 'EngineerPass123',
      role: 'ENGINEER',
    })
    .expect(201);
  secondEngineerId = created.body.user.id as string;
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'second.engineer@mansnu.edu.eg', password: 'EngineerPass123' })
    .expect(200);
  secondEngineerToken = login.body.token as string;
}, 240_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

describe('Spec 003 Phase 3 templates (FR-008–FR-013, FR-059, SC-007)', () => {
  it('DC receiving merges 8 devices + facility items + pinned reading bands', async () => {
    const template = await fetchTemplate('DC_RECEIVING');
    expect(template.areaCode).toBe('DATA_CENTER');
    expect(template.deviceItems).toHaveLength(8);
    expect(template.facilityItems.map((item) => item.itemKey)).toEqual(
      expect.arrayContaining([
        'accessControl',
        'fireSmokeAlarm',
        'cctvSystemState',
        'cracInRowCooling',
        'filtersCleaning',
        'upsOperatingState',
      ]),
    );
    const temperature = template.readings.find(
      (reading) => reading.readingKey === 'roomTemperature',
    );
    expect(temperature).toMatchObject({
      bandMin: 0,
      bandMax: 50,
      allowedMin: 18,
      allowedMax: 27,
    });
    const humidity = template.readings.find(
      (reading) => reading.readingKey === 'roomHumidity',
    );
    expect(humidity).toMatchObject({ allowedMin: 40, allowedMax: 60 });
    expect(template.registryFingerprint).toBeTruthy();
    expect(template.templateVersion).toBeGreaterThanOrEqual(1);
  });

  it('DC maintenance adds water-leak + UPS alarms; CCTV has runtime reading', async () => {
    const maintenance = await fetchTemplate('DC_MAINTENANCE');
    expect(maintenance.facilityItems.map((item) => item.itemKey)).toEqual(
      expect.arrayContaining(['waterLeakAbsence', 'upsAlarmsFaults']),
    );
    const cctv = await fetchTemplate('CCTV_RECEIVING');
    expect(cctv.deviceItems).toHaveLength(7);
    expect(cctv.readings.map((reading) => reading.readingKey)).toContain(
      'backupRuntimeMinutes',
    );
    expect(cctv.facilityItems.map((item) => item.itemKey)).toEqual(
      expect.arrayContaining([
        'ventilationAirConditioning',
        'roomCleanliness',
        'cableOrganization',
        'upsOperatingState',
      ]),
    );
  });

  it('technician and student get 403 on every Phase 3 route (SC-006)', async () => {
    for (const role of ['TECHNICIAN', 'STUDENT_EMPLOYEE']) {
      await request(app).get('/api/v1/checklist/templates/DC_RECEIVING').set(auth(role)).expect(403);
      await request(app).get('/api/v1/checklist/today').set(auth(role)).expect(403);
      await request(app).get('/api/v1/checklist/submissions').set(auth(role)).expect(403);
      await request(app)
        .post('/api/v1/checklist/submissions')
        .set(auth(role))
        .send({})
        .expect(403);
    }
  });
});

describe('Spec 003 Phase 3 submission (FR-015, FR-016, FR-019, FR-051)', () => {
  let dcTemplate: TemplatePayload;
  let firstSubmissionId = '';
  let firstKey = '';

  it('engineer submits DC receiving; stamp, number and overall state recorded', async () => {
    dcTemplate = await fetchTemplate('DC_RECEIVING');
    const body = allOkBody(dcTemplate);
    firstKey = body.idempotencyKey;
    const response = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(body)
      .expect(201);
    expect(response.body.ownSubmission).toBe(false);
    const submission = response.body.submission;
    firstSubmissionId = submission.id;
    expect(submission.number).toMatch(/^CHK-\d+$/);
    expect(submission.overallState).toBe('OK');
    expect(submission.performerNameAr).toBeTruthy();
    expect(submission.late).toBe(false); // inspected 09:00, window to 10:00
    expect(submission.submittedLate).toBe(true); // submitted the next day
    expect(submission.criticalCount).toBe(0);
    expect(submission.itemResults).toHaveLength(
      dcTemplate.deviceItems.length + dcTemplate.facilityItems.length,
    );
    // Snapshot labels survive registry edits.
    expect(submission.itemResults[0].labelAr).toBeTruthy();

    const audit = await mongoose.connection
      .collection('activitylogs')
      .find({ action: 'CHECKLIST_SUBMISSION_CREATED' })
      .toArray();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.actorRole).toBe('ENGINEER');
  });

  it('idempotent retry returns the same submission; key reuse with new payload 409s', async () => {
    const retry = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(allOkBody(dcTemplate, { idempotencyKey: firstKey }))
      .expect(200);
    expect(retry.body.ownSubmission).toBe(true);
    expect(retry.body.payloadDiffers).toBe(false);
    expect(retry.body.submission.id).toBe(firstSubmissionId);

    const changed = allOkBody(dcTemplate, { idempotencyKey: firstKey });
    changed.readings = changed.readings.map((reading, index) => index === 0 ? { ...reading, value: 23 } : reading);
    const reused = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(changed)
      .expect(409);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('duplicate by another engineer is blocked naming the first performer', async () => {
    const response = await request(app)
      .post('/api/v1/checklist/submissions')
      .set({ Authorization: `Bearer ${secondEngineerToken}` })
      .send(allOkBody(dcTemplate))
      .expect(409);
    expect(response.body.error.code).toBe('DUPLICATE_CHECK');
    expect(response.body.error.details.performerName).toBeTruthy();
    expect(response.body.error.details.submittedAt).toBeTruthy();
  });

  it('own resubmit with different answers returns existing + payloadDiffers', async () => {
    const changed = allOkBody(dcTemplate);
    changed.readings = changed.readings.map((reading, index) => index === 0 ? { ...reading, value: 24 } : reading);
    const response = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(changed)
      .expect(200);
    expect(response.body.ownSubmission).toBe(true);
    expect(response.body.payloadDiffers).toBe(true);
    expect(response.body.submission.id).toBe(firstSubmissionId);
  });

  it('manager and admin cannot submit routine checks (FR-048)', async () => {
    for (const role of ['MAINTENANCE_MANAGER', 'SUPER_ADMIN']) {
      await request(app)
        .post('/api/v1/checklist/submissions')
        .set(auth(role))
        .send(allOkBody(dcTemplate, { shift: 'EVENING' }))
        .expect(403);
    }
  });

  it('exact-set, stale, band, note+impact and roll-up rules are enforced', async () => {
    const evening = {
      shift: 'EVENING',
      inspectedAt: cairoWallTimeToUtc(yesterday, 17).toISOString(),
    };

    const missing = allOkBody(dcTemplate, evening);
    missing.itemResults = missing.itemResults.slice(1);
    const missingResponse = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(missing)
      .expect(400);
    expect(missingResponse.body.error.code).toBe('INCOMPLETE_CHECK');
    expect(missingResponse.body.error.details.items.missing).toHaveLength(1);

    const stale = allOkBody(dcTemplate, {
      ...evening,
      registryFingerprint: 'stale-fingerprint',
    });
    const staleResponse = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(stale)
      .expect(409);
    expect(staleResponse.body.error.code).toBe('TEMPLATE_STALE');

    const outOfBand = allOkBody(dcTemplate, evening);
    outOfBand.readings = outOfBand.readings.map((reading) =>
      reading.readingKey === 'roomTemperature' ? { ...reading, value: 60 } : reading,
    );
    await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(outOfBand)
      .expect(400);

    // Out of allowed range without note, then without impact.
    const hot = allOkBody(dcTemplate, evening);
    hot.readings = hot.readings.map((reading) =>
      reading.readingKey === 'roomTemperature' ? { ...reading, value: 30 } : reading,
    );
    await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(hot)
      .expect(400);
    const hotNoted = allOkBody(dcTemplate, evening);
    hotNoted.readings = hotNoted.readings.map((reading) =>
      reading.readingKey === 'roomTemperature'
        ? { ...reading, value: 30, note: 'AC struggling' }
        : reading,
    );
    await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(hotNoted)
      .expect(400);

    // Roll-up: downCount required, and state cannot beat the derived state.
    const rollup = dcTemplate.deviceItems.find((item) => item.granularity === 'ROLLUP');
    expect(rollup).toBeTruthy();
    const noDownCount = allOkBody(dcTemplate, evening);
    noDownCount.itemResults = noDownCount.itemResults.map((item) =>
      item.itemKey === rollup?.itemKey
        ? { itemKey: item.itemKey, state: 'OK' }
        : item,
    );
    await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(noDownCount)
      .expect(400);
    const tooGood = allOkBody(dcTemplate, evening);
    tooGood.itemResults = tooGood.itemResults.map((item) =>
      item.itemKey === rollup?.itemKey
        ? { itemKey: item.itemKey, state: 'OK', downCount: 1 }
        : item,
    );
    await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(tooGood)
      .expect(400);
  });

  it('critical evening check derives DOWN overall and counts findings', async () => {
    const body = allOkBody(dcTemplate, {
      shift: 'EVENING',
      inspectedAt: cairoWallTimeToUtc(yesterday, 17).toISOString(),
    });
    body.readings = body.readings.map((reading) =>
      reading.readingKey === 'roomTemperature'
        ? { ...reading, value: 30, note: 'AC struggling', impactDegree: 'HIGH' }
        : reading,
    );
    body.itemResults = body.itemResults.map((item) =>
      item.itemKey === 'fireSmokeAlarm'
        ? { ...item, state: 'PARTIAL', note: 'One detector fault', critical: true, impactDegree: 'MEDIUM' }
        : item,
    );
    const response = await request(app)
      .post('/api/v1/checklist/submissions')
      .set({ Authorization: `Bearer ${secondEngineerToken}` })
      .send(body)
      .expect(201);
    expect(response.body.submission.overallState).toBe('DOWN'); // out-of-range reading
    expect(response.body.submission.criticalCount).toBe(2);
    expect(response.body.submission.performerId).toBe(secondEngineerId);
  });

  it('window edges: future date, past cutoff, non-expected slot, inspected range', async () => {
    const future = allOkBody(dcTemplate, {
      serviceDate: addServiceDays(today, 1),
      inspectedAt: cairoWallTimeToUtc(addServiceDays(today, 1), 9).toISOString(),
    });
    const futureResponse = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(future)
      .expect(400);
    expect(futureResponse.body.error.code).toBe('FUTURE_SERVICE_DATE');

    const tooLate = allOkBody(dcTemplate, {
      serviceDate: threeDaysAgo,
      inspectedAt: cairoWallTimeToUtc(threeDaysAgo, 9).toISOString(),
    });
    const cutoffResponse = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(tooLate)
      .expect(400);
    expect(cutoffResponse.body.error.code).toBe('LATE_CUTOFF_PASSED');

    const maintenance = await fetchTemplate('DC_MAINTENANCE');
    const eveningMaintenance = allOkBody(maintenance, {
      shift: 'EVENING',
      inspectedAt: cairoWallTimeToUtc(yesterday, 17).toISOString(),
    });
    const slotResponse = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(eveningMaintenance)
      .expect(400);
    expect(slotResponse.body.error.code).toBe('SLOT_NOT_EXPECTED');

    const cctv = await fetchTemplate('CCTV_RECEIVING');
    const inspectedOutside = allOkBody(cctv, {
      inspectedAt: cairoWallTimeToUtc(yesterday, 7).toISOString(), // before shift
    });
    const inspectedResponse = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(inspectedOutside)
      .expect(400);
    expect(inspectedResponse.body.error.code).toBe('INSPECTED_AT_OUT_OF_RANGE');
  });

  it('concurrent duplicates resolve to exactly one submission (FR-051)', async () => {
    const cctv = await fetchTemplate('CCTV_RECEIVING');
    const bodyA = allOkBody(cctv);
    const bodyB = allOkBody(cctv);
    const [responseA, responseB] = await Promise.all([
      request(app).post('/api/v1/checklist/submissions').set(auth('ENGINEER')).send(bodyA),
      request(app)
        .post('/api/v1/checklist/submissions')
        .set({ Authorization: `Bearer ${secondEngineerToken}` })
        .send(bodyB),
    ]);
    const statuses = [responseA.status, responseB.status].sort();
    expect(statuses).toEqual([201, 409]);
    const loser = responseA.status === 409 ? responseA : responseB;
    expect(loser.body.error.code).toBe('DUPLICATE_CHECK');
    const count = await mongoose.connection
      .collection('checklistsubmissions')
      .countDocuments({ templateCode: 'CCTV_RECEIVING', serviceDate: yesterday, shift: 'MORNING' });
    expect(count).toBe(1);
  });

  it('no PATCH route exists for a locked submission (FR-033)', async () => {
    await request(app)
      .patch(`/api/v1/checklist/submissions/${firstSubmissionId}`)
      .set(auth('SUPER_ADMIN'))
      .send({ overallNote: 'edited' })
      .expect(404);
  });
});

describe('Spec 003 Phase 3 today board + history (FR-017, FR-040, SC-004)', () => {
  it('board derives 5 slots: done/missed for yesterday, excused respected', async () => {
    // Excuse yesterday's CCTV evening slot directly (endpoints are Phase 5).
    const manager = await mongoose.connection
      .collection('users')
      .findOne({ role: 'MAINTENANCE_MANAGER' });
    await mongoose.connection.collection('checklistexcusedslots').insertOne({
      areaCode: 'CCTV_ROOM',
      templateCode: 'CCTV_RECEIVING',
      serviceDate: yesterday,
      shift: 'EVENING',
      reason: 'No engineer on duty',
      excusedBy: manager?._id,
      excusedByName: 'Manager',
      excusedByRole: 'MAINTENANCE_MANAGER',
      excusedAt: new Date(),
      seeded: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const response = await request(app)
      .get(`/api/v1/checklist/today?date=${yesterday}`)
      .set(auth('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(response.body.slots).toHaveLength(5);
    const bySlot = Object.fromEntries(
      response.body.slots.map(
        (slot: { templateCode: string; shift: string; state: string }) => [
          `${slot.templateCode}:${slot.shift}`,
          slot.state,
        ],
      ),
    );
    expect(bySlot['DC_RECEIVING:MORNING']).toBe('DONE');
    expect(bySlot['DC_RECEIVING:EVENING']).toBe('DONE');
    expect(bySlot['CCTV_RECEIVING:MORNING']).toBe('DONE');
    expect(bySlot['DC_MAINTENANCE:MORNING']).toBe('MISSED');
    expect(bySlot['CCTV_RECEIVING:EVENING']).toBe('EXCUSED');
    expect(response.body.summary).toMatchObject({ expected: 5, done: 3, missed: 1, excused: 1 });
    const doneSlot = response.body.slots.find(
      (slot: { templateCode: string; shift: string }) =>
        slot.templateCode === 'DC_RECEIVING' && slot.shift === 'MORNING',
    );
    expect(doneSlot.submission.performerNameAr).toBeTruthy();
    expect(doneSlot.canSubmit).toBe(false);
  });

  it('excused slot refuses submission with 409 SLOT_EXCUSED', async () => {
    const cctv = await fetchTemplate('CCTV_RECEIVING');
    const response = await request(app)
      .post('/api/v1/checklist/submissions')
      .set(auth('ENGINEER'))
      .send(
        allOkBody(cctv, {
          shift: 'EVENING',
          inspectedAt: cairoWallTimeToUtc(yesterday, 17).toISOString(),
        }),
      )
      .expect(409);
    expect(response.body.error.code).toBe('SLOT_EXCUSED');
  });

  it('dates before module start are NOT_EXPECTED; today has 5 expected', async () => {
    const before = await request(app)
      .get(`/api/v1/checklist/today?date=${addServiceDays(today, -40)}`)
      .set(auth('ENGINEER'))
      .expect(200);
    expect(before.body.summary.notExpected).toBe(5);

    const board = await request(app).get('/api/v1/checklist/today').set(auth('ENGINEER')).expect(200);
    expect(board.body.serviceDate).toBe(today);
    expect(board.body.slots).toHaveLength(5);
    expect(board.body.summary.expected).toBe(5);
  });

  it('history filters and detail stripping (amendments manager-only)', async () => {
    const all = await request(app)
      .get('/api/v1/checklist/submissions?limit=100')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(all.body.total).toBe(3);

    const critical = await request(app)
      .get('/api/v1/checklist/submissions?hasCritical=true')
      .set(auth('ENGINEER'))
      .expect(200);
    expect(critical.body.total).toBe(1);
    expect(critical.body.data[0].criticalCount).toBe(2);

    const byPerformer = await request(app)
      .get(`/api/v1/checklist/submissions?performerId=${secondEngineerId}`)
      .set(auth('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(byPerformer.body.total).toBe(1);

    const dcTemplate = await fetchTemplate('DC_RECEIVING');
    const deviceId = dcTemplate.deviceItems[0]?.deviceId;
    const byDevice = await request(app)
      .get(`/api/v1/checklist/submissions?deviceId=${deviceId}`)
      .set(auth('ENGINEER'))
      .expect(200);
    expect(byDevice.body.total).toBe(2);

    // Plant an amendment; engineers must never receive it (FR-048).
    const targetId = critical.body.data[0].id as string;
    await mongoose.connection.collection<{ amendments: unknown[] }>('checklistsubmissions').updateOne(
      { _id: new mongoose.Types.ObjectId(targetId) },
      {
        $push: {
          amendments: {
            authorId: new mongoose.Types.ObjectId(),
            authorName: 'Manager',
            authorRole: 'MAINTENANCE_MANAGER',
            at: new Date(),
            text: 'Internal note',
          },
        },
      },
    );
    const engineerView = await request(app)
      .get(`/api/v1/checklist/submissions/${targetId}`)
      .set(auth('ENGINEER'))
      .expect(200);
    expect(engineerView.body.submission.amendments).toBeUndefined();
    // Detail items/readings serialize with real states (overlay regression).
    expect(engineerView.body.submission.itemResults.length).toBeGreaterThan(0);
    expect(engineerView.body.submission.itemResults[0].state).toBe('OK');
    expect(engineerView.body.submission.itemResults[0].labelAr).toBeTruthy();
    expect(engineerView.body.submission.readings[0].value).toBeTypeOf('number');
    expect(JSON.stringify(engineerView.body)).not.toContain('Internal note');

    const managerView = await request(app)
      .get(`/api/v1/checklist/submissions/${targetId}`)
      .set(auth('MAINTENANCE_MANAGER'))
      .expect(200);
    expect(managerView.body.submission.amendments).toHaveLength(1);

    // Device history now carries the check results (FR-007).
    const history = await request(app)
      .get(`/api/v1/checklist/devices/${deviceId}/history`)
      .set(auth('ENGINEER'))
      .expect(200);
    expect(history.body.total).toBe(2);
    expect(history.body.entries[0].state).toBeTruthy();
  });
});
