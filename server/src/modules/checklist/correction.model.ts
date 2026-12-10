import { Schema, model, models, type Model, type Types } from 'mongoose';

/**
 * Correction request against a locked submission (spec 003 FR-046).
 * The recorded originals are never mutated: an approved correction is
 * stored as an overlay on the submission and applied on every
 * report/aggregate read; this record keeps the full request/decision
 * trail (original values visible to manager/admin only, FR-048).
 */
export interface IChecklistCorrectionChange {
  fieldPath: string;
  currentValue: unknown;
  proposedValue: unknown;
}

export interface IChecklistCorrectionRequest {
  submissionId: Types.ObjectId;
  requestedBy: Types.ObjectId;
  requestedByName: string;
  requestedByNameAr?: string;
  requestedByRole: string;
  reason: string;
  changes: IChecklistCorrectionChange[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decidedBy?: Types.ObjectId;
  decidedByName?: string;
  decidedAt?: Date;
  decisionReason?: string;
  appliedAt?: Date;
  effects?: {
    autoClosedFaultIds: Types.ObjectId[];
    createdFaultIds: Types.ObjectId[];
    annotatedFaultIds: Types.ObjectId[];
  };
  createdAt: Date;
  updatedAt: Date;
}

const correctionChangeSchema = new Schema<IChecklistCorrectionChange>(
  {
    fieldPath: { type: String, required: true, maxlength: 200 },
    currentValue: { type: Schema.Types.Mixed },
    proposedValue: { type: Schema.Types.Mixed },
  },
  { _id: false },
);

const correctionRequestSchema = new Schema<IChecklistCorrectionRequest>(
  {
    submissionId: {
      type: Schema.Types.ObjectId,
      ref: 'ChecklistSubmission',
      required: true,
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requestedByName: { type: String, required: true, maxlength: 160 },
    requestedByNameAr: { type: String, maxlength: 160 },
    requestedByRole: { type: String, required: true, maxlength: 40 },
    reason: { type: String, required: true, trim: true, maxlength: 2000 },
    changes: { type: [correctionChangeSchema], required: true },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
    },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    decidedByName: { type: String, maxlength: 160 },
    decidedAt: { type: Date },
    decisionReason: { type: String, trim: true, maxlength: 2000 },
    appliedAt: { type: Date },
    effects: {
      type: new Schema(
        {
          autoClosedFaultIds: {
            type: [{ type: Schema.Types.ObjectId, ref: 'FaultReport' }],
            default: [],
          },
          createdFaultIds: {
            type: [{ type: Schema.Types.ObjectId, ref: 'FaultReport' }],
            default: [],
          },
          annotatedFaultIds: {
            type: [{ type: Schema.Types.ObjectId, ref: 'FaultReport' }],
            default: [],
          },
        },
        { _id: false },
      ),
    },
  },
  { timestamps: true, versionKey: false },
);

correctionRequestSchema.index({ submissionId: 1, createdAt: -1 });
correctionRequestSchema.index({ status: 1, createdAt: -1 });

export const ChecklistCorrectionRequest =
  (models.ChecklistCorrectionRequest as
    | Model<IChecklistCorrectionRequest>
    | undefined) ??
  model<IChecklistCorrectionRequest>(
    'ChecklistCorrectionRequest',
    correctionRequestSchema,
  );
