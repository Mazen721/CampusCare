import type { Express } from 'express';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Spec 003 Phase 1 (T001-T009): ENGINEER role foundation.
// FR-001/FR-002/FR-003/FR-004/FR-050/FR-057/FR-061/FR-062, SC-006.

let replSet: MongoMemoryReplSet;
let app: Express;
const tokens: Record<string, string> = {};

// Phase 7 filled the summary with real aggregates (T056); the shape is
// the Phase 1 placeholder plus serviceDate/emergency/critical/denominator/
// complianceLabel/slots. Engineer payload stays the empty shape.
const EMPTY_CHECKLIST_SUMMARY = {
  serviceDate: null,
  expectedToday: 0,
  doneToday: 0,
  pendingToday: 0,
  missedToday: 0,
  excusedToday: 0,
  emergencyToday: 0,
  criticalToday: 0,
  overduePreviousDays: 0,
  openFaults: 0,
  complianceRate: null,
  complianceLabel: '—',
  denominator: 0,
  slots: [],
};

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });

  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-checklist-phase1');
  process.env.JWT_SECRET = 'checklist-phase1-test-secret-0123456789';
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

describe('Spec 003 Phase 1 ENGINEER demo account (FR-003)', () => {
  it('seeds a clearly-marked demo engineer that can demo-login', async () => {
    const response = await request(app)
      .post('/api/v1/auth/demo-login')
      .send({ role: 'ENGINEER' })
      .expect(200);

    expect(response.body.user.role).toBe('ENGINEER');
    expect(response.body.user.email).toBe('demo.engineer@mansnu.edu.eg');
    expect(response.body.user.nameAr).toBeTruthy();
    expect(response.body.user.isActive).toBe(true);
  });

  it('reports demo-login enabled outside production via the status probe', async () => {
    const response = await request(app).get('/api/v1/auth/demo-login/status').expect(200);
    expect(response.body).toEqual({ enabled: true });
  });
});

describe('Spec 003 Phase 1 meta carries no checklist data (FR-001, SC-006)', () => {
  it.each(['ENGINEER', 'TECHNICIAN', 'STUDENT_EMPLOYEE', 'MAINTENANCE_MANAGER', 'SUPER_ADMIN'])(
    'meta for %s lists ENGINEER as a role name and nothing checklist',
    async (role) => {
      const response = await request(app)
        .get('/api/v1/meta')
        .set('Authorization', `Bearer ${tokens[role]}`)
        .expect(200);

      expect([...response.body.roles].sort()).toEqual([
        'ENGINEER',
        'MAINTENANCE_MANAGER',
        'STUDENT_EMPLOYEE',
        'SUPER_ADMIN',
        'TECHNICIAN',
      ]);
      for (const key of Object.keys(response.body)) {
        expect(key.toLowerCase()).not.toContain('checklist');
      }
      expect(JSON.stringify(response.body)).not.toContain('DATA_CENTER');
      expect(JSON.stringify(response.body)).not.toContain('CCTV_ROOM');
    },
  );
});

describe('Spec 003 Phase 1 dashboard payloads (FR-004, FR-050, FR-061)', () => {
  it('answers the engineer dashboard with the checklist summary shape, no 500', async () => {
    const response = await request(app)
      .get('/api/v1/dashboard?period=7d')
      .set('Authorization', `Bearer ${tokens.ENGINEER}`)
      .expect(200);

    expect(response.body.role).toBe('ENGINEER');
    expect(response.body.checklist).toEqual(EMPTY_CHECKLIST_SUMMARY);
  });

  it.each(['MAINTENANCE_MANAGER', 'SUPER_ADMIN'])(
    'includes the real checklist summary for %s (Phase 7 aggregates)',
    async (role) => {
      const response = await request(app)
        .get('/api/v1/dashboard?period=7d')
        .set('Authorization', `Bearer ${tokens[role]}`)
        .expect(200);

      // No areas bootstrapped in this suite: nothing expected yet, the
      // five slots derive as not-expected and compliance renders «—».
      expect(response.body.checklist).toMatchObject({
        expectedToday: 0,
        doneToday: 0,
        overduePreviousDays: 0,
        openFaults: 0,
        complianceRate: null,
        complianceLabel: '—',
        denominator: 0,
      });
      expect(response.body.checklist.serviceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(response.body.checklist.slots).toHaveLength(5);
    },
  );

  it.each(['TECHNICIAN', 'STUDENT_EMPLOYEE'])(
    'keeps checklist data out of the %s dashboard payload',
    async (role) => {
      const response = await request(app)
        .get('/api/v1/dashboard?period=7d')
        .set('Authorization', `Bearer ${tokens[role]}`)
        .expect(200);

      expect(response.body).not.toHaveProperty('checklist');
      expect(JSON.stringify(response.body).toLowerCase()).not.toContain('checklist');
    },
  );
});

describe('Spec 003 Phase 1 engineer provisioning (FR-057, FR-062)', () => {
  it('rejects engineer provisioning without nameAr', async () => {
    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.SUPER_ADMIN}`)
      .send({
        name: 'Engineer Without Arabic Name',
        email: 'engineer.nonamear@mansnu.edu.eg',
        password: 'EngineerPass123',
        role: 'ENGINEER',
      })
      .expect(400);
  });

  it('creates an engineer with nameAr when an admin provisions one', async () => {
    const response = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.SUPER_ADMIN}`)
      .send({
        name: 'Provisioned Engineer',
        nameAr: 'مهندس مُنشأ',
        email: 'engineer.provisioned@mansnu.edu.eg',
        password: 'EngineerPass123',
        role: 'ENGINEER',
        department: 'Information Technology & Digital Transformation Unit',
      })
      .expect(201);

    expect(response.body.user?.role ?? response.body.role).toBe('ENGINEER');
  });

  it('forbids manager and engineer from provisioning any account', async () => {
    for (const role of ['MAINTENANCE_MANAGER', 'ENGINEER']) {
      await request(app)
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${tokens[role]}`)
        .send({
          name: 'Should Not Exist',
          nameAr: 'لا يجب أن يوجد',
          email: `should.not.exist.${role.toLowerCase()}@mansnu.edu.eg`,
          password: 'EngineerPass123',
          role: 'ENGINEER',
        })
        .expect(403);
    }
  });

  it('forbids converting an account to ENGINEER without nameAr', async () => {
    const created = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.SUPER_ADMIN}`)
      .send({
        name: 'Convertible Student',
        email: 'convertible.student@mansnu.edu.eg',
        password: 'StudentPass123',
        role: 'STUDENT_EMPLOYEE',
      })
      .expect(201);
    const id = (created.body.user?.id ?? created.body.id) as string;
    expect(id).toBeTruthy();

    await request(app)
      .patch(`/api/v1/users/${id}`)
      .set('Authorization', `Bearer ${tokens.SUPER_ADMIN}`)
      .send({ role: 'ENGINEER' })
      .expect(400);

    const converted = await request(app)
      .patch(`/api/v1/users/${id}`)
      .set('Authorization', `Bearer ${tokens.SUPER_ADMIN}`)
      .send({ role: 'ENGINEER', nameAr: 'طالب محوَّل لمهندس' })
      .expect(200);
    expect(converted.body.user?.role ?? converted.body.role).toBe('ENGINEER');
  });

  it('keeps user management closed to engineers', async () => {
    await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${tokens.ENGINEER}`)
      .expect(403);
    await request(app)
      .get('/api/v1/activity-logs')
      .set('Authorization', `Bearer ${tokens.ENGINEER}`)
      .expect(403);
  });
});
