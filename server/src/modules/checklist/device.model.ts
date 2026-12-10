import { Schema, model, models, type Model, type Types } from 'mongoose';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_DEVICE_GRANULARITIES,
  type ChecklistAreaCode,
  type ChecklistDeviceGranularity,
} from '../../config/constants';

/**
 * Explicit sentinel for an unknown model/serial number (FR-060): printed as
 * «غير مسجل / not recorded», never a silent blank.
 */
export const CHECKLIST_NOT_RECORDED = 'غير مسجل';

/**
 * Device/system registry row for one checklist area (spec 003 FR-005).
 * Granularity follows FR-060: individually custodied equipment is a UNIT row;
 * a homogeneous fleet is one ROLLUP row carrying a quantity. Deactivation
 * only — there is no hard delete, so check history stays resolvable.
 */
export interface IChecklistDevice {
  areaCode: ChecklistAreaCode;
  name: string;
  nameAr: string;
  category: string;
  /** Required (FR-062): every printable field carries an Arabic label. */
  categoryAr: string;
  granularity: ChecklistDeviceGranularity;
  quantity: number;
  model: string;
  serialNumber: string;
  locationId: Types.ObjectId;
  isActive: boolean;
  notes?: string;
  sortOrder: number;
  seeded: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const checklistDeviceSchema = new Schema<IChecklistDevice>(
  {
    areaCode: { type: String, required: true, enum: CHECKLIST_AREA_CODES },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    nameAr: { type: String, required: true, trim: true, maxlength: 160 },
    category: { type: String, required: true, trim: true, maxlength: 120 },
    categoryAr: { type: String, required: true, trim: true, maxlength: 120 },
    granularity: {
      type: String,
      required: true,
      enum: CHECKLIST_DEVICE_GRANULARITIES,
    },
    quantity: { type: Number, required: true, default: 1, min: 1 },
    model: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      default: CHECKLIST_NOT_RECORDED,
    },
    serialNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      default: CHECKLIST_NOT_RECORDED,
    },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    isActive: { type: Boolean, default: true },
    notes: { type: String, trim: true, maxlength: 1000 },
    sortOrder: { type: Number, default: 0, min: 0 },
    seeded: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

checklistDeviceSchema.index({ areaCode: 1, isActive: 1, sortOrder: 1 });
checklistDeviceSchema.index({ areaCode: 1, name: 1 }, { unique: true });

export const ChecklistDevice =
  (models.ChecklistDevice as Model<IChecklistDevice> | undefined) ??
  model<IChecklistDevice>('ChecklistDevice', checklistDeviceSchema);
