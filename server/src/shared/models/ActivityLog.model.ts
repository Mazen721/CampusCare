import { Schema, model, models, type Model, type Types } from 'mongoose';

export interface IActivityLog {
  actorId: Types.ObjectId;
  /**
   * Actor snapshot: written by the spec 002 conversion backfill on kept
   * maintenance entries whose actor account is deleted, and by spec 003
   * checklist entries (FR-056) stamping name/role at action time, incl.
   * the bootstrap system actor. Other entries leave these unset and
   * populate from actorId. actorRole is a plain string, not the Role
   * enum, because it may name a role that no longer exists.
   */
  actorName?: string;
  actorNameAr?: string;
  actorRole?: string;
  historical?: boolean;
  action: string;
  entityType: string;
  entityId: Types.ObjectId;
  description: string;
  descriptionKey?: string;
  params?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, trim: true },
    actorNameAr: { type: String, trim: true },
    actorRole: { type: String, trim: true },
    historical: { type: Boolean },
    action: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    description: { type: String, required: true, trim: true },
    descriptionKey: { type: String, trim: true },
    params: { type: Schema.Types.Mixed },
    metadata: { type: Schema.Types.Mixed },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

activityLogSchema.index({ createdAt: -1 });
activityLogSchema.index({ entityType: 1, entityId: 1 });

/**
 * Audit entries are immutable. There is intentionally no update/delete path
 * (the spec 002 conversion actor-snapshot backfill is the sole exception).
 */
export const ActivityLog =
  (models.ActivityLog as Model<IActivityLog> | undefined) ??
  model<IActivityLog>('ActivityLog', activityLogSchema);
