import type { RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError';

/**
 * Spec 002 FR-029 write-freeze: while MAINTENANCE_MODE=true the API refuses
 * writes with 503 so nobody works against a half-converted system. Reads,
 * GET /health and GET /auth/me stay available and sessions are preserved.
 * Sign-in (login / demo-login) is not a data write and stays available so
 * the FR-029 smoke checks can run inside the window.
 */
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ALLOWED_WRITE_PATHS = new Set(['/auth/login', '/auth/demo-login']);

export function createMaintenanceModeMiddleware(enabled: boolean): RequestHandler {
  return (req, _res, next) => {
    if (!enabled || READ_METHODS.has(req.method) || ALLOWED_WRITE_PATHS.has(req.path)) {
      next();
      return;
    }
    next(
      new ApiError(
        503,
        'MAINTENANCE_MODE',
        'CampusCare is in maintenance mode. Changes are paused; please try again shortly.',
        'maintenanceMode',
      ),
    );
  };
}
