import { Schema, model, models, type Model, type Types } from 'mongoose';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_RESULT_STATES,
  HANDOVER_ACCEPTANCE_MODES,
  HANDOVER_AREA_STATES,
  HANDOVER_KPI_KEYS,
  HANDOVER_STATUSES,
  ROLES,
  type ChecklistAreaCode,
  type ChecklistResultState,
  type HandoverAcceptanceMode,
  type HandoverAreaState,
  type HandoverKpiKey,
  type HandoverStatus,
  type Role,
} from '../../config/constants';

/**
 * Handover minutes — محضر استلام وتسلم (spec 003 FR-027–FR-030, FR-053).
 *
 * Draft device conditions are stored from creation; approval merges them
 * with the live registry and freezes the resulting custody snapshot, so an
 * approved record shows custody as approved, not as first drafted. Approved
 * records are immutable — later correction is an append-only manager/admin
 * amendment note, never an edit.
 */

export interface IHandoverParty {
  userId?: Types.ObjectId;
  name: string;
  nameAr?: string;
  role?: Role;
}

export interface IHandoverReceivingParty extends IHandoverParty {
  acceptance: {
    mode: HandoverAcceptanceMode;
    acceptedById?: Types.ObjectId;
    acceptedByName?: string;
    acceptedByNameAr?: string;
    acceptedAt?: Date;
  };
}

export interface IHandoverDeviceCondition {
  deviceId: Types.ObjectId;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  granularity: string;
  model: string;
  serialNumber: string;
  quantity?: number;
  /** Null only while drafting a device added after creation (FR-053). */
  condition?: ChecklistResultState | null;
  notes?: string;
  isActive: boolean;
  deactivated: boolean;
}

export interface IHandoverMaintenanceTask {
  taskKey: string;
  label: string;
  labelAr: string;
  done: boolean;
  notes?: string;
}

export interface IHandoverOperationalCheck {
  checkKey: string;
  label: string;
  labelAr: string;
  state: ChecklistResultState;
  notes?: string;
}

export interface IHandoverKpi {
  kpiKey: HandoverKpiKey;
  label: string;
  labelAr: string;
  value: number;
  unit: string;
  target: string;
  targetAr: string;
  attained: boolean;
  selfReported: true;
}

export interface IHandoverAmendment {
  authorId: Types.ObjectId;
  authorName: string;
  authorNameAr: string;
  authorRole: Role;
  at: Date;
  text: string;
}

export interface IHandoverRecord {
  number: string;
  areaCode: ChecklistAreaCode;
  status: HandoverStatus;
  createdBy: Types.ObjectId;
  createdByName: string;
  createdByNameAr: string;
  createdByRole: Role;
  clonedFromId?: Types.ObjectId;
  issueDate: string;
  issuingParty: string;
  assignmentReference?: string;
  handoverDate: string;
  receivingDate: string;
  department: string;
  locationId: Types.ObjectId;
  handingOver: IHandoverParty;
  receiving: IHandoverReceivingParty;
  recordType: string;
  purpose: string;
  areaState: HandoverAreaState;
  generalNotes?: string;
  deviceConditions: IHandoverDeviceCondition[];
  maintenanceTasks: IHandoverMaintenanceTask[];
  operationalChecks: IHandoverOperationalCheck[];
  kpis: IHandoverKpi[];
  kpiSourceNote: string;
  kpiPeriodStart: string;
  kpiPeriodEnd: string;
  undertakings?: string;
  notesRecommendations?: string;
  approval?: {
    approverId?: Types.ObjectId;
    approverName?: string;
    approverNameAr?: string;
    approverRole?: Role;
    at?: Date;
    decision?: 'APPROVED' | 'REJECTED';
    rejectionReason?: string;
  };
  withdrawn?: {
    byId: Types.ObjectId;
    byName: string;
    byNameAr: string;
    at: Date;
    reason?: string;
  };
  amendments: IHandoverAmendment[];
  seeded: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const partySchema = new Schema<IHandoverParty>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    nameAr: { type: String, trim: true, maxlength: 160 },
    role: { type: String, enum: ROLES },
  },
  { _id: false },
);

const receivingPartySchema = new Schema<IHandoverReceivingParty>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    nameAr: { type: String, trim: true, maxlength: 160 },
    role: { type: String, enum: ROLES },
    acceptance: {
      type: new Schema(
        {
          mode: {
            type: String,
            required: true,
            enum: HANDOVER_ACCEPTANCE_MODES,
          },
          acceptedById: { type: Schema.Types.ObjectId, ref: 'User' },
          acceptedByName: { type: String, trim: true, maxlength: 160 },
          acceptedByNameAr: { type: String, trim: true, maxlength: 160 },
          acceptedAt: { type: Date },
        },
        { _id: false },
      ),
      required: true,
    },
  },
  { _id: false },
);

const deviceConditionSchema = new Schema<IHandoverDeviceCondition>(
  {
    deviceId: { type: Schema.Types.ObjectId, ref: 'ChecklistDevice', required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    nameAr: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, required: true, trim: true, maxlength: 120 },
    categoryAr: { type: String, required: true, trim: true, maxlength: 120 },
    granularity: { type: String, required: true, trim: true, maxlength: 20 },
    model: { type: String, required: true, trim: true, maxlength: 160 },
    serialNumber: { type: String, required: true, trim: true, maxlength: 160 },
    quantity: { type: Number, min: 1 },
    condition: {
      type: String,
      enum: [...CHECKLIST_RESULT_STATES, null],
      default: null,
    },
    notes: { type: String, trim: true, maxlength: 2000 },
    isActive: { type: Boolean, required: true, default: true },
    deactivated: { type: Boolean, required: true, default: false },
  },
  { _id: false },
);

const maintenanceTaskSchema = new Schema<IHandoverMaintenanceTask>(
  {
    taskKey: { type: String, required: true, trim: true, maxlength: 80 },
    label: { type: String, required: true, trim: true, maxlength: 240 },
    labelAr: { type: String, required: true, trim: true, maxlength: 240 },
    done: { type: Boolean, required: true },
    notes: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const operationalCheckSchema = new Schema<IHandoverOperationalCheck>(
  {
    checkKey: { type: String, required: true, trim: true, maxlength: 80 },
    label: { type: String, required: true, trim: true, maxlength: 240 },
    labelAr: { type: String, required: true, trim: true, maxlength: 240 },
    state: { type: String, required: true, enum: CHECKLIST_RESULT_STATES },
    notes: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const kpiSchema = new Schema<IHandoverKpi>(
  {
    kpiKey: { type: String, required: true, enum: HANDOVER_KPI_KEYS },
    label: { type: String, required: true, trim: true, maxlength: 160 },
    labelAr: { type: String, required: true, trim: true, maxlength: 160 },
    value: { type: Number, required: true },
    unit: { type: String, required: true, trim: true, maxlength: 20 },
    target: { type: String, required: true, trim: true, maxlength: 80 },
    targetAr: { type: String, required: true, trim: true, maxlength: 80 },
    attained: { type: Boolean, required: true },
    selfReported: { type: Boolean, required: true, default: true },
  },
  { _id: false },
);

const amendmentSchema = new Schema<IHandoverAmendment>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    authorName: { type: String, required: true, trim: true, maxlength: 160 },
    authorNameAr: { type: String, required: true, trim: true, maxlength: 160 },
    authorRole: { type: String, required: true, enum: ROLES },
    at: { type: Date, required: true },
    text: { type: String, required: true, trim: true, maxlength: 4000 },
  },
  { _id: false },
);

const serviceDate = {
  type: String,
  required: true,
  match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'] as [RegExp, string],
};

const handoverRecordSchema = new Schema<IHandoverRecord>(
  {
    number: { type: String, required: true, unique: true, trim: true },
    areaCode: { type: String, required: true, enum: CHECKLIST_AREA_CODES },
    status: {
      type: String,
      required: true,
      enum: HANDOVER_STATUSES,
      default: 'PENDING_APPROVAL',
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdByName: { type: String, required: true, trim: true, maxlength: 160 },
    createdByNameAr: { type: String, required: true, trim: true, maxlength: 160 },
    createdByRole: { type: String, required: true, enum: ROLES },
    clonedFromId: { type: Schema.Types.ObjectId, ref: 'HandoverRecord' },
    issueDate: serviceDate,
    issuingParty: { type: String, required: true, trim: true, maxlength: 240 },
    assignmentReference: { type: String, trim: true, maxlength: 240 },
    handoverDate: serviceDate,
    receivingDate: serviceDate,
    department: { type: String, required: true, trim: true, maxlength: 240 },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    handingOver: { type: partySchema, required: true },
    receiving: { type: receivingPartySchema, required: true },
    recordType: { type: String, required: true, trim: true, maxlength: 160 },
    purpose: { type: String, required: true, trim: true, maxlength: 1000 },
    areaState: { type: String, required: true, enum: HANDOVER_AREA_STATES },
    generalNotes: { type: String, trim: true, maxlength: 4000 },
    deviceConditions: { type: [deviceConditionSchema], default: [] },
    maintenanceTasks: { type: [maintenanceTaskSchema], default: [] },
    operationalChecks: { type: [operationalCheckSchema], default: [] },
    kpis: { type: [kpiSchema], default: [] },
    kpiSourceNote: { type: String, required: true, trim: true, maxlength: 2000 },
    kpiPeriodStart: serviceDate,
    kpiPeriodEnd: serviceDate,
    undertakings: { type: String, trim: true, maxlength: 4000 },
    notesRecommendations: { type: String, trim: true, maxlength: 4000 },
    approval: {
      type: new Schema(
        {
          approverId: { type: Schema.Types.ObjectId, ref: 'User' },
          approverName: { type: String, trim: true, maxlength: 160 },
          approverNameAr: { type: String, trim: true, maxlength: 160 },
          approverRole: { type: String, enum: ROLES },
          at: { type: Date },
          decision: { type: String, enum: ['APPROVED', 'REJECTED'] },
          rejectionReason: { type: String, trim: true, maxlength: 2000 },
        },
        { _id: false },
      ),
      default: undefined,
    },
    withdrawn: {
      type: new Schema(
        {
          byId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          byName: { type: String, required: true, trim: true, maxlength: 160 },
          byNameAr: { type: String, required: true, trim: true, maxlength: 160 },
          at: { type: Date, required: true },
          reason: { type: String, trim: true, maxlength: 2000 },
        },
        { _id: false },
      ),
      default: undefined,
    },
    amendments: { type: [amendmentSchema], default: [] },
    seeded: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

handoverRecordSchema.index({ areaCode: 1, createdAt: -1 });
handoverRecordSchema.index({ status: 1, createdAt: -1 });
handoverRecordSchema.index({ createdBy: 1, createdAt: -1 });

export const HandoverRecord =
  (models.HandoverRecord as Model<IHandoverRecord> | undefined) ??
  model<IHandoverRecord>('HandoverRecord', handoverRecordSchema);
