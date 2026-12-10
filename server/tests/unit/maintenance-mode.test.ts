import { describe, expect, it, vi } from 'vitest';
import { createMaintenanceModeMiddleware } from '../../src/shared/middleware/maintenanceMode';
import { ApiError } from '../../src/shared/utils/ApiError';

// Spec 002 T042 (FR-029): write-freeze middleware behaviour.
function run(enabled: boolean, method: string, path: string) {
  const middleware = createMaintenanceModeMiddleware(enabled);
  const next = vi.fn();
  middleware({ method, path } as never, {} as never, next);
  return next;
}

describe('maintenance mode middleware (FR-029)', () => {
  it('passes everything when disabled', () => {
    for (const [method, path] of [
      ['POST', '/maintenance/requests'],
      ['PATCH', '/users/1'],
      ['DELETE', '/locations/1'],
      ['GET', '/dashboard'],
    ] as const) {
      expect(run(false, method, path)).toHaveBeenCalledWith();
    }
  });

  it('refuses writes with 503 MAINTENANCE_MODE when enabled', () => {
    for (const [method, path] of [
      ['POST', '/maintenance/requests'],
      ['PATCH', '/notifications/1/read'],
      ['DELETE', '/users/1'],
      ['POST', '/ai/maintenance-insights'],
      ['PATCH', '/auth/change-password'],
    ] as const) {
      const next = run(true, method, path);
      const error = next.mock.calls[0]?.[0] as ApiError;
      expect(error, `${method} ${path}`).toBeInstanceOf(ApiError);
      expect(error.statusCode).toBe(503);
      expect(error.code).toBe('MAINTENANCE_MODE');
      expect(error.messageKey).toBe('maintenanceMode');
    }
  });

  it('allows reads, auth/me and sign-in while enabled', () => {
    for (const [method, path] of [
      ['GET', '/dashboard'],
      ['GET', '/auth/me'],
      ['HEAD', '/meta'],
      ['OPTIONS', '/maintenance/requests'],
      ['POST', '/auth/login'],
      ['POST', '/auth/demo-login'],
    ] as const) {
      expect(run(true, method, path), `${method} ${path}`).toHaveBeenCalledWith();
    }
  });
});
