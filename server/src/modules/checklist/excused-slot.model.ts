import { Schema, model, models, type Model, type Types } from 'mongoose';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_SHIFTS,
  CHECKLIST_TEMPLATE_CODES,
  type ChecklistAreaCode,
  type ChecklistShift,
  type ChecklistTemplateCode,
} from '../../config/constants';

/**
 * Manager ruling excusing one expected slot (spec 003 FR-042, data-model).
 * The model lands with Phase 3 because the today board and the submission
 * refusal already derive from it; the excuse/un-excuse endpoints are
 * Phase 5. Excused slots leave compliance denominators, show separately,
 * and accept no submission while excused.
 */
export interface IChecklistExcusedSlot {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  serviceDate: string;
  shift: ChecklistShift;
  reason: string;
  excusedBy: Types.ObjectId;
  excusedByName: string;
  excusedByRole: string;
  excusedAt: Date;
  unexcused?: { byId: Types.ObjectId; byName: string; at: Date; reason: string };
  seeded: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const excusedSlotSchema = new Schema<IChecklistExcusedSlot>(
  {
    areaCode: { type: String, required: true, enum: CHECKLIST_AREA_CODES },
    templateCode: { type: String, required: true, enum: CHECKLIST_TEMPLATE_CODES },
    serviceDate: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'serviceDate must be YYYY-MM-DD'],
    },
    shift: { type: String, required: true, enum: CHECKLIST_SHIFTS },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    excusedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    excusedByName: { type: String, required: true, maxlength: 160 },
    excusedByRole: { type: String, required: true, maxlength: 40 },
    excusedAt: { type: Date, required: true },
    unexcused: {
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
    seeded: { type: Boolean, required: true, default: false },
  },
  { timestamps: true, versionKey: false },
);

excusedSlotSchema.index(
  { areaCode: 1, templateCode: 1, serviceDate: 1, shift: 1 },
  { unique: true },
);

export const ChecklistExcusedSlot =
  (models.ChecklistExcusedSlot as Model<IChecklistExcusedSlot> | undefined) ??
  model<IChecklistExcusedSlot>('ChecklistExcusedSlot', excusedSlotSchema);
