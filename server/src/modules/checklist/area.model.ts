import { Schema, model, models, type Model, type Types } from 'mongoose';
import {
  CHECKLIST_AREA_CODES,
  type ChecklistAreaCode,
} from '../../config/constants';

/**
 * One of exactly two checklist areas (spec 003 data-model). Rows are created
 * by the idempotent bootstrap (production) or the demo seed; there is no
 * create/delete API — only the linked location is editable (manager/admin).
 */
export interface IChecklistArea {
  code: ChecklistAreaCode;
  name: string;
  nameAr: string;
  locationId: Types.ObjectId;
  isActive: boolean;
  /** Africa/Cairo calendar date (YYYY-MM-DD) the module started for this area. */
  moduleStartDate: string;
  createdAt: Date;
  updatedAt: Date;
}

const checklistAreaSchema = new Schema<IChecklistArea>(
  {
    code: { type: String, required: true, enum: CHECKLIST_AREA_CODES, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    nameAr: { type: String, required: true, trim: true, maxlength: 120 },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    isActive: { type: Boolean, default: true },
    moduleStartDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'moduleStartDate must be YYYY-MM-DD'],
    },
  },
  { timestamps: true, versionKey: false },
);

export const ChecklistArea =
  (models.ChecklistArea as Model<IChecklistArea> | undefined) ??
  model<IChecklistArea>('ChecklistArea', checklistAreaSchema);
