import type { Express } from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Spec 003 T008 / FR-057: DEMO_MODE=true in production must warn loudly at
// boot and demo-login must be refused in production.

let app: Express;
let warnIfDemoModeInProduction: typeof import('../../src/config/env').warnIfDemoModeInProduction;
let isDemoLoginEnabled: typeof import('../../src/config/env').isDemoLoginEnabled;
let env: typeof import('../../src/config/env').env;

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/campuscare-demo-production';
  process.env.JWT_SECRET = 'demo-production-test-secret-0123456789';
  process.env.JWT_EXPIRES_IN = '1d';
  process.env.CLIENT_URL = 'http://localhost:5173';
  process.env.DEMO_MODE = 'true';
  process.env.GEMINI_API_KEY = '';
  process.env.GEMINI_MODEL = 'gemini-2.5-flash';

  ({ app } = await import('../../src/app'));
  ({ env, warnIfDemoModeInProduction, isDemoLoginEnabled } = await import(
    '../../src/config/env'
  ));
});

describe('DEMO_MODE in production (FR-057)', () => {
  it('refuses demo-login in production even with DEMO_MODE=true', async () => {
    const response = await request(app)
      .post('/api/v1/auth/demo-login')
      .send({ role: 'ENGINEER' })
      .expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('reports demo-login disabled through the status probe', async () => {
    const response = await request(app).get('/api/v1/auth/demo-login/status').expect(200);
    expect(response.body).toEqual({ enabled: false });
    expect(isDemoLoginEnabled(env)).toBe(false);
  });

  it('emits a loud boot warning for DEMO_MODE in production', () => {
    const warn = vi.fn();
    expect(warnIfDemoModeInProduction(env, { warn })).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('DEMO_MODE=true');
    expect(String(warn.mock.calls[0]?.[0])).toContain('REFUSED in production');
  });

  it('stays silent outside the production demo misconfiguration', () => {
    const warn = vi.fn();
    expect(
      warnIfDemoModeInProduction({ DEMO_MODE: true, IS_PRODUCTION: false }, { warn }),
    ).toBe(false);
    expect(
      warnIfDemoModeInProduction({ DEMO_MODE: false, IS_PRODUCTION: true }, { warn }),
    ).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });
});
