import type { Express } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Spec 002 T023/T024 (FR-007, FR-010, FR-011, FR-012, SC-002, SC-003):
// a pre-conversion Officer document (still present, conversion not yet run)
// must authenticate nowhere; former Lost & Found API routes are standard
// 404s; meta/demo-login/user-management expose exactly the current roles
// (five since spec 003 added ENGINEER).

const OFFICER_EMAIL = 'former.officer@mansnu.edu.eg';
const OFFICER_PASSWORD = 'FormerOfficer@2025';
const JWT_SECRET = 'removed-role-auth-test-secret-0123456789';

let replSet: MongoMemoryReplSet;
let app: Express;
let officerId: mongoose.Types.ObjectId;
let officerToken: string;
let adminToken: string;
let studentToken: string;

const PROTECTED_PATHS = [
  '/api/v1/meta',
  '/api/v1/locations',
  '/api/v1/notifications',
  '/api/v1/auth/me',
  '/api/v1/dashboard',
] as const;

const FORMER_ROUTES: Array<{ method: 'get' | 'post' | 'patch'; path: string }> = [
  { method: 'post', path: '/api/v1/lost-found/items' },
  { method: 'get', path: '/api/v1/lost-found/items' },
  { method: 'get', path: '/api/v1/lost-found/items/507f1f77bcf86cd799439011' },
  { method: 'patch', path: '/api/v1/lost-found/items/507f1f77bcf86cd799439011' },
  { method: 'post', path: '/api/v1/lost-found/items/507f1f77bcf86cd799439011/recalculate' },
  { method: 'get', path: '/api/v1/lost-found/matches' },
  { method: 'patch', path: '/api/v1/lost-found/matches/507f1f77bcf86cd799439011' },
  { method: 'post', path: '/api/v1/lost-found/claims' },
  { method: 'get', path: '/api/v1/lost-found/claims' },
  { method: 'get', path: '/api/v1/lost-found/claims/507f1f77bcf86cd799439011' },
  { method: 'patch', path: '/api/v1/lost-found/claims/507f1f77bcf86cd799439011/review' },
  { method: 'post', path: '/api/v1/lost-found/claims/507f1f77bcf86cd799439011/handover' },
  { method: 'get', path: '/api/v1/lost-found/anything-else' },
];

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });

  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-removed-role');
  process.env.JWT_SECRET = JWT_SECRET;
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

  // Pre-conversion Officer document, inserted raw because the Mongoose enum
  // (correctly) refuses the removed role on save.
  officerId = new mongoose.Types.ObjectId();
  await mongoose.connection.collection('users').insertOne({
    _id: officerId,
    name: 'Former Officer',
    email: OFFICER_EMAIL,
    passwordHash: await bcrypt.hash(OFFICER_PASSWORD, 4),
    role: 'LOST_FOUND_OFFICER',
    isActive: true,
    specializations: [],
    skills: [],
    skillsAr: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  officerToken = jwt.sign(
    { sub: officerId.toString(), role: 'LOST_FOUND_OFFICER' },
    JWT_SECRET,
    { expiresIn: '1d' },
  );

  const admin = await request(app)
    .post('/api/v1/auth/demo-login')
    .send({ role: 'SUPER_ADMIN' })
    .expect(200);
  adminToken = admin.body.token as string;

  const student = await request(app)
    .post('/api/v1/auth/demo-login')
    .send({ role: 'STUDENT_EMPLOYEE' })
    .expect(200);
  studentToken = student.body.token as string;
}, 240_000);

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

describe('Spec 002 removed-role authentication (FR-007)', () => {
  it('refuses a pre-conversion Officer token with 401 on every protected surface', async () => {
    for (const path of PROTECTED_PATHS) {
      const response = await request(app)
        .get(path)
        .set('Authorization', `Bearer ${officerToken}`);
      expect(response.status, path).toBe(401);
    }
  });

  it('refuses an Officer login attempt with 401 even with the correct password', async () => {
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: OFFICER_EMAIL, password: OFFICER_PASSWORD })
      .expect(401);
  });

  it('keeps refusing the token and login after the document is deleted', async () => {
    await mongoose.connection.collection('users').deleteOne({ _id: officerId });

    for (const path of PROTECTED_PATHS) {
      const response = await request(app)
        .get(path)
        .set('Authorization', `Bearer ${officerToken}`);
      expect(response.status, path).toBe(401);
    }

    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: OFFICER_EMAIL, password: OFFICER_PASSWORD })
      .expect(401);
  });
});

describe('Spec 002 former routes and role surfaces (FR-011, FR-012)', () => {
  it('returns the standard 404 for every former Lost & Found API route, authed or not', async () => {
    for (const route of FORMER_ROUTES) {
      for (const token of [undefined, adminToken, studentToken]) {
        const call = request(app)[route.method](route.path);
        if (token) call.set('Authorization', `Bearer ${token}`);
        const response = await call.send({});
        expect(response.status, `${route.method} ${route.path}`).toBe(404);
        expect(response.body.error.code).toBe('NOT_FOUND');
      }
    }
  });

  it('serves meta with exactly five roles and no Lost & Found fields', async () => {
    const response = await request(app)
      .get('/api/v1/meta')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect([...response.body.roles].sort()).toEqual([
      'ENGINEER',
      'MAINTENANCE_MANAGER',
      'STUDENT_EMPLOYEE',
      'SUPER_ADMIN',
      'TECHNICIAN',
    ]);
    for (const removed of [
      'lostFoundCategories',
      'itemStatuses',
      'claimStatuses',
      'matchStatuses',
      'reportTypes',
      'matching',
    ]) {
      expect(response.body).not.toHaveProperty(removed);
    }
    expect(JSON.stringify(response.body)).not.toContain('LOST_FOUND');
  });

  it('rejects the removed role in demo-login and user management with 400', async () => {
    await request(app)
      .post('/api/v1/auth/demo-login')
      .send({ role: 'LOST_FOUND_OFFICER' })
      .expect(400);

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Should Not Exist',
        email: 'should.not.exist@mansnu.edu.eg',
        password: 'Password@2025',
        role: 'LOST_FOUND_OFFICER',
      })
      .expect(400);

    await request(app)
      .get('/api/v1/users')
      .query({ role: 'LOST_FOUND_OFFICER' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
  });
});
