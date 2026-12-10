// Daily-checklist enums mirrored from server/src/config/constants.ts
// (spec 003 data-model). Labels live in i18n under `checklist.*` /
// `enums.checklist*`; reference data arrives via the role-gated
// GET /checklist/reference endpoint in Phase 2, never via /meta.

export const CHECKLIST_AREA_CODES = ['DATA_CENTER', 'CCTV_ROOM'] as const;
export type ChecklistAreaCode = (typeof CHECKLIST_AREA_CODES)[number];

export const CHECKLIST_TEMPLATE_CODES = [
  'DC_RECEIVING',
  'DC_MAINTENANCE',
  'CCTV_RECEIVING',
] as const;
export type ChecklistTemplateCode = (typeof CHECKLIST_TEMPLATE_CODES)[number];

export const CHECKLIST_SHIFTS = ['MORNING', 'EVENING'] as const;
export type ChecklistShift = (typeof CHECKLIST_SHIFTS)[number];

/** Africa/Cairo shift windows (FR-034). */
export const CHECKLIST_SHIFT_WINDOWS: Record<
  ChecklistShift,
  { startHour: number; endHour: number }
> = {
  MORNING: { startHour: 8, endHour: 16 },
  EVENING: { startHour: 16, endHour: 24 },
};

export const CHECKLIST_RESULT_STATES = ['OK', 'PARTIAL', 'DOWN'] as const;
export type ChecklistResultState = (typeof CHECKLIST_RESULT_STATES)[number];

export const CHECKLIST_EXPECTED_STATES = [
  'DONE',
  'PENDING',
  'MISSED',
  'EXCUSED',
  'NOT_EXPECTED',
] as const;
export type ChecklistExpectedState = (typeof CHECKLIST_EXPECTED_STATES)[number];

export const CHECKLIST_FAULT_TYPES = [
  'SERVER',
  'STORAGE',
  'NETWORK',
  'FIREWALL',
  'BACKUP',
  'COOLING',
  'UPS',
  'OTHER',
] as const;
export type ChecklistFaultType = (typeof CHECKLIST_FAULT_TYPES)[number];

export const CHECKLIST_IMPACT_DEGREES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type ChecklistImpactDegree = (typeof CHECKLIST_IMPACT_DEGREES)[number];

export const CHECKLIST_FAULT_FINAL_STATUSES = [
  'IN_QUEUE',
  'IN_PROGRESS',
  'RESOLVED',
  'ESCALATED',
  'CLOSED',
  'CREATED_IN_ERROR',
] as const;
export type ChecklistFaultFinalStatus =
  (typeof CHECKLIST_FAULT_FINAL_STATUSES)[number];

export const HANDOVER_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type HandoverStatus = (typeof HANDOVER_STATUSES)[number];

export const CORRECTION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type CorrectionStatus = (typeof CORRECTION_STATUSES)[number];

/**
 * The five expected daily slots (FR-034): receiving in both shifts for both
 * areas, DC maintenance in the morning only. Schedule presentation only;
 * live slot states arrive with the Phase 3 today board.
 */
export interface ExpectedSlot {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  shift: ChecklistShift;
}

export const EXPECTED_DAILY_SLOTS: ExpectedSlot[] = [
  { areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'MORNING' },
  { areaCode: 'DATA_CENTER', templateCode: 'DC_MAINTENANCE', shift: 'MORNING' },
  { areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'MORNING' },
  { areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'EVENING' },
  { areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'EVENING' },
];

// --- Phase 2 device registry (spec 003 T016) -------------------------------

/**
 * Sentinel stored by the server for model/serialNumber when the value was
 * never recorded on the source forms; rendered as «غير مسجل» / "Not
 * recorded" (muted), never as a real custody value.
 */
export const DEVICE_NOT_RECORDED = 'غير مسجل';

export const CHECKLIST_DEVICE_GRANULARITIES = ['UNIT', 'ROLLUP'] as const;
export type ChecklistDeviceGranularity =
  (typeof CHECKLIST_DEVICE_GRANULARITIES)[number];

/** i18n label keys per enum value, so pages never hand-roll label maps. */
export const CHECKLIST_AREA_LABEL_KEYS: Record<ChecklistAreaCode, string> = {
  DATA_CENTER: 'checklist.areaDataCenter',
  CCTV_ROOM: 'checklist.areaCctvRoom',
};

export const CHECKLIST_TEMPLATE_LABEL_KEYS: Record<ChecklistTemplateCode, string> = {
  DC_RECEIVING: 'checklist.templateDcReceiving',
  DC_MAINTENANCE: 'checklist.templateDcMaintenance',
  CCTV_RECEIVING: 'checklist.templateCctvReceiving',
};

export const CHECKLIST_SHIFT_LABEL_KEYS: Record<ChecklistShift, string> = {
  MORNING: 'checklist.morningShift',
  EVENING: 'checklist.eveningShift',
};

export const CHECKLIST_GRANULARITY_LABEL_KEYS: Record<
  ChecklistDeviceGranularity,
  string
> = {
  UNIT: 'checklist.granularityUnit',
  ROLLUP: 'checklist.granularityRollup',
};

export const CHECKLIST_RESULT_STATE_LABEL_KEYS: Record<ChecklistResultState, string> = {
  OK: 'checklist.resultStateOk',
  PARTIAL: 'checklist.resultStatePartial',
  DOWN: 'checklist.resultStateDown',
};

export interface ChecklistAreaLocation {
  id: string;
  buildingName: string;
  buildingNameAr?: string;
  floor: string;
  floorAr?: string;
  room: string;
  roomAr?: string;
  locationType?: string;
  description?: string;
  descriptionAr?: string;
  isActive?: boolean;
}

export interface ChecklistArea {
  id: string;
  code: ChecklistAreaCode;
  name: string;
  nameAr: string;
  isActive: boolean;
  moduleStartDate: string | null;
  location: ChecklistAreaLocation | null;
  deviceCount: number;
  activeDeviceCount: number;
}

export interface ChecklistDevice {
  id: string;
  areaCode: ChecklistAreaCode;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  granularity: ChecklistDeviceGranularity;
  quantity: number;
  model: string;
  serialNumber: string;
  locationId: string | null;
  isActive: boolean;
  notes?: string | null;
  sortOrder: number;
  seeded?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateChecklistDeviceInput {
  areaCode: ChecklistAreaCode;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  granularity: ChecklistDeviceGranularity;
  quantity?: number;
  model?: string;
  serialNumber?: string;
  notes?: string;
  sortOrder?: number;
}

export type UpdateChecklistDeviceInput = Partial<CreateChecklistDeviceInput> & {
  isActive?: boolean;
};

/** A check slot the device belongs to right now (FR-007 entry point). */
export interface DeviceCurrentCheck {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  shift: ChecklistShift;
  serviceDate: string;
  href: string;
}

/**
 * One past check result for a device. Entries stay empty until the daily
 * checks land (Phase 3/4); fields are optional so the history page renders
 * whatever shape arrives without a client change.
 */
export interface DeviceHistoryEntry {
  id?: string;
  serviceDate?: string;
  date?: string;
  createdAt?: string;
  title?: string;
  templateCode?: ChecklistTemplateCode;
  shift?: ChecklistShift;
  state?: string;
  resultState?: string;
  overallState?: string;
  performedByName?: string;
  notes?: string;
}

export interface DeviceHistory {
  device: ChecklistDevice;
  entries: DeviceHistoryEntry[];
  faults?: ChecklistFault[];
  page: number;
  limit: number;
  total: number;
  currentChecks: DeviceCurrentCheck[];
}

// --- Phase 3 templates, submission, today board, history (T019–T026) -------

export interface ChecklistTemplateSection {
  sectionKey: string;
  label: string;
  labelAr: string;
}

export interface ChecklistTemplateDeviceItem {
  itemKey: string;
  kind: 'DEVICE';
  deviceId: string;
  label: string;
  labelAr: string;
  category: string;
  categoryAr: string;
  granularity: ChecklistDeviceGranularity;
  quantity: number;
  sectionKey: string;
}

export interface ChecklistTemplateFacilityItem {
  itemKey: string;
  label: string;
  labelAr: string;
  sectionKey: string;
}

export interface ChecklistTemplateReading {
  readingKey: string;
  label: string;
  labelAr: string;
  sectionKey: string;
  unit: string;
  bandMin: number;
  bandMax: number;
  allowedMin?: number;
  allowedMax?: number;
}

export interface ChecklistTemplate {
  code: ChecklistTemplateCode;
  areaCode: ChecklistAreaCode;
  label: string;
  labelAr: string;
  areaLabel: string;
  areaLabelAr: string;
  shifts: ChecklistShift[];
  templateVersion: number;
  registryFingerprint: string;
  sections: ChecklistTemplateSection[];
  deviceItems: ChecklistTemplateDeviceItem[];
  facilityItems: ChecklistTemplateFacilityItem[];
  readings: ChecklistTemplateReading[];
}

export interface ChecklistItemAnswer {
  itemKey: string;
  state: ChecklistResultState;
  note?: string;
  downCount?: number;
  critical?: boolean;
  impactDegree?: ChecklistImpactDegree;
}

export interface ChecklistReadingAnswer {
  readingKey: string;
  value: number;
  note?: string;
  critical?: boolean;
  impactDegree?: ChecklistImpactDegree;
}

export interface CreateChecklistSubmissionInput {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  serviceDate: string;
  shift: ChecklistShift;
  inspectedAt: string;
  templateVersion: number;
  registryFingerprint: string;
  idempotencyKey: string;
  itemResults: ChecklistItemAnswer[];
  readings: ChecklistReadingAnswer[];
  overallNote?: string;
  notesActions?: string;
}

export interface ChecklistSubmissionSummary {
  id: string;
  number: string;
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  templateLabel: string;
  templateLabelAr: string;
  serviceDate: string;
  shift: ChecklistShift;
  performerId: string;
  performerName: string;
  performerNameAr: string;
  performerRole: string;
  emergency: boolean;
  inspectedAt: string;
  submittedAt: string;
  late: boolean;
  submittedLate: boolean;
  overallState: ChecklistResultState;
  criticalCount: number;
  seeded: boolean;
  voided: { byName: string; at: string; reason: string } | null;
  hasCorrections: boolean;
  voidReplacement?: boolean;
}

export interface ChecklistSubmissionItemResult {
  itemKey: string;
  kind: 'DEVICE' | 'FACILITY';
  deviceId: string | null;
  label: string;
  labelAr: string;
  state: ChecklistResultState;
  note: string | null;
  quantity: number | null;
  downCount: number | null;
  critical: boolean;
  isCriticalFinding: boolean;
  impactDegree: ChecklistImpactDegree | null;
  faultReportId: string | null;
}

export interface ChecklistSubmissionReadingResult {
  readingKey: string;
  label: string;
  labelAr: string;
  value: number;
  unit: string;
  allowedMin: number | null;
  allowedMax: number | null;
  inRange: boolean;
  note: string | null;
  critical: boolean;
  isCriticalFinding: boolean;
  impactDegree: ChecklistImpactDegree | null;
  faultReportId: string | null;
}

export interface ChecklistSubmissionDetail extends ChecklistSubmissionSummary {
  templateVersion: number;
  emergencyReason: string | null;
  overallNote: string | null;
  notesActions: string | null;
  itemResults: ChecklistSubmissionItemResult[];
  readings: ChecklistSubmissionReadingResult[];
  corrections: Array<{
    fieldPath: string;
    originalValue?: unknown;
    correctedValue: unknown;
    at: string;
  }>;
  amendments?: Array<{
    authorName: string;
    authorNameAr: string;
    authorRole: string;
    at: string;
    text: string;
    raisedFaultReportId?: string | null;
    reportAnnotation?: {
      text: string;
      appliesTo: 'DAILY' | 'WEEKLY';
      periodKey: string;
    } | null;
  }>;
  linkedFaults?: ChecklistFault[];
}

export interface SubmitChecklistResponse {
  submission: ChecklistSubmissionDetail;
  ownSubmission: boolean;
  payloadDiffers: boolean;
  faultNumbers: string[];
}

export interface TodayBoardSlot {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  templateLabel: string;
  templateLabelAr: string;
  shift: ChecklistShift;
  serviceDate: string;
  state: ChecklistExpectedState;
  emergency: boolean;
  submission: ChecklistSubmissionSummary | null;
  excusedReason: string | null;
  canSubmit: boolean;
}

export interface TodayBoard {
  serviceDate: string;
  generatedAt: string;
  slots: TodayBoardSlot[];
  overdue: OverdueSummary | null;
  summary: {
    expected: number;
    done: number;
    pending: number;
    missed: number;
    excused: number;
    notExpected: number;
    criticalCount: number;
  };
}

export interface ChecklistEngineer {
  id: string;
  name: string;
  nameAr: string;
  role: string;
}

// --- Phase 4 fault reports (T029–T036, MNU-DC-F-01) ------------------------

export const CHECKLIST_FAULT_SOURCES = [
  'CHECKLIST',
  'MANUAL',
  'AMENDMENT',
  'CORRECTION',
] as const;
export type ChecklistFaultSource = (typeof CHECKLIST_FAULT_SOURCES)[number];

export const CHECKLIST_ACTION_KINDS = [
  'RESTART',
  'SERVICE_CHECK',
  'LOG_REVIEW',
  'WORKAROUND',
  'ESCALATION',
  'OTHER',
] as const;
export type ChecklistActionKind = (typeof CHECKLIST_ACTION_KINDS)[number];

export type ChecklistExpectedDowntime = 'LT_1H' | 'H1_4' | 'GT_4H';
export type ChecklistWorkImpact = 'NONE' | 'MINOR' | 'MEDIUM' | 'MAJOR';

export const CHECKLIST_FAULT_TYPE_LABEL_KEYS: Record<ChecklistFaultType, string> = {
  SERVER: 'checklist.faultTypeServer',
  STORAGE: 'checklist.faultTypeStorage',
  NETWORK: 'checklist.faultTypeNetwork',
  FIREWALL: 'checklist.faultTypeFirewall',
  BACKUP: 'checklist.faultTypeBackup',
  COOLING: 'checklist.faultTypeCooling',
  UPS: 'checklist.faultTypeUps',
  OTHER: 'checklist.faultTypeOther',
};

export const CHECKLIST_IMPACT_LABEL_KEYS: Record<ChecklistImpactDegree, string> = {
  LOW: 'checklist.impactLow',
  MEDIUM: 'checklist.impactMedium',
  HIGH: 'checklist.impactHigh',
  CRITICAL: 'checklist.impactCritical',
};

export const CHECKLIST_FAULT_STATUS_LABEL_KEYS: Record<
  ChecklistFaultFinalStatus,
  string
> = {
  IN_QUEUE: 'checklist.faultStatusInQueue',
  IN_PROGRESS: 'checklist.faultStatusInProgress',
  RESOLVED: 'checklist.faultStatusResolved',
  ESCALATED: 'checklist.faultStatusEscalated',
  CLOSED: 'checklist.faultStatusClosed',
  CREATED_IN_ERROR: 'checklist.faultStatusCreatedInError',
};

export interface ChecklistFaultOccurrence {
  at: string;
  checklistSubmissionId: string | null;
  note: string;
  stateSnapshot: string | null;
  readingSnapshot: string | null;
  reportedByName: string;
  reportedByNameAr: string;
}

export interface ChecklistFault {
  id: string;
  number: string;
  documentCode: string;
  source: ChecklistFaultSource;
  areaCode: ChecklistAreaCode | null;
  areaLabel: string | null;
  areaLabelAr: string | null;
  deviceId: string | null;
  facilityItemKey: string | null;
  subjectLabel: string;
  subjectLabelAr: string;
  checklistSubmissionId: string | null;
  previousFaultReportId: string | null;
  maintenanceRequestId: string;
  request: {
    id: string;
    requestNumber: string;
    title: string;
    titleAr: string | null;
    status: string;
    priority: string;
    category: string;
    originType: string;
    requesterId: string;
    currentWorkOrderId: string | null;
    reopenCount: number;
  } | null;
  workOrder: {
    id: string;
    workOrderNumber: string;
    status: string;
    assignedTechnicianId: string | null;
  } | null;
  derivedStatus: ChecklistFaultFinalStatus;
  isOpen: boolean;
  awaitingConfirmation: boolean;
  occurrenceCount: number;
  ageHours: number;
  reporter: {
    userId: string;
    name: string;
    nameAr: string;
    role: string;
    department: string | null;
    departmentAr: string | null;
    /** Absent entirely when stripped for other engineers (FR-048). */
    internalPhone?: string | null;
    email?: string | null;
  };
  faultType: ChecklistFaultType;
  faultTypeLabel: string;
  faultTypeLabelAr: string;
  description: string;
  occurredAt: string;
  reportedAt: string;
  impactDegree: ChecklistImpactDegree;
  affectedServices: string | null;
  actionsTaken: Array<{ kind: ChecklistActionKind; note: string | null }>;
  impact: {
    affectedUsers: number | null;
    expectedDowntime: ChecklistExpectedDowntime | null;
    workImpact: ChecklistWorkImpact | null;
    assessedByName: string | null;
    assessedAt: string | null;
  };
  occurrences: ChecklistFaultOccurrence[];
  escalation: {
    escalatedByName: string;
    escalatedByNameAr: string;
    escalatedByRole: string;
    escalatedAt: string;
    note: string | null;
  } | null;
  escalations: Array<{
    action: 'ESCALATED' | 'CLEARED';
    byName: string;
    byNameAr: string;
    byRole: string;
    at: string;
    note: string | null;
  }>;
  createdInError: { at: string } | null;
  seeded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateManualFaultInput {
  areaCode?: ChecklistAreaCode;
  deviceId?: string;
  facilityItemKey?: string;
  faultType: ChecklistFaultType;
  description: string;
  occurredAt: string;
  impactDegree: ChecklistImpactDegree;
  affectedServices?: string;
  actionsTaken?: Array<{ kind: ChecklistActionKind; note?: string }>;
  affectedUsers?: number;
  expectedDowntime?: ChecklistExpectedDowntime;
  workImpact?: ChecklistWorkImpact;
  confirmOccurrenceAppend?: boolean;
}

export interface AssessFaultInput {
  expectedDowntime?: ChecklistExpectedDowntime | null;
  workImpact?: ChecklistWorkImpact | null;
  affectedUsers?: number | null;
  impactDegree?: ChecklistImpactDegree;
}

// --- Phase 5 excused/emergency/corrections/void/amendments/overdue --------

export interface OverdueSlot {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  templateLabel: string;
  templateLabelAr: string;
  shift: ChecklistShift;
  serviceDate: string;
  permanentlyMissed: boolean;
}

export interface OverdueSummary {
  count: number;
  slots: OverdueSlot[];
}

export interface ExcusedSlot {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  serviceDate: string;
  shift: ChecklistShift;
  reason: string;
  excusedByName: string;
  excusedByRole: string;
  excusedAt: string;
  unexcused: { byName: string; at: string; reason: string } | null;
}

export interface SlotIdentityInput {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  serviceDate: string;
  shift: ChecklistShift;
  reason: string;
}

export interface CorrectionChange {
  fieldPath: string;
  currentValue: unknown;
  proposedValue: unknown;
}

export interface ChecklistCorrection {
  id: string;
  submissionId: string;
  submission: ChecklistSubmissionSummary | null;
  requestedById: string;
  requestedByName: string;
  requestedByNameAr: string;
  requestedByRole: string;
  reason: string;
  changes: CorrectionChange[];
  status: CorrectionStatus;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  appliedAt: string | null;
  effects: {
    autoClosedFaultIds: string[];
    createdFaultIds: string[];
    annotatedFaultIds: string[];
  } | null;
  createdAt: string;
}

export interface CreateCorrectionInput {
  reason: string;
  changes: Array<{ fieldPath: string; proposedValue: unknown }>;
}

export interface CreateAmendmentInput {
  text: string;
  raiseFault?: {
    description: string;
    impactDegree: ChecklistImpactDegree;
    deviceId?: string;
    facilityItemKey?: string;
  };
  reportAnnotation?: { text: string; appliesTo: 'DAILY' | 'WEEKLY' };
}

// --- Phase 6 handover minutes (T048–T050, FR-027–FR-030/FR-053) -----------

export const HANDOVER_AREA_STATES = ['OK', 'PARTIAL', 'STOPPED'] as const;
export type HandoverAreaState = (typeof HANDOVER_AREA_STATES)[number];

export const HANDOVER_ACCEPTANCE_MODES = ['ACCOUNT', 'EXTERNAL_PAPER'] as const;
export type HandoverAcceptanceMode =
  (typeof HANDOVER_ACCEPTANCE_MODES)[number];

export const HANDOVER_KPI_KEYS = [
  'uptimePercent',
  'roomTemperature',
  'networkLatencyMs',
] as const;
export type HandoverKpiKey = (typeof HANDOVER_KPI_KEYS)[number];

export const HANDOVER_STATUS_LABEL_KEYS: Record<HandoverStatus, string> = {
  PENDING_APPROVAL: 'checklist.handoverStatusPending',
  APPROVED: 'checklist.handoverStatusApproved',
  REJECTED: 'checklist.handoverStatusRejected',
  WITHDRAWN: 'checklist.handoverStatusWithdrawn',
};

export const HANDOVER_AREA_STATE_LABEL_KEYS: Record<
  HandoverAreaState,
  string
> = {
  OK: 'checklist.handoverAreaStateOk',
  PARTIAL: 'checklist.handoverAreaStatePartial',
  STOPPED: 'checklist.handoverAreaStateStopped',
};

export interface HandoverDefinitionItem {
  key: string;
  label: string;
  labelAr: string;
}

export interface HandoverKpiDefinition {
  kpiKey: HandoverKpiKey;
  label: string;
  labelAr: string;
  unit: string;
  bandMin: number;
  bandMax: number;
  target: string;
  targetAr: string;
}

export interface ChecklistReference {
  handover: {
    maintenanceTasks: Record<ChecklistAreaCode, HandoverDefinitionItem[]>;
    operationalChecks: Record<ChecklistAreaCode, HandoverDefinitionItem[]>;
    kpis: HandoverKpiDefinition[];
  };
}

export interface HandoverParty {
  userId: string | null;
  name: string;
  nameAr: string;
  role: string | null;
}

export interface HandoverReceivingParty extends HandoverParty {
  acceptance: {
    mode: HandoverAcceptanceMode;
    acceptedById: string | null;
    acceptedByName: string | null;
    acceptedByNameAr: string | null;
    acceptedAt: string | null;
    externalPaperMarker: string | null;
  };
}

export interface HandoverDeviceCondition {
  deviceId: string;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  granularity: string;
  model: string;
  serialNumber: string;
  quantity: number | null;
  condition: ChecklistResultState | null;
  notes: string | null;
  isActive: boolean;
  deactivated: boolean;
}

export interface HandoverPermissions {
  canEdit: boolean;
  canWithdraw: boolean;
  canAccept: boolean;
  canApprove: boolean;
  canReject: boolean;
  canClone: boolean;
  canAmend: boolean;
}

export interface HandoverSummary {
  id: string;
  number: string;
  areaCode: ChecklistAreaCode;
  areaLabel: string;
  areaLabelAr: string;
  status: HandoverStatus;
  statusLabel: string;
  statusLabelAr: string;
  pendingApproval: boolean;
  createdBy: string;
  createdByName: string;
  createdByNameAr: string;
  createdByRole: string;
  clonedFromId: string | null;
  issueDate: string;
  issuingParty: string;
  assignmentReference: string | null;
  handoverDate: string;
  receivingDate: string;
  department: string;
  locationId: string;
  location: ChecklistAreaLocation | null;
  handingOver: HandoverParty;
  receiving: HandoverReceivingParty;
  recordType: string;
  purpose: string;
  areaState: HandoverAreaState;
  areaStateLabel: string;
  areaStateLabelAr: string;
  generalNotes: string | null;
  kpiSourceNote: string;
  kpiPeriodStart: string;
  kpiPeriodEnd: string;
  undertakings: string | null;
  notesRecommendations: string | null;
  approval: {
    approverId: string | null;
    approverName: string | null;
    approverNameAr: string | null;
    approverRole: string | null;
    at: string | null;
    decision: 'APPROVED' | 'REJECTED' | null;
    rejectionReason: string | null;
  } | null;
  withdrawn: {
    byId: string;
    byName: string;
    byNameAr: string;
    at: string;
    reason: string | null;
  } | null;
  seeded: boolean;
  createdAt: string;
  updatedAt: string;
  permissions: HandoverPermissions;
}

export interface HandoverDetail extends HandoverSummary {
  deviceConditions: HandoverDeviceCondition[];
  maintenanceTasks: Array<{
    taskKey: string;
    label: string;
    labelAr: string;
    done: boolean;
    notes: string | null;
  }>;
  operationalChecks: Array<{
    checkKey: string;
    label: string;
    labelAr: string;
    state: ChecklistResultState;
    notes: string | null;
  }>;
  kpis: Array<{
    kpiKey: HandoverKpiKey;
    label: string;
    labelAr: string;
    value: number;
    unit: string;
    target: string;
    targetAr: string;
    attained: boolean;
    selfReported: true;
  }>;
  approvalBlockers: string[];
  unsetDeviceIds: string[];
  /** Absent entirely for engineers (FR-048). */
  amendments?: Array<{
    authorId: string;
    authorName: string;
    authorNameAr: string;
    authorRole: string;
    at: string;
    text: string;
  }>;
}

export interface HandoverPartyInput {
  userId?: string;
  name?: string;
  nameAr?: string;
}

export interface CreateHandoverInput {
  areaCode: ChecklistAreaCode;
  issueDate: string;
  issuingParty: string;
  assignmentReference?: string;
  handoverDate: string;
  receivingDate: string;
  department: string;
  locationId?: string;
  handingOver: HandoverPartyInput;
  receiving: HandoverPartyInput & { acceptanceMode: HandoverAcceptanceMode };
  recordType: string;
  purpose: string;
  areaState: HandoverAreaState;
  generalNotes?: string;
  deviceConditions: Array<{
    deviceId: string;
    condition: ChecklistResultState;
    notes?: string;
  }>;
  maintenanceTasks: Array<{ taskKey: string; done: boolean; notes?: string }>;
  operationalChecks: Array<{
    checkKey: string;
    state: ChecklistResultState;
    notes?: string;
  }>;
  kpis: Array<{ kpiKey: HandoverKpiKey; value: number }>;
  kpiSourceNote: string;
  kpiPeriodStart: string;
  kpiPeriodEnd: string;
  undertakings?: string;
  notesRecommendations?: string;
}

export type UpdateHandoverInput = Partial<
  Omit<CreateHandoverInput, 'areaCode'>
>;

// --- Phase 7 reports (T053–T057, FR-036/FR-037/FR-045/FR-066) -------------

export interface ReportSlotSummary {
  expected: number;
  done: number;
  missed: number;
  excused: number;
  pending: number;
  notExpected: number;
  emergency: number;
  seededDone: number;
  late: number;
  submittedLate: number;
  voidReplacements: number;
  criticalFindings: number;
  denominator: number;
  doneInDenominator: number;
  compliancePercent: number | null;
  complianceLabel: string;
}

export interface ReportSlot {
  serviceDate: string;
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  templateLabel: string;
  templateLabelAr: string;
  shift: ChecklistShift;
  shiftLabel: string;
  shiftLabelAr: string;
  state: ChecklistExpectedState;
  shiftEnded: boolean;
  inDenominator: boolean;
  excusedReason: string | null;
  submission: {
    id: string;
    number: string;
    performerName: string;
    performerNameAr: string;
    performerRole: string;
    emergency: boolean;
    emergencyReason: string | null;
    inspectedAt: string;
    submittedAt: string;
    late: boolean;
    submittedLate: boolean;
    overallState: ChecklistResultState;
    criticalCount: number;
    seeded: boolean;
    voidReplacement: boolean;
    hasCorrections: boolean;
  } | null;
}

export interface ReportFaultStats {
  raised: number;
  closed: number;
  rejected: number;
  createdInError: number;
  stillOpen: number;
  occurrencesAppended: number;
  averageClosureHours: number | null;
  seededExcluded: number;
  raisedFaults: Array<{
    id: string;
    number: string;
    subjectLabel: string;
    subjectLabelAr: string;
    areaCode: string | null;
    derivedStatus: string;
    createdAt: string;
    occurrenceCount: number;
  }>;
}

export interface ReportAnnotation {
  text: string;
  appliesTo: 'DAILY' | 'WEEKLY';
  periodKey: string;
  submissionId: string;
  submissionNumber: string;
  areaCode: ChecklistAreaCode;
  authorName: string;
  authorNameAr: string;
  authorRole: string;
  at: string;
}

export interface ReportCorrection {
  submissionId: string;
  submissionNumber: string;
  areaCode: ChecklistAreaCode;
  serviceDate: string;
  fieldPath: string;
  originalValue: unknown;
  correctedValue: unknown;
  at: string;
}

export interface DailyReportArea {
  areaCode: ChecklistAreaCode;
  areaLabel: string;
  areaLabelAr: string;
  moduleStartDate: string | null;
  summary: ReportSlotSummary;
  byShift: Record<ChecklistShift, ReportSlotSummary>;
  slots: ReportSlot[];
  itemStateSummary: Record<ChecklistResultState, number>;
  readings: Array<{
    submissionId: string;
    submissionNumber: string;
    templateCode: ChecklistTemplateCode;
    shift: ChecklistShift;
    readingKey: string;
    label: string;
    labelAr: string;
    value: number;
    unit: string;
    allowedMin: number | null;
    allowedMax: number | null;
    inRange: boolean;
    critical: boolean;
  }>;
  readingsOutOfRange: number;
  criticalFindings: Array<{
    kind: 'ITEM' | 'READING';
    submissionId: string;
    submissionNumber: string;
    templateCode: ChecklistTemplateCode;
    shift: ChecklistShift;
    itemKey: string;
    deviceId: string | null;
    label: string;
    labelAr: string;
    state: ChecklistResultState | null;
    value?: number;
    unit?: string;
    note: string | null;
    faultReportId: string | null;
  }>;
  faults: ReportFaultStats;
}

export interface DailyReport {
  reportType: 'DAILY';
  date: string;
  areaCode: ChecklistAreaCode | null;
  generatedAt: string;
  asOf: string | null;
  generatedBy: { id: string; name: string; nameAr: string; role: string };
  summary: ReportSlotSummary;
  areas: DailyReportArea[];
  faults: ReportFaultStats;
  seededSubmissions: number;
  correctionsApplied: number;
  /** Manager/admin only; absent entirely for engineers (FR-048). */
  annotations?: ReportAnnotation[];
  corrections?: ReportCorrection[];
}

export interface WeeklyReport {
  reportType: 'WEEKLY';
  weekStart: string;
  weekEnd: string;
  dates: string[];
  generatedAt: string;
  asOf: string | null;
  generatedBy: { id: string; name: string; nameAr: string; role: string };
  summary: ReportSlotSummary;
  areas: Array<{
    areaCode: ChecklistAreaCode;
    areaLabel: string;
    areaLabelAr: string;
    moduleStartDate: string | null;
    summary: ReportSlotSummary;
    faults: ReportFaultStats;
  }>;
  byDay: Array<{
    serviceDate: string;
    summary: ReportSlotSummary;
    areas: Array<{ areaCode: ChecklistAreaCode; summary: ReportSlotSummary }>;
  }>;
  perEngineer: Array<{
    engineerId: string;
    name: string;
    nameAr: string;
    performed: number;
    late: number;
    submittedLate: number;
    criticalFindings: number;
  }>;
  recurring: Array<{
    areaCode: ChecklistAreaCode;
    itemKey: string;
    deviceId: string | null;
    label: string;
    labelAr: string;
    days: number;
    occurrences: number;
    worstState: ChecklistResultState;
    lastSeenDate: string;
  }>;
  trends: ReportTrend[];
  maintenanceTrends: ReportTrend[];
  faults: ReportFaultStats;
  kpis: Array<{
    areaCode: ChecklistAreaCode;
    handover: {
      id: string;
      number: string;
      approvedAt: string | null;
      kpiSourceNote: string;
      kpiPeriodStart: string;
      kpiPeriodEnd: string;
      selfReported: true;
    } | null;
    values: Array<{
      kpiKey: HandoverKpiKey;
      label: string;
      labelAr: string;
      value: number;
      unit: string;
      target: string;
      targetAr: string;
      attained: boolean;
      selfReported: true;
    }>;
  }>;
  seededExcluded: { submissions: number; approvedHandovers: number };
  correctionsApplied: number;
  annotations: ReportAnnotation[];
  corrections: ReportCorrection[];
}

export interface ReportTrend {
  areaCode: ChecklistAreaCode;
  readingKey: string;
  label: string;
  labelAr: string;
  unit: string;
  allowedMin: number | null;
  allowedMax: number | null;
  count: number;
  min: number | null;
  max: number | null;
  average: number | null;
  outOfRange: number;
  byDay: Array<{
    serviceDate: string;
    count: number;
    min: number | null;
    max: number | null;
    average: number | null;
    outOfRange: number;
  }>;
}
