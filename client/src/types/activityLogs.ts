import type { Role } from '@/types/auth';

export const ACTIVITY_ENTITY_TYPES = [
  'User',
  'Location',
  'MaintenanceRequest',
  'WorkOrder',
  'PreventivePlan',
  'ServiceFeedback',
] as const;

export interface ActivityLogRecord {
  id: string;
  actor: {
    id: string | null;
    name: string;
    nameAr?: string;
    email?: string | null;
    role?: Role | string;
    historical?: boolean;
  } | null;
  action: string;
  entityType: string;
  entityId: string;
  description: string;
  descriptionKey?: string;
  params?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  createdAt: string;
}
