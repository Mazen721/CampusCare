import { Schema, model, models, type Model, type Types } from 'mongoose';
import {
  CHECKLIST_ACTION_KINDS,
  CHECKLIST_AREA_CODES,
  CHECKLIST_EXPECTED_DOWNTIMES,
  CHECKLIST_FAULT_SOURCES,
  CHECKLIST_FAULT_TYPES,
  CHECKLIST_IMPACT_DEGREES,
  CHECKLIST_WORK_IMPACTS,
  ROLES,
  type ChecklistActionKind,
  type ChecklistAreaCode,
  type ChecklistExpectedDowntime,
  type ChecklistFaultSource,
  type ChecklistFaultType,
  type ChecklistImpactDegree,
  type ChecklistWorkImpact,
  type Role,
} from '../../config/constants';

/**
 * Fault report MNU-DC-F-01 (spec 003 Phase 4, T029). There is deliberately
 * no stored final-status field: status is derived on read from the linked
 * maintenance request (FR-064), so it can never drift from the workflow.
 * `openFaultKey` is the stored uniqueness key for the persistent-fault
 * rule (FR-047 amended): present while the linked request is open
 * (including COMPLETED awaiting confirmation), cleared by the transition
 * writers on closure/rejection/created-in-error. Escalation history is
 * append-only (`escalations[]`); the current escalation derives from the
 * latest open event.
 */

export interface IFaultReporter {
  userId: Types.ObjectId;
  name: string;
  nameAr: string;
  role: Role;
  department?: string;
  departmentAr?: string;
  internalPhone?: string;
  email?: string;
}

export interface IFaultActionTaken {
  kind: ChecklistActionKind;
  note?: string;
}

export interface IFaultImpact {
  /** Null = not assessed yet; printed blank/«لم يُقيَّم بعد» (FR-063). */
  affectedUsers: number | null;
  expectedDowntime: ChecklistExpectedDowntime | null;
  workImpact: ChecklistWorkImpact | null;
  assessedBy?: Types.ObjectId;
  assessedByName?: string;
  assessedAt?: Date;
}

export interface IFaultOccurrence {
  at: Date;
  checklistSubmissionId?: Types.ObjectId;
  note: string;
  stateSnapshot?: string;
  readingSnapshot?: string;
  reportedBy: Types.ObjectId;
  reportedByName: string;
  reportedByNameAr?: string;
}

export interface IFaultEscalationEvent {
  action: 'ESCALATED' | 'CLEARED';
  byId: Types.ObjectId;
  byName: string;
  byNameAr?: string;
  byRole: string;
  at: Date;
  note?: string;
}

export interface IFaultReport {
  number: string;
  documentCode: 'MNU-DC-F-01';
  source: ChecklistFaultSource;
  areaCode?: ChecklistAreaCode;
  deviceId?: Types.ObjectId;
  facilityItemKey?: string;
  /** Subject snapshot so lists render without joins and history survives renames. */
  subjectLabel: string;
  subjectLabelAr: string;
  checklistSubmissionId?: Types.ObjectId;
  previousFaultReportId?: Types.ObjectId;
  maintenanceRequestId: Types.ObjectId;
  /** Present only while open; partial unique index enforces one open fault. */
  openFaultKey?: string;
  reporter: IFaultReporter;
  faultType: ChecklistFaultType;
  description: string;
  occurredAt: Date;
  impactDegree: ChecklistImpactDegree;
  affectedServices?: string;
  actionsTaken: IFaultActionTaken[];
  impact: IFaultImpact;
  occurrences: IFaultOccurrence[];
  escalations: IFaultEscalationEvent[];
  lastAgeNotifiedAt?: Date;
  createdInError?: { at: Date; correctionId?: Types.ObjectId };
  seeded: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const reporterSchema = new Schema<IFaultReporter>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, maxlength: 160 },
    nameAr: { type: String, required: true, maxlength: 160 },
    role: { type: String, required: true, enum: ROLES },
    department: { type: String, trim: true, maxlength: 160 },
    departmentAr: { type: String, trim: true, maxlength: 160 },
    internalPhone: { type: String, trim: true, maxlength: 40 },
    email: { type: String, trim: true, maxlength: 254 },
  },
  { _id: false },
);

const actionTakenSchema = new Schema<IFaultActionTaken>(
  {
    kind: { type: String, required: true, enum: CHECKLIST_ACTION_KINDS },
    note: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const impactSchema = new Schema<IFaultImpact>(
  {
    affectedUsers: { type: Number, min: 0, default: null },
    expectedDowntime: {
      type: String,
      enum: [...CHECKLIST_EXPECTED_DOWNTIMES, null],
      default: null,
    },
    workImpact: {
      type: String,
      enum: [...CHECKLIST_WORK_IMPACTS, null],
      default: null,
    },
    assessedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    assessedByName: { type: String, maxlength: 160 },
    assessedAt: { type: Date },
  },
  { _id: false },
);

const occurrenceSchema = new Schema<IFaultOccurrence>(
  {
    at: { type: Date, required: true },
    checklistSubmissionId: {
      type: Schema.Types.ObjectId,
      ref: 'ChecklistSubmission',
    },
    note: { type: String, required: true, trim: true, maxlength: 4000 },
    stateSnapshot: { type: String, maxlength: 200 },
    readingSnapshot: { type: String, maxlength: 200 },
    reportedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reportedByName: { type: String, required: true, maxlength: 160 },
    reportedByNameAr: { type: String, maxlength: 160 },
  },
  { _id: false },
);

const escalationEventSchema = new Schema<IFaultEscalationEvent>(
  {
    action: { type: String, required: true, enum: ['ESCALATED', 'CLEARED'] },
    byId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    byName: { type: String, required: true, maxlength: 160 },
    byNameAr: { type: String, maxlength: 160 },
    byRole: { type: String, required: true, maxlength: 40 },
    at: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const faultReportSchema = new Schema<IFaultReport>(
  {
    number: { type: String, required: true, unique: true, maxlength: 20 },
    documentCode: {
      type: String,
      required: true,
      enum: ['MNU-DC-F-01'],
      default: 'MNU-DC-F-01',
    },
    source: { type: String, required: true, enum: CHECKLIST_FAULT_SOURCES },
    areaCode: { type: String, enum: CHECKLIST_AREA_CODES },
    deviceId: { type: Schema.Types.ObjectId, ref: 'ChecklistDevice' },
    facilityItemKey: { type: String, trim: true, maxlength: 120 },
    subjectLabel: { type: String, required: true, maxlength: 200 },
    subjectLabelAr: { type: String, required: true, maxlength: 200 },
    checklistSubmissionId: {
      type: Schema.Types.ObjectId,
      ref: 'ChecklistSubmission',
    },
    previousFaultReportId: { type: Schema.Types.ObjectId, ref: 'FaultReport' },
    maintenanceRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'MaintenanceRequest',
      required: true,
    },
    openFaultKey: { type: String, maxlength: 200 },
    reporter: { type: reporterSchema, required: true },
    faultType: { type: String, required: true, enum: CHECKLIST_FAULT_TYPES },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    occurredAt: { type: Date, required: true },
    impactDegree: {
      type: String,
      required: true,
      enum: CHECKLIST_IMPACT_DEGREES,
    },
    affectedServices: { type: String, trim: true, maxlength: 1000 },
    actionsTaken: { type: [actionTakenSchema], default: [] },
    impact: { type: impactSchema, required: true },
    occurrences: { type: [occurrenceSchema], default: [] },
    escalations: { type: [escalationEventSchema], default: [] },
    lastAgeNotifiedAt: { type: Date },
    createdInError: {
      type: new Schema(
        {
          at: { type: Date, required: true },
          correctionId: { type: Schema.Types.ObjectId },
        },
        { _id: false },
      ),
    },
    seeded: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, versionKey: false },
);

faultReportSchema.index({ maintenanceRequestId: 1 }, { unique: true });
// One open fault per device/facility item (FR-047 amended). The key is
// removed (not nulled) when the fault closes, so closed faults never
// collide in the partial index.
faultReportSchema.index(
  { openFaultKey: 1 },
  { unique: true, partialFilterExpression: { openFaultKey: { $exists: true } } },
);
faultReportSchema.index({ deviceId: 1, createdAt: -1 });
faultReportSchema.index({ facilityItemKey: 1, areaCode: 1, createdAt: -1 });
faultReportSchema.index({ checklistSubmissionId: 1 });
faultReportSchema.index({ areaCode: 1, createdAt: -1 });

export const FaultReport =
  (models.FaultReport as Model<IFaultReport> | undefined) ??
  model<IFaultReport>('FaultReport', faultReportSchema);
