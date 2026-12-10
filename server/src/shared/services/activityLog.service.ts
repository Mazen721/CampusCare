import type { ClientSession, Types } from 'mongoose';
import { ActivityLog } from '../models/ActivityLog.model';

export interface ActivityLogEntry {
  actorId: Types.ObjectId | string;
  /**
   * Optional actor snapshot (spec 003 FR-056): checklist entries stamp the
   * actor name/role at action time; the bootstrap stamps its system actor.
   * Entries that omit these populate from actorId as before.
   */
  actorName?: string;
  actorNameAr?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId: Types.ObjectId | string;
  description: string;
  descriptionKey?: string;
  params?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

/**
 * Appends an immutable audit entry. There is intentionally no update or delete
 * path for activity logs anywhere in the application.
 */
export async function logActivity(
  entry: ActivityLogEntry,
  session?: ClientSession,
): Promise<void> {
  await ActivityLog.create(
    [
      {
        actorId: entry.actorId,
        actorName: entry.actorName,
        actorNameAr: entry.actorNameAr,
        actorRole: entry.actorRole,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        description: entry.description,
        descriptionKey: entry.descriptionKey,
        params: entry.params,
        metadata: entry.metadata,
      },
    ],
    session ? { session } : {},
  );
}
