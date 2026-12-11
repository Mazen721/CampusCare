import { Router } from 'express';
import { env, isDemoLoginEnabled } from '../../config/env';
import { authenticate } from '../../shared/middleware/authenticate';
import { validate } from '../../shared/middleware/validate';
import {
  changePassword,
  demoLogin,
  demoLoginStatus,
  login,
  me,
} from './auth.controller';
import {
  changePasswordSchema,
  demoLoginSchema,
  loginSchema,
} from './auth.validation';

export const authRouter = Router();

authRouter.post('/login', validate(loginSchema), login);

// Probe so the login page can hide demo buttons when the server refuses
// demo-login (FR-057), whatever the client build flag says.
authRouter.get('/demo-login/status', demoLoginStatus);

// Registered only when demo mode is enabled outside production (FR-057:
// demo-login is refused in production even with DEMO_MODE=true).
if (isDemoLoginEnabled(env)) {
  authRouter.post('/demo-login', validate(demoLoginSchema), demoLogin);
}

authRouter.get('/me', authenticate, me);
authRouter.patch(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  changePassword,
);
