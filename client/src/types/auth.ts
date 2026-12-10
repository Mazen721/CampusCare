export const ROLES = [
  'SUPER_ADMIN',
  'MAINTENANCE_MANAGER',
  'ENGINEER',
  'TECHNICIAN',
  'STUDENT_EMPLOYEE',
] as const;

export type Role = (typeof ROLES)[number];

/** Roles allowed into the daily-checklist module (spec 003 FR-001). */
export const CHECKLIST_ROLES: Role[] = [
  'ENGINEER',
  'MAINTENANCE_MANAGER',
  'SUPER_ADMIN',
];

/** Post-login landing per role (spec 003 FR-061: engineers land on today). */
export function landingPathForRole(role: Role): string {
  return role === 'ENGINEER' ? '/checklist/today' : '/dashboard';
}

export type TechnicianAvailability = 'AVAILABLE' | 'BUSY' | 'OFF_DUTY';

export interface AuthUser {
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
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}
