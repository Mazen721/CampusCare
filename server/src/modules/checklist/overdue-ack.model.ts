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
 * Manager acknowledgement of one overdue (missed, unexcused) slot
 * (spec 003 FR-050 amended). Global per slot — one acknowledgement
 * clears the strip entry for every manager; the slot itself stays
 * missed in reports, acknowledgement is visibility bookkeeping only.
 */
export interface IChecklistOverdueAcknowledgement {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  serviceDate: string;
  shift: ChecklistShift;
  ackedBy: Types.ObjectId;
  ackedByName: string;
  ackedByRole: string;
  ackedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const overdueAcknowledgementSchema =
  new Schema<IChecklistOverdueAcknowledgement>(
    {
      areaCode: { type: String, required: true, enum: CHECKLIST_AREA_CODES },
      templateCode: {
        type: String,
        required: true,
        enum: CHECKLIST_TEMPLATE_CODES,
      },
      serviceDate: {
        type: String,
        required: true,
        match: [/^\d{4}-\d{2}-\d{2}$/, 'serviceDate must be YYYY-MM-DD'],
      },
      shift: { type: String, required: true, enum: CHECKLIST_SHIFTS },
      ackedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      ackedByName: { type: String, required: true, maxlength: 160 },
      ackedByRole: { type: String, required: true, maxlength: 40 },
      ackedAt: { type: Date, required: true },
    },
    { timestamps: true, versionKey: false },
  );

overdueAcknowledgementSchema.index(
  { areaCode: 1, templateCode: 1, serviceDate: 1, shift: 1 },
  { unique: true },
);

export const ChecklistOverdueAcknowledgement =
  (models.ChecklistOverdueAcknowledgement as
    | Model<IChecklistOverdueAcknowledgement>
    | undefined) ??
  model<IChecklistOverdueAcknowledgement>(
    'ChecklistOverdueAcknowledgement',
    overdueAcknowledgementSchema,
  );
