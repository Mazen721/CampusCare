import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env, isDemoLoginEnabled } from '../../config/env';
import {
  DEMO_ACCOUNTS,
  ROLES,
  type Role,
  type TechnicianAvailability,
} from '../../config/constants';
import { ApiError } from '../../shared/utils/ApiError';
import { evaluateFaultAgeNotifications } from '../checklist/fault.service';
import { User, type UserDocument } from './user.model';
import type { ChangePasswordInput, LoginInput } from './auth.validation';

const PASSWORD_ROUNDS = 12;

export interface SafeUser {
  id: string;
  name: string;
  nameAr?: string;
  email: string;
  role: Role;
  department?: string;
  departmentAr?: string;
  contactPhone?: string;
  isActive: boolean;
  specializations: string[];
  skills: string[];
  skillsAr?: string[];
  availability?: TechnicianAvailability;
  createdAt: Date;
}

export interface AuthResponse {
  token: string;
  user: SafeUser;
}

export function toSafeUser(user: UserDocument): SafeUser {
  return {
    id: user._id.toString(),
    name: user.name,
    nameAr: user.nameAr,
    email: user.email,
    role: user.role,
    department: user.department,
    departmentAr: user.departmentAr,
    contactPhone: user.contactPhone,
    isActive: user.isActive,
    specializations: user.specializations ?? [],
    skills: user.skills ?? [],
    skillsAr: user.skillsAr ?? [],
    availability: user.availability,
    createdAt: user.createdAt,
  };
}

/**
 * Fault age notifications evaluate on manager/admin login (FR-047/FR-050,
 * no scheduler). A failure here must never lock a manager out of login.
 */
async function evaluateAgeOnLogin(user: UserDocument): Promise<void> {
  if (user.role !== 'MAINTENANCE_MANAGER' && user.role !== 'SUPER_ADMIN') return;
  try {
    await evaluateFaultAgeNotifications({
      id: user._id.toString(),
      name: user.name,
      nameAr: user.nameAr,
      role: user.role,
    });
  } catch {
    // Age visibility also evaluates on today-board read; login proceeds.
  }
}

function issueToken(user: UserDocument): string {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export async function login(input: LoginInput): Promise<AuthResponse> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');

  if (!user) {
    throw ApiError.unauthorized('Invalid email or password', 'invalidCredentials');
  }

  const passwordOk = await bcrypt.compare(input.password, user.passwordHash);
  if (!passwordOk) {
    throw ApiError.unauthorized('Invalid email or password', 'invalidCredentials');
  }

  if (!user.isActive) {
    throw ApiError.unauthorized(
      'This account has been deactivated. Contact a university administrator.',
      'accountDeactivated',
    );
  }

  // Spec 002 FR-007: removed-role accounts cannot sign in even before the
  // conversion deletes their documents.
  if (!(ROLES as readonly string[]).includes(user.role)) {
    throw ApiError.unauthorized('This account is inactive or no longer exists', 'accountInactive');
  }

  await evaluateAgeOnLogin(user);
  return { token: issueToken(user), user: toSafeUser(user) };
}

export async function demoLogin(role: Role): Promise<AuthResponse> {
  // Defense in depth (FR-057): the route is not registered in production,
  // and the service refuses too if it is ever reached there.
  if (!isDemoLoginEnabled(env)) {
    throw new ApiError(
      403,
      'DEMO_LOGIN_DISABLED',
      'Demo login is not available.',
      'demoLoginDisabled',
    );
  }
  const demoAccount = DEMO_ACCOUNTS[role];
  const user = await User.findOne({ email: demoAccount.email, isActive: true });

  if (!user) {
    throw new ApiError(
      503,
      'DEMO_ACCOUNT_MISSING',
      'The demo account for this role is not available. Run the seed script first.',
      'demoAccountMissing',
    );
  }

  await evaluateAgeOnLogin(user);
  return { token: issueToken(user), user: toSafeUser(user) };
}

export async function getCurrentUser(userId: string): Promise<SafeUser> {
  const user = await User.findById(userId);

  if (!user || !user.isActive || !(ROLES as readonly string[]).includes(user.role)) {
    throw ApiError.unauthorized('This account is inactive or no longer exists', 'accountInactive');
  }

  return toSafeUser(user);
}

export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');

  if (!user || !user.isActive) {
    throw ApiError.unauthorized('This account is inactive or no longer exists', 'accountInactive');
  }

  const currentOk = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!currentOk) {
    throw ApiError.badRequest('Your current password is incorrect', 'incorrectCurrentPassword');
  }

  const samePassword = await bcrypt.compare(input.newPassword, user.passwordHash);
  if (samePassword) {
    throw ApiError.badRequest(
      'Your new password must be different from your current password',
      'passwordMustBeDifferent',
    );
  }

  user.passwordHash = await bcrypt.hash(input.newPassword, PASSWORD_ROUNDS);
  await user.save();
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, PASSWORD_ROUNDS);
}
