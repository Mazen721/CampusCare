import type { Express } from 'express';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// TEMPORARY endpoint tests — remove together with the seed-demo endpoint.
const TEST_SEED_SECRET = 'test-seed-secret-value';

let replSet: MongoMemoryReplSet;
let app: Express;

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });

  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri('campuscare-seed-demo');
  process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-32-characters';
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.DEMO_MODE = 'true';
  process.env.SEED_SECRET = TEST_SEED_SECRET;
  process.env.GEMINI_API_KEY = '';
  process.env.GEMINI_MODEL = 'gemini-2.5-flash';

  await mongoose.connect(process.env.MONGODB_URI);
  ({ app } = await import('../../src/app'));
}, 240_000);

afterAll(async () => {
  delete process.env.SEED_SECRET;
  await mongoose.disconnect();
  if (replSet) {
    await replSet.stop();
  }
});

describe('TEMPORARY POST /api/v1/auth/seed-demo guards', () => {
  it('answers 404 without the secret header', async () => {
    const response = await request(app).post('/api/v1/auth/seed-demo').expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('answers 404 with a wrong secret', async () => {
    const response = await request(app)
      .post('/api/v1/auth/seed-demo')
      .set('x-seed-secret', 'wrong-secret-value')
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('answers 404 when SEED_SECRET is unset, even with a header', async () => {
    delete process.env.SEED_SECRET;
    try {
      const response = await request(app)
        .post('/api/v1/auth/seed-demo')
        .set('x-seed-secret', TEST_SEED_SECRET)
        .expect(404);
      expect(response.body.error.code).toBe('NOT_FOUND');
    } finally {
      process.env.SEED_SECRET = TEST_SEED_SECRET;
    }
  });

  it('seeds the demo database with the correct secret in demo mode', async () => {
    const response = await request(app)
      .post('/api/v1/auth/seed-demo')
      .set('x-seed-secret', TEST_SEED_SECRET)
      .expect(200);

    expect(response.body.seeded).toBe(true);
    expect(response.body.report.accounts).toBeGreaterThan(0);
    expect(response.body.report.checklist.engineers).toBe(2);
    expect(response.body.report.checklist.submissions).toBeGreaterThan(0);

    // The seeded demo accounts are immediately usable via demo-login.
    const login = await request(app)
      .post('/api/v1/auth/demo-login')
      .send({ role: 'ENGINEER' })
      .expect(200);
    expect(login.body.token).toBeTruthy();
  }, 240_000);
});
