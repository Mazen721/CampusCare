import { Schema, model, models, type Model, type Types } from 'mongoose';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_IMPACT_DEGREES,
  CHECKLIST_RESULT_STATES,
  CHECKLIST_SHIFTS,
  CHECKLIST_TEMPLATE_CODES,
  type ChecklistAreaCode,
  type ChecklistImpactDegree,
  type ChecklistResultState,
  type ChecklistShift,
  type ChecklistTemplateCode,
} from '../../config/constants';

/**
 * One performed daily check (spec 003 data-model). Locked after insert
 * (FR-033): there is no update route; corrections overlay values for
 * reporting without mutating the recorded originals (FR-046), amendments
 * are append-only manager/admin notes stripped from engineer payloads
 * (FR-048), and a voided submission keeps its record while the partial
 * unique slot index frees the slot for a replacement.
 */

export interface IChecklistItemResult {
  itemKey: string;
  kind: 'DEVICE' | 'FACILITY';
  deviceId?: Types.ObjectId;
  label: string;
  labelAr: string;
  state: ChecklistResultState;
  note?: string;
  /** Roll-up snapshot (FR-060): fleet quantity at submission time. */
  quantity?: number;
  downCount?: number;
  critical: boolean;
  impactDegree?: ChecklistImpactDegree;
  faultReportId?: Types.ObjectId;
}

export interface IChecklistReadingResult {
  readingKey: string;
  label: string;
  labelAr: string;
  value: number;
  unit: string;
  allowedMin?: number;
  allowedMax?: number;
  inRange: boolean;
  note?: string;
  critical: boolean;
  impactDegree?: ChecklistImpactDegree;
  faultReportId?: Types.ObjectId;
}

export interface IChecklistCorrectionOverlay {
  correctionId: Types.ObjectId;
  fieldPath: string;
  originalValue: unknown;
  correctedValue: unknown;
  approvedBy: Types.ObjectId;
  at: Date;
}

export interface IChecklistAmendment {
  authorId: Types.ObjectId;
  authorName: string;
  authorNameAr?: string;
  authorRole: string;
  at: Date;
  text: string;
  raisedFaultReportId?: Types.ObjectId;
  reportAnnotation?: {
    text: string;
    appliesTo: 'DAILY' | 'WEEKLY';
    periodKey: string;
  };
}

export interface IChecklistSubmission {
  number: string;
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  templateVersion: number;
  registryFingerprint: string;
  serviceDate: string;
  shift: ChecklistShift;
  performerId: Types.ObjectId;
  performerName: string;
  performerNameAr: string;
  performerRole: 'ENGINEER' | 'MAINTENANCE_MANAGER';
  emergency: boolean;
  emergencyReason?: string;
  inspectedAt: Date;
  submittedAt: Date;
  /** inspectedAt past the template on-time window (FR-049). */
  late: boolean;
  /** submittedAt past shift end (FR-049). */
  submittedLate: boolean;
  overallState: ChecklistResultState;
  overallNote?: string;
  itemResults: IChecklistItemResult[];
  readings: IChecklistReadingResult[];
  notesActions?: string;
  /** Optional fault-context fields entered at submit (contracts amendment). */
  affectedServices?: string;
  affectedUsers?: number;
  actionsTakenKinds?: string[];
  idempotencyKey: string;
  seeded: boolean;
  /** Partial-index key: false while live, true once voided (FR-046). */
  isVoided: boolean;
  voided?: { byId: Types.ObjectId; byName: string; at: Date; reason: string };
  voidExceptionOf?: Types.ObjectId;
  corrections: IChecklistCorrectionOverlay[];
  amendments: IChecklistAmendment[];
  createdAt: Date;
  updatedAt: Date;
}

const itemResultSchema = new Schema<IChecklistItemResult>(
  {
    itemKey: { type: String, required: true, maxlength: 120 },
    kind: { type: String, required: true, enum: ['DEVICE', 'FACILITY'] },
    deviceId: { type: Schema.Types.ObjectId, ref: 'ChecklistDevice' },
    label: { type: String, required: true, maxlength: 200 },
    labelAr: { type: String, required: true, maxlength: 200 },
    state: { type: String, required: true, enum: CHECKLIST_RESULT_STATES },
    note: { type: String, trim: true, maxlength: 2000 },
    quantity: { type: Number, min: 1 },
    downCount: { type: Number, min: 0 },
    critical: { type: Boolean, required: true, default: false },
    impactDegree: { type: String, enum: CHECKLIST_IMPACT_DEGREES },
    faultReportId: { type: Schema.Types.ObjectId, ref: 'FaultReport' },
  },
  { _id: false },
);

const readingResultSchema = new Schema<IChecklistReadingResult>(
  {
    readingKey: { type: String, required: true, maxlength: 80 },
    label: { type: String, required: true, maxlength: 200 },
    labelAr: { type: String, required: true, maxlength: 200 },
    value: { type: Number, required: true },
    unit: { type: String, required: true, maxlength: 20 },
    allowedMin: { type: Number },
    allowedMax: { type: Number },
    inRange: { type: Boolean, required: true },
    note: { type: String, trim: true, maxlength: 2000 },
    critical: { type: Boolean, required: true, default: false },
    impactDegree: { type: String, enum: CHECKLIST_IMPACT_DEGREES },
    faultReportId: { type: Schema.Types.ObjectId, ref: 'FaultReport' },
  },
  { _id: false },
);

const correctionOverlaySchema = new Schema<IChecklistCorrectionOverlay>(
  {
    correctionId: { type: Schema.Types.ObjectId, required: true },
    fieldPath: { type: String, required: true, maxlength: 200 },
    originalValue: { type: Schema.Types.Mixed },
    correctedValue: { type: Schema.Types.Mixed },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const amendmentSchema = new Schema<IChecklistAmendment>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    authorName: { type: String, required: true, maxlength: 160 },
    authorNameAr: { type: String, maxlength: 160 },
    authorRole: { type: String, required: true, maxlength: 40 },
    at: { type: Date, required: true },
    text: { type: String, required: true, trim: true, maxlength: 4000 },
    raisedFaultReportId: { type: Schema.Types.ObjectId, ref: 'FaultReport' },
    reportAnnotation: {
      type: new Schema(
        {
          text: { type: String, required: true, maxlength: 1000 },
          appliesTo: { type: String, required: true, enum: ['DAILY', 'WEEKLY'] },
          periodKey: { type: String, required: true, maxlength: 20 },
        },
        { _id: false },
      ),
    },
  },
  { _id: false },
);

const checklistSubmissionSchema = new Schema<IChecklistSubmission>(
  {
    number: { type: String, required: true, unique: true, maxlength: 20 },
    areaCode: { type: String, required: true, enum: CHECKLIST_AREA_CODES },
    templateCode: { type: String, required: true, enum: CHECKLIST_TEMPLATE_CODES },
    templateVersion: { type: Number, required: true },
    registryFingerprint: { type: String, required: true, maxlength: 80 },
    serviceDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'serviceDate must be YYYY-MM-DD'],
    },
    shift: { type: String, required: true, enum: CHECKLIST_SHIFTS },
    performerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    performerName: { type: String, required: true, maxlength: 160 },
    performerNameAr: { type: String, required: true, maxlength: 160 },
    performerRole: {
      type: String,
      required: true,
      enum: ['ENGINEER', 'MAINTENANCE_MANAGER'],
    },
    emergency: { type: Boolean, required: true, default: false },
    emergencyReason: { type: String, trim: true, maxlength: 1000 },
    inspectedAt: { type: Date, required: true },
    submittedAt: { type: Date, required: true },
    late: { type: Boolean, required: true, default: false },
    submittedLate: { type: Boolean, required: true, default: false },
    overallState: { type: String, required: true, enum: CHECKLIST_RESULT_STATES },
    overallNote: { type: String, trim: true, maxlength: 2000 },
    itemResults: { type: [itemResultSchema], required: true },
    readings: { type: [readingResultSchema], required: true },
    notesActions: { type: String, trim: true, maxlength: 4000 },
    affectedServices: { type: String, trim: true, maxlength: 1000 },
    affectedUsers: { type: Number, min: 0 },
    actionsTakenKinds: { type: [String], default: undefined },
    idempotencyKey: { type: String, required: true, maxlength: 120 },
    seeded: { type: Boolean, required: true, default: false },
    isVoided: { type: Boolean, required: true, default: false },
    voided: {
      type: new Schema(
        {
          byId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          byName: { type: String, required: true, maxlength: 160 },
          at: { type: Date, required: true },
          reason: { type: String, required: true, maxlength: 1000 },
        },
        { _id: false },
      ),
    },
    voidExceptionOf: { type: Schema.Types.ObjectId, ref: 'ChecklistSubmission' },
    corrections: { type: [correctionOverlaySchema], default: [] },
    amendments: { type: [amendmentSchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

// Duplicate guard (FR-019/FR-051): one live submission per slot. Voided
// submissions are excluded so void-and-replace frees the slot (FR-046).
checklistSubmissionSchema.index(
  { areaCode: 1, templateCode: 1, serviceDate: 1, shift: 1 },
  { unique: true, partialFilterExpression: { isVoided: false } },
);
checklistSubmissionSchema.index(
  { performerId: 1, idempotencyKey: 1 },
  { unique: true },
);
checklistSubmissionSchema.index({ serviceDate: -1, areaCode: 1 });
checklistSubmissionSchema.index({ performerId: 1, serviceDate: -1 });
checklistSubmissionSchema.index({ 'itemResults.deviceId': 1, serviceDate: -1 });

export const ChecklistSubmission =
  (models.ChecklistSubmission as Model<IChecklistSubmission> | undefined) ??
  model<IChecklistSubmission>('ChecklistSubmission', checklistSubmissionSchema);
