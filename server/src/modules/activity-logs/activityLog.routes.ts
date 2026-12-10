import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate';
import { authorizeRoles } from '../../shared/middleware/authorizeRoles';
import { validate } from '../../shared/middleware/validate';
import { listActivityLogs } from './activityLog.controller';
import { listActivityLogsQuerySchema } from './activityLog.validation';

export const activityLogRouter = Router();

activityLogRouter.use(authenticate, // Spec 003 FR-048/FR-056: admins read all audit entries; managers read
// checklist-scoped entries only (forced in the service). Engineers,
// technicians and students/employees get 403.
authorizeRoles('SUPER_ADMIN', 'MAINTENANCE_MANAGER'));

activityLogRouter.get(
  '/',
  validate(listActivityLogsQuerySchema, 'query'),
  listActivityLogs,
);
