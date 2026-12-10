import { z } from 'zod';
import {
  CHECKLIST_ACTION_KINDS,
  CHECKLIST_AREA_CODES,
  CHECKLIST_DEVICE_GRANULARITIES,
  CHECKLIST_EXPECTED_DOWNTIMES,
  CHECKLIST_FAULT_FINAL_STATUSES,
  CHECKLIST_FAULT_TYPES,
  CHECKLIST_IMPACT_DEGREES,
  CHECKLIST_RESULT_STATES,
  CHECKLIST_SHIFTS,
  CHECKLIST_TEMPLATE_CODES,
  CHECKLIST_WORK_IMPACTS,
  HANDOVER_ACCEPTANCE_MODES,
  HANDOVER_AREA_STATES,
  HANDOVER_KPI_KEYS,
  HANDOVER_STATUSES,
} from '../../config/constants';
import { isServiceDate } from '../../shared/utils/cairoTime';

const objectId = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Id is not valid');

const booleanQuery = z
  .enum(['true', 'false'])
  .optional()
  .transform((value) => (value === undefined ? undefined : value === 'true'));

const pageQuery = {
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
};

export const checklistAreaCodeParamSchema = z.object({
  code: z.enum(CHECKLIST_AREA_CODES),
});

export const relinkAreaSchema = z.object({
  locationId: objectId,
});

export const checklistDeviceIdParamSchema = z.object({
  id: objectId,
});

export const listDevicesQuerySchema = z.object({
  areaCode: z.enum(CHECKLIST_AREA_CODES).optional(),
  includeInactive: booleanQuery,
  ...pageQuery,
});

export const deviceHistoryQuerySchema = z.object({ ...pageQuery });

const deviceFields = {
  areaCode: z.enum(CHECKLIST_AREA_CODES),
  name: z.string().trim().min(1, 'Device name is required').max(160),
  nameAr: z.string().trim().min(1, 'Device name (Arabic) is required').max(160),
  category: z.string().trim().min(1, 'Category is required').max(120),
  categoryAr: z
    .string()
    .trim()
    .min(1, 'Category (Arabic) is required')
    .max(120),
  granularity: z.enum(CHECKLIST_DEVICE_GRANULARITIES),
  quantity: z.number().int().min(1).max(100_000).optional(),
  // Empty/absent model or serial becomes the «غير مسجل» sentinel in the
  // service layer (FR-060) — never stored blank.
  model: z.string().trim().max(160).optional(),
  serialNumber: z.string().trim().max(160).optional(),
  locationId: objectId.optional(),
  notes: z.string().trim().max(1000).optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
};

export const createDeviceSchema = z.object(deviceFields);

export const updateDeviceSchema = z
  .object({ ...deviceFields, isActive: z.boolean() })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update',
  });

// --- Phase 3: templates, submission, today board, history (T019–T024) ---

const serviceDate = z
  .string()
  .refine(isServiceDate, 'Date must be a valid YYYY-MM-DD calendar date');

export const checklistTemplateCodeParamSchema = z.object({
  code: z.enum(CHECKLIST_TEMPLATE_CODES),
});

export const checklistSubmissionIdParamSchema = z.object({
  id: objectId,
});

export const todayBoardQuerySchema = z.object({
  date: serviceDate.optional(),
});

const submissionItemAnswerSchema = z.object({
  itemKey: z.string().trim().min(1).max(120),
  state: z.enum(CHECKLIST_RESULT_STATES),
  note: z.string().trim().max(2000).optional(),
  downCount: z.number().int().min(0).max(100_000).optional(),
  critical: z.boolean().optional(),
  impactDegree: z.enum(CHECKLIST_IMPACT_DEGREES).optional(),
});

const submissionReadingAnswerSchema = z.object({
  readingKey: z.string().trim().min(1).max(80),
  value: z.number().finite(),
  note: z.string().trim().max(2000).optional(),
  critical: z.boolean().optional(),
  impactDegree: z.enum(CHECKLIST_IMPACT_DEGREES).optional(),
});

export const createSubmissionSchema = z.object({
  areaCode: z.enum(CHECKLIST_AREA_CODES),
  templateCode: z.enum(CHECKLIST_TEMPLATE_CODES),
  serviceDate,
  shift: z.enum(CHECKLIST_SHIFTS),
  inspectedAt: z.string().datetime({ offset: true }),
  templateVersion: z.number().int().min(1),
  registryFingerprint: z.string().trim().min(1).max(80),
  idempotencyKey: z.string().trim().min(8).max(120),
  itemResults: z.array(submissionItemAnswerSchema).min(1).max(200),
  readings: z.array(submissionReadingAnswerSchema).min(1).max(50),
  overallNote: z.string().trim().max(2000).optional(),
  notesActions: z.string().trim().max(4000).optional(),
  affectedServices: z.string().trim().max(1000).optional(),
  affectedUsers: z.number().int().min(0).max(1_000_000).optional(),
  actionsTakenKinds: z
    .array(z.enum(['RESTART', 'SERVICE_CHECK', 'LOG_REVIEW', 'WORKAROUND', 'ESCALATION', 'OTHER']))
    .max(6)
    .optional(),
});

export const listSubmissionsQuerySchema = z.object({
  areaCode: z.enum(CHECKLIST_AREA_CODES).optional(),
  templateCode: z.enum(CHECKLIST_TEMPLATE_CODES).optional(),
  shift: z.enum(CHECKLIST_SHIFTS).optional(),
  performerId: objectId.optional(),
  deviceId: objectId.optional(),
  from: serviceDate.optional(),
  to: serviceDate.optional(),
  hasCritical: booleanQuery,
  includeVoided: booleanQuery,
  ...pageQuery,
});

export type TodayBoardQuery = z.infer<typeof todayBoardQuerySchema>;
export type CreateSubmissionInput = z.infer<typeof createSubmissionSchema>;
export type ListSubmissionsQuery = z.infer<typeof listSubmissionsQuerySchema>;

export type RelinkAreaInput = z.infer<typeof relinkAreaSchema>;
export type ListDevicesQuery = z.infer<typeof listDevicesQuerySchema>;
export type DeviceHistoryQuery = z.infer<typeof deviceHistoryQuerySchema>;
export type CreateDeviceInput = z.infer<typeof createDeviceSchema>;
export type UpdateDeviceInput = z.infer<typeof updateDeviceSchema>;

// --- Phase 4: fault reports (T032/T033, FR-023/FR-024/FR-054) ---

export const checklistFaultIdParamSchema = z.object({
  id: objectId,
});

const faultActionTakenSchema = z.object({
  kind: z.enum(CHECKLIST_ACTION_KINDS),
  note: z.string().trim().max(2000).optional(),
});

/**
 * Manual fault body (MNU-DC-F-01 entered fields). `.strict()` rejects
 * body-supplied reporter fields (department/phone/email) and any other
 * unknown key — reporter data comes from the profile only (FR-054).
 */
export const createManualFaultSchema = z
  .object({
    areaCode: z.enum(CHECKLIST_AREA_CODES).optional(),
    deviceId: objectId.optional(),
    facilityItemKey: z.string().trim().min(1).max(120).optional(),
    locationId: objectId.optional(),
    faultType: z.enum(CHECKLIST_FAULT_TYPES),
    description: z.string().trim().min(1, 'Fault description is required').max(4000),
    occurredAt: z.string().datetime({ offset: true }),
    impactDegree: z.enum(CHECKLIST_IMPACT_DEGREES),
    affectedServices: z.string().trim().max(1000).optional(),
    actionsTaken: z.array(faultActionTakenSchema).max(6).optional(),
    affectedUsers: z.number().int().min(0).max(1_000_000).optional(),
    expectedDowntime: z.enum(CHECKLIST_EXPECTED_DOWNTIMES).optional(),
    workImpact: z.enum(CHECKLIST_WORK_IMPACTS).optional(),
    confirmOccurrenceAppend: z.boolean().optional(),
  })
  .strict()
  .refine((value) => !(value.deviceId && value.facilityItemKey), {
    message: 'Choose either a device or a facility item, not both',
  });

export const listFaultsQuerySchema = z.object({
  areaCode: z.enum(CHECKLIST_AREA_CODES).optional(),
  derivedStatus: z.enum(CHECKLIST_FAULT_FINAL_STATUSES).optional(),
  deviceId: objectId.optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  ...pageQuery,
});

export const assessFaultSchema = z
  .object({
    expectedDowntime: z.enum(CHECKLIST_EXPECTED_DOWNTIMES).nullable().optional(),
    workImpact: z.enum(CHECKLIST_WORK_IMPACTS).nullable().optional(),
    affectedUsers: z.number().int().min(0).max(1_000_000).nullable().optional(),
    impactDegree: z.enum(CHECKLIST_IMPACT_DEGREES).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to assess',
  });

export const escalateFaultSchema = z.object({
  note: z.string().trim().min(1, 'Escalation note is required').max(2000),
});

export const clearEscalationSchema = z.object({
  note: z.string().trim().max(2000).optional(),
});

export type CreateManualFaultInput = z.infer<typeof createManualFaultSchema>;
export type ListFaultsQuery = z.infer<typeof listFaultsQuerySchema>;
export type AssessFaultInput = z.infer<typeof assessFaultSchema>;

// --- Phase 5: excused, emergency, corrections, void, amendments, overdue ---

const slotIdentityFields = {
  areaCode: z.enum(CHECKLIST_AREA_CODES),
  templateCode: z.enum(CHECKLIST_TEMPLATE_CODES),
  serviceDate,
  shift: z.enum(CHECKLIST_SHIFTS),
};

export const excuseSlotSchema = z
  .object({
    ...slotIdentityFields,
    reason: z.string().trim().min(1, 'Excuse reason is required').max(1000),
  })
  .strict();

export const unexcuseSlotSchema = excuseSlotSchema;

export const createEmergencySubmissionSchema = createSubmissionSchema
  .extend({
    emergencyReason: z
      .string()
      .trim()
      .min(1, 'Emergency reason is required')
      .max(1000),
  })
  .strict();

export const createCorrectionSchema = z
  .object({
    reason: z.string().trim().min(1, 'Correction reason is required').max(2000),
    changes: z
      .array(
        z
          .object({
            fieldPath: z.string().trim().min(1).max(200),
            currentValue: z.unknown().optional(),
            proposedValue: z.unknown(),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict();

export const checklistCorrectionIdParamSchema = z.object({
  id: objectId,
});

export const listCorrectionsQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
  submissionId: objectId.optional(),
  ...pageQuery,
});

export const rejectCorrectionSchema = z
  .object({
    reason: z.string().trim().min(1, 'Rejection reason is required').max(2000),
  })
  .strict();

export const voidSubmissionSchema = z
  .object({
    reason: z.string().trim().min(1, 'Void reason is required').max(1000),
  })
  .strict();

export const createAmendmentSchema = z
  .object({
    text: z.string().trim().min(1, 'Amendment text is required').max(4000),
    raiseFault: z
      .object({
        description: z
          .string()
          .trim()
          .min(1, 'Fault description is required')
          .max(4000),
        impactDegree: z.enum(CHECKLIST_IMPACT_DEGREES),
        deviceId: objectId.optional(),
        facilityItemKey: z.string().trim().min(1).max(120).optional(),
      })
      .strict()
      .refine((value) => !(value.deviceId && value.facilityItemKey), {
        message: 'Choose either a device or a facility item, not both',
      })
      .optional(),
    reportAnnotation: z
      .object({
        text: z.string().trim().min(1).max(1000),
        appliesTo: z.enum(['DAILY', 'WEEKLY']),
      })
      .strict()
      .optional(),
  })
  .strict();

export const acknowledgeOverdueSchema = z
  .object({
    date: serviceDate.optional(),
    areaCode: z.enum(CHECKLIST_AREA_CODES).optional(),
    templateCode: z.enum(CHECKLIST_TEMPLATE_CODES).optional(),
    serviceDate: serviceDate.optional(),
    shift: z.enum(CHECKLIST_SHIFTS).optional(),
  })
  .strict()
  .refine(
    (value) =>
      Boolean(value.date) !==
      Boolean(
        value.areaCode && value.templateCode && value.serviceDate && value.shift,
      ),
    {
      message:
        'Provide either a date or a full slot identity (areaCode, templateCode, serviceDate, shift)',
    },
  );

export type ExcuseSlotInput = z.infer<typeof excuseSlotSchema>;
export type UnexcuseSlotInput = z.infer<typeof unexcuseSlotSchema>;
export type CreateEmergencySubmissionInput = z.infer<
  typeof createEmergencySubmissionSchema
>;
export type CreateCorrectionInput = z.infer<typeof createCorrectionSchema>;
export type ListCorrectionsQuery = z.infer<typeof listCorrectionsQuerySchema>;
export type CreateAmendmentInput = z.infer<typeof createAmendmentSchema>;
export type AcknowledgeOverdueInput = z.infer<typeof acknowledgeOverdueSchema>;

// --- Phase 6: handover minutes (T048–T049, FR-027–FR-030/FR-053) ---------

export const checklistHandoverIdParamSchema = z.object({
  id: objectId,
});

export const listHandoversQuerySchema = z.object({
  areaCode: z.enum(CHECKLIST_AREA_CODES).optional(),
  status: z.enum(HANDOVER_STATUSES).optional(),
  ...pageQuery,
});

const handoverPartySchema = z
  .object({
    userId: objectId.optional(),
    name: z.string().trim().min(1).max(160).optional(),
    nameAr: z.string().trim().min(1).max(160).optional(),
  })
  .strict()
  .refine((value) => Boolean(value.userId || value.name), {
    message: 'A party needs either an account or a recorded name',
  });

const handoverReceivingPartySchema = z
  .object({
    userId: objectId.optional(),
    name: z.string().trim().min(1).max(160).optional(),
    nameAr: z.string().trim().min(1).max(160).optional(),
    acceptanceMode: z.enum(HANDOVER_ACCEPTANCE_MODES),
  })
  .strict()
  .refine(
    (value) =>
      value.acceptanceMode === 'ACCOUNT'
        ? Boolean(value.userId)
        : Boolean(value.name && !value.userId),
    {
      message:
        'Account acceptance needs the receiver account; external-paper acceptance needs a named external party without an account',
    },
  );

const handoverDeviceConditionSchema = z
  .object({
    deviceId: objectId,
    condition: z.enum(CHECKLIST_RESULT_STATES),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

const handoverMaintenanceTaskSchema = z
  .object({
    taskKey: z.string().trim().min(1).max(80),
    done: z.boolean(),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

const handoverOperationalCheckSchema = z
  .object({
    checkKey: z.string().trim().min(1).max(80),
    state: z.enum(CHECKLIST_RESULT_STATES),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

const handoverKpiSchema = z
  .object({
    kpiKey: z.enum(HANDOVER_KPI_KEYS),
    value: z.number().finite(),
  })
  .strict();

const handoverFields = {
  issueDate: serviceDate,
  issuingParty: z.string().trim().min(1).max(240),
  assignmentReference: z.string().trim().max(240).optional(),
  handoverDate: serviceDate,
  receivingDate: serviceDate,
  department: z.string().trim().min(1).max(240),
  locationId: objectId.optional(),
  handingOver: handoverPartySchema,
  receiving: handoverReceivingPartySchema,
  recordType: z.string().trim().min(1).max(160),
  purpose: z.string().trim().min(1).max(1000),
  areaState: z.enum(HANDOVER_AREA_STATES),
  generalNotes: z.string().trim().max(4000).optional(),
  deviceConditions: z.array(handoverDeviceConditionSchema).max(500),
  maintenanceTasks: z.array(handoverMaintenanceTaskSchema).min(1).max(50),
  operationalChecks: z.array(handoverOperationalCheckSchema).min(1).max(50),
  kpis: z.array(handoverKpiSchema).min(1).max(10),
  kpiSourceNote: z.string().trim().min(1).max(2000),
  kpiPeriodStart: serviceDate,
  kpiPeriodEnd: serviceDate,
  undertakings: z.string().trim().max(4000).optional(),
  notesRecommendations: z.string().trim().max(4000).optional(),
};

export const createHandoverSchema = z
  .object({
    areaCode: z.enum(CHECKLIST_AREA_CODES),
    ...handoverFields,
  })
  .strict();

/**
 * Creator edit while pending. `areaCode` is deliberately absent: changing
 * area would invalidate the device/task/check sets, so a wrong-area record
 * is withdrawn and recreated. `deviceConditions` merges by deviceId in the
 * service, which is how a condition is set for a device added to the
 * registry after the draft was created (FR-053 amendment).
 */
export const updateHandoverSchema = z
  .object(handoverFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update',
  });

export const withdrawHandoverSchema = z
  .object({
    reason: z.string().trim().max(2000).optional(),
  })
  .strict();

export const rejectHandoverSchema = z
  .object({
    reason: z.string().trim().min(1, 'Rejection reason is required').max(2000),
  })
  .strict();

export const createHandoverAmendmentSchema = z
  .object({
    text: z.string().trim().min(1, 'Amendment text is required').max(4000),
  })
  .strict();

/** Empty-body actions (accept / clone / approve) still validate strictly. */
export const emptyHandoverActionSchema = z.object({}).strict();

export type ListHandoversQuery = z.infer<typeof listHandoversQuerySchema>;
export type CreateHandoverInput = z.infer<typeof createHandoverSchema>;
export type UpdateHandoverInput = z.infer<typeof updateHandoverSchema>;
export type WithdrawHandoverInput = z.infer<typeof withdrawHandoverSchema>;
export type RejectHandoverInput = z.infer<typeof rejectHandoverSchema>;
export type CreateHandoverAmendmentInput = z.infer<
  typeof createHandoverAmendmentSchema
>;

// --- Phase 7 reports (T054, FR-036/FR-037/FR-045) ---------------------------

export const dailyReportQuerySchema = z
  .object({
    date: serviceDate.optional(),
    areaCode: z.enum(CHECKLIST_AREA_CODES).optional(),
  })
  .strict();

export const weeklyReportQuerySchema = z
  .object({
    weekStart: serviceDate.optional(),
  })
  .strict();

export type DailyReportQueryInput = z.infer<typeof dailyReportQuerySchema>;
export type WeeklyReportQueryInput = z.infer<typeof weeklyReportQuerySchema>;
