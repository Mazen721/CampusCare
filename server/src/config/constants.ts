export const ROLES = [
  'SUPER_ADMIN',
  'MAINTENANCE_MANAGER',
  'ENGINEER',
  'TECHNICIAN',
  'STUDENT_EMPLOYEE',
] as const;

export type Role = (typeof ROLES)[number];

/** Roles allowed into the daily-checklist module (spec 003 FR-001). */
export const CHECKLIST_ROLES = [
  'ENGINEER',
  'MAINTENANCE_MANAGER',
  'SUPER_ADMIN',
] as const satisfies readonly Role[];

// --- Daily checklist enums (spec 003 data-model; mirrored client-side in
// client/src/types/checklist.ts). Checklist reference data is served only
// through the role-gated checklist reference endpoint (Phase 2), never
// through the authenticate-only /meta payload.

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

/** Africa/Cairo shift windows (FR-034): MORNING 08:00-16:00, EVENING 16:00-24:00. */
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

/** Registry granularity (FR-060): per-unit row vs category roll-up row. */
export const CHECKLIST_DEVICE_GRANULARITIES = ['UNIT', 'ROLLUP'] as const;
export type ChecklistDeviceGranularity =
  (typeof CHECKLIST_DEVICE_GRANULARITIES)[number];

/** Derived on read from the linked request (FR-064); never stored. */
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

/** Fault report provenance (spec 003 data-model). */
export const CHECKLIST_FAULT_SOURCES = [
  'CHECKLIST',
  'MANUAL',
  'AMENDMENT',
  'CORRECTION',
] as const;
export type ChecklistFaultSource = (typeof CHECKLIST_FAULT_SOURCES)[number];

/** MNU-DC-F-01 "actions already taken" kinds (FR-023). */
export const CHECKLIST_ACTION_KINDS = [
  'RESTART',
  'SERVICE_CHECK',
  'LOG_REVIEW',
  'WORKAROUND',
  'ESCALATION',
  'OTHER',
] as const;
export type ChecklistActionKind = (typeof CHECKLIST_ACTION_KINDS)[number];

/** Nullable-until-assessed impact fields (FR-063): never fabricated. */
export const CHECKLIST_EXPECTED_DOWNTIMES = ['LT_1H', 'H1_4', 'GT_4H'] as const;
export type ChecklistExpectedDowntime =
  (typeof CHECKLIST_EXPECTED_DOWNTIMES)[number];

export const CHECKLIST_WORK_IMPACTS = ['NONE', 'MINOR', 'MEDIUM', 'MAJOR'] as const;
export type ChecklistWorkImpact = (typeof CHECKLIST_WORK_IMPACTS)[number];

/** MaintenanceRequest origin (spec 003 T029): fault tickets are not standard. */
export const REQUEST_ORIGIN_TYPES = [
  'STANDARD',
  'CHECKLIST_FAULT',
  'MANUAL_FAULT',
] as const;
export type RequestOriginType = (typeof REQUEST_ORIGIN_TYPES)[number];

export const HANDOVER_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type HandoverStatus = (typeof HANDOVER_STATUSES)[number];

export const CORRECTION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type CorrectionStatus = (typeof CORRECTION_STATUSES)[number];

/** Handover area state at custody transfer (FR-027; distinct from item state). */
export const HANDOVER_AREA_STATES = ['OK', 'PARTIAL', 'STOPPED'] as const;
export type HandoverAreaState = (typeof HANDOVER_AREA_STATES)[number];

/** Receiver acceptance modes (FR-053): own account stamp or external paper. */
export const HANDOVER_ACCEPTANCE_MODES = ['ACCOUNT', 'EXTERNAL_PAPER'] as const;
export type HandoverAcceptanceMode =
  (typeof HANDOVER_ACCEPTANCE_MODES)[number];

/** Self-reported handover KPI keys (FR-029; ranges pinned in templates.ts). */
export const HANDOVER_KPI_KEYS = [
  'uptimePercent',
  'roomTemperature',
  'networkLatencyMs',
] as const;
export type HandoverKpiKey = (typeof HANDOVER_KPI_KEYS)[number];

export interface BilingualLabel {
  ar: string;
  en: string;
}

export const CHECKLIST_AREA_LABELS: Record<ChecklistAreaCode, BilingualLabel> = {
  DATA_CENTER: { ar: 'مركز البيانات', en: 'Data Center' },
  CCTV_ROOM: { ar: 'غرفة المراقبة بالكاميرات', en: 'CCTV Monitoring Room' },
};

export const CHECKLIST_TEMPLATE_LABELS: Record<ChecklistTemplateCode, BilingualLabel> = {
  DC_RECEIVING: { ar: 'استلام مركز البيانات', en: 'Data Center Receiving' },
  DC_MAINTENANCE: { ar: 'صيانة مركز البيانات اليومية', en: 'Data Center Daily Maintenance' },
  CCTV_RECEIVING: { ar: 'استلام غرفة المراقبة', en: 'CCTV Room Receiving' },
};

export const CHECKLIST_SHIFT_LABELS: Record<ChecklistShift, BilingualLabel> = {
  MORNING: { ar: 'الوردية الصباحية', en: 'Morning shift' },
  EVENING: { ar: 'الوردية المسائية', en: 'Evening shift' },
};

export const CHECKLIST_RESULT_STATE_LABELS: Record<ChecklistResultState, BilingualLabel> = {
  OK: { ar: 'يعمل بكفاءة', en: 'Working efficiently' },
  PARTIAL: { ar: 'يعمل جزئيًا — يحتاج صيانة', en: 'Partially working — needs maintenance' },
  DOWN: { ar: 'لا يعمل', en: 'Not working' },
};

export const HANDOVER_STATUS_LABELS: Record<HandoverStatus, BilingualLabel> = {
  PENDING_APPROVAL: { ar: 'بانتظار الاعتماد', en: 'Pending approval' },
  APPROVED: { ar: 'معتمد', en: 'Approved' },
  REJECTED: { ar: 'مرفوض', en: 'Rejected' },
  WITHDRAWN: { ar: 'مسحوب', en: 'Withdrawn' },
};

export const HANDOVER_AREA_STATE_LABELS: Record<
  HandoverAreaState,
  BilingualLabel
> = {
  OK: { ar: 'يعمل بكفاءة', en: 'Working efficiently' },
  PARTIAL: { ar: 'يعمل جزئيًا', en: 'Partially working' },
  STOPPED: { ar: 'متوقف', en: 'Stopped' },
};

export const CHECKLIST_FAULT_TYPE_LABELS: Record<ChecklistFaultType, BilingualLabel> = {
  SERVER: { ar: 'خوادم', en: 'Servers' },
  STORAGE: { ar: 'تخزين', en: 'Storage' },
  NETWORK: { ar: 'شبكة', en: 'Network' },
  FIREWALL: { ar: 'جدار ناري', en: 'Firewall' },
  BACKUP: { ar: 'نسخ احتياطي', en: 'Backup' },
  COOLING: { ar: 'تبريد', en: 'Cooling' },
  UPS: { ar: 'طاقة احتياطية', en: 'UPS / Power' },
  OTHER: { ar: 'أخرى', en: 'Other' },
};

export const CHECKLIST_DEVICE_GRANULARITY_LABELS: Record<
  ChecklistDeviceGranularity,
  BilingualLabel
> = {
  UNIT: { ar: 'وحدة مفردة', en: 'Individual unit' },
  ROLLUP: { ar: 'مجموعة بعدد', en: 'Category roll-up' },
};

export const CHECKLIST_IMPACT_LABELS: Record<ChecklistImpactDegree, BilingualLabel> = {
  LOW: { ar: 'منخفض', en: 'Low' },
  MEDIUM: { ar: 'متوسط', en: 'Medium' },
  HIGH: { ar: 'مرتفع', en: 'High' },
  CRITICAL: { ar: 'حرج', en: 'Critical' },
};

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const MAINTENANCE_CATEGORIES = [
  'Hardware',
  'Software',
  'Network',
  'Electrical',
  'Plumbing',
  'Air Conditioning',
  'Furniture',
  'General Maintenance',
  'Other',
] as const;
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];

export const REQUEST_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'IN_PROGRESS',
  'COMPLETED',
  'CLOSED',
  'REOPENED',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const WORK_ORDER_STATUSES = [
  'PENDING_ASSIGNMENT',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

export const SOURCE_TYPES = ['REACTIVE', 'PREVENTIVE'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const RECURRENCE_TYPES = ['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM_DAYS'] as const;
export type RecurrenceType = (typeof RECURRENCE_TYPES)[number];

export const TECHNICIAN_AVAILABILITIES = ['AVAILABLE', 'BUSY', 'OFF_DUTY'] as const;
export type TechnicianAvailability = (typeof TECHNICIAN_AVAILABILITIES)[number];

export const LOCATION_TYPES = ['BUILDING', 'FLOOR', 'ROOM', 'LAB', 'OTHER'] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const IMAGE_MAX_COUNT = 3;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export interface DemoAccount {
  email: string;
  name: string;
  nameAr: string;
  department: string;
  departmentAr?: string;
}

export const DEMO_ACCOUNTS: Record<Role, DemoAccount> = {
  SUPER_ADMIN: {
    email: 't.elshenawy@mansnu.edu.eg',
    name: 'Eng. Tarek El-Shenawy',
    nameAr: 'م. طارق الشناوي',
    department: 'Information Technology & Digital Transformation Unit',
    departmentAr: 'وحدة تكنولوجيا المعلومات والتحول الرقمي',
  },
  MAINTENANCE_MANAGER: {
    email: 'm.elmetwally@mansnu.edu.eg',
    name: 'Eng. Mahmoud El-Metwally',
    nameAr: 'م. محمود المتولي',
    department: 'Engineering Affairs & Maintenance Department',
    departmentAr: 'الإدارة العامة للشئون الهندسية والصيانة',
  },
  // Clearly-marked demo engineer (spec 003 FR-003): real engineer names are
  // unconfirmed, so the seed/demo account must not impersonate a person.
  ENGINEER: {
    email: 'demo.engineer@mansnu.edu.eg',
    name: 'Demo Engineer',
    nameAr: 'مهندس تجريبي',
    department: 'Information Technology & Digital Transformation Unit',
    departmentAr: 'وحدة تكنولوجيا المعلومات والتحول الرقمي',
  },
  TECHNICIAN: {
    email: 'h.elsayed@mansnu.edu.eg',
    name: 'Hassan El-Sayed',
    nameAr: 'حسن السيد',
    department: 'Engineering Affairs & Maintenance Department',
    departmentAr: 'الإدارة العامة للشئون الهندسية والصيانة',
  },
  STUDENT_EMPLOYEE: {
    email: 'youssef.elashry@std.mansnu.edu.eg',
    name: 'Youssef El-Ashry',
    nameAr: 'يوسف العشري',
    department: 'Faculty of Engineering (Level 3 Mechatronics)',
    departmentAr: 'كلية الهندسة (المستوى الثالث — ميكاترونكس)',
  },
};
