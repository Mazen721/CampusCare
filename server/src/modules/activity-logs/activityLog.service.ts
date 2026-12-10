import { Types, type FilterQuery } from 'mongoose';
import type { Role } from '../../config/constants';
import {
  ActivityLog,
  type IActivityLog,
} from '../../shared/models/ActivityLog.model';
import { paginate, parsePagination } from '../../shared/utils/paginate';
import type { ListActivityLogsQuery } from './activityLog.validation';

interface PopulatedActor {
  _id: Types.ObjectId;
  name: string;
  nameAr?: string;
  email?: string;
  role?: Role;
}

interface PopulatedActivityLog
  extends Omit<IActivityLog, 'actorId'> {
  _id: Types.ObjectId;
  actorId?: PopulatedActor | null;
}

export interface SerializedActivityLog {
  id: string;
  actor: {
    id: string | null;
    name: string;
    nameAr?: string;
    email?: string | null;
    // Plain string, not Role: a historical snapshot may name a removed role.
    role?: string;
    historical?: boolean;
  } | null;
  action: string;
  entityType: string;
  entityId: string;
  description: string;
  descriptionKey?: string;
  params?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

/**
 * Entity types written by the daily-checklist module (spec 003 FR-056).
 * Together with the `CHECKLIST_*` action prefix this defines the
 * checklist audit scope a manager may read (FR-048); everything else is
 * admin-only.
 */
export const CHECKLIST_AUDIT_ENTITY_TYPES = [
  'ChecklistArea',
  'ChecklistBootstrap',
  'ChecklistCorrectionRequest',
  'ChecklistDevice',
  'ChecklistExcusedSlot',
  'ChecklistOverdueAcknowledgement',
  'ChecklistSubmission',
  'FaultReport',
  'HandoverRecord',
] as const;

function checklistScopeFilter(): FilterQuery<IActivityLog> {
  return {
    $or: [
      { action: { $regex: '^CHECKLIST_' } },
      { entityType: { $in: [...CHECKLIST_AUDIT_ENTITY_TYPES] } },
    ],
  };
}

function serializeActivityLog(entry: PopulatedActivityLog): SerializedActivityLog {
  const actor = entry.actorId;

  return {
    id: entry._id.toString(),
    actor: entry.actorName
      ? // Actor snapshot (spec 003 FR-056): name/role as stamped at action
        // time win over the account's current values, so a later rename or
        // role change never rewrites who acted. The spec 002 conversion
        // backfill uses the same fields for deleted accounts; only those
        // entries carry the historical flag.
        {
          id: actor && actor._id ? actor._id.toString() : null,
          name: entry.actorName,
          nameAr: entry.actorNameAr,
          email: actor && actor._id ? (actor.email ?? null) : null,
          role: entry.actorRole,
          historical: entry.historical === true,
        }
      : actor && actor._id
        ? {
            id: actor._id.toString(),
            name: actor.name,
            nameAr: actor.nameAr,
            email: actor.email,
            role: actor.role,
          }
        : null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId.toString(),
    description: entry.description,
    descriptionKey: entry.descriptionKey,
    params: entry.params,
    metadata: entry.metadata,
    createdAt: entry.createdAt,
  };
}

export async function listActivityLogs(
  query: ListActivityLogsQuery,
  viewerRole: Role,
): Promise<{
  data: SerializedActivityLog[];
  page: number;
  limit: number;
  total: number;
}> {
  const { page, limit } = parsePagination(query);
  const filter: FilterQuery<IActivityLog> = {};

  // FR-048/FR-056: a manager reads checklist-scoped entries only, whether
  // or not the request asked for the scope — the scope is forced here so
  // no query combination (missing scope, foreign entityType) can widen it.
  // An admin reads everything, or the checklist scope when requested.
  if (viewerRole === 'MAINTENANCE_MANAGER' || query.scope === 'checklist') {
    Object.assign(filter, checklistScopeFilter());
  }

  if (query.entityType) {
    filter.entityType = query.entityType;
  }

  if (query.actorId) {
    filter.actorId = new Types.ObjectId(query.actorId);
  }

  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }

  const [entries, total] = await Promise.all([
    ActivityLog.find(filter)
      .populate('actorId', 'name nameAr email role')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<PopulatedActivityLog[]>(),
    ActivityLog.countDocuments(filter),
  ]);

  return paginate(entries.map(serializeActivityLog), page, limit, total);
}
