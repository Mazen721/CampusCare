import { createHash } from 'node:crypto';
import {
  CHECKLIST_AREA_LABELS,
  CHECKLIST_TEMPLATE_LABELS,
  type BilingualLabel,
  type ChecklistAreaCode,
  type ChecklistFaultType,
  type ChecklistResultState,
  type ChecklistShift,
  type ChecklistTemplateCode,
  type HandoverKpiKey,
  type MaintenanceCategory,
} from '../../config/constants';
import type { IChecklistDevice } from './device.model';

/**
 * Code-defined, versioned checklist templates (spec 003 FR-008–FR-013,
 * research R1). Fixed facility sections + reading definitions live here and
 * change only by spec; device items are merged in from the area's active
 * registry rows at read/submit time. Every item/reading carries Arabic and
 * English labels (FR-062) and a fault mapping (data-model FR-063 table) so
 * Phase 4 fault creation needs no second source of truth.
 *
 * Cleanup decisions recorded (SC-007): the DC paper form's load-balancer
 * line is dropped — it is not in the cleaned DC registry; the duplicated
 * temperature/humidity lines across forms are recorded once per template.
 */

export const CHECKLIST_TEMPLATE_VERSION = 1;

export interface FaultMapping {
  faultType: ChecklistFaultType;
  category: MaintenanceCategory;
}

export interface FacilityItemDefinition {
  itemKey: string;
  label: string;
  labelAr: string;
  sectionKey: string;
  fault: FaultMapping;
}

export interface ReadingDefinition {
  readingKey: string;
  label: string;
  labelAr: string;
  sectionKey: string;
  unit: string;
  /** Plausibility band: values outside are rejected (FR-059). */
  bandMin: number;
  bandMax: number;
  /** Allowed range: values outside are flagged out-of-range, not rejected. */
  allowedMin?: number;
  allowedMax?: number;
  fault: FaultMapping;
}

export interface TemplateSectionDefinition {
  sectionKey: string;
  label: string;
  labelAr: string;
}

export interface ChecklistTemplateDefinition {
  code: ChecklistTemplateCode;
  areaCode: ChecklistAreaCode;
  label: string;
  labelAr: string;
  shifts: ChecklistShift[];
  templateVersion: number;
  sections: TemplateSectionDefinition[];
  facilityItems: FacilityItemDefinition[];
  readings: ReadingDefinition[];
}

const OTHER_GENERAL: FaultMapping = { faultType: 'OTHER', category: 'General Maintenance' };
const COOLING_AC: FaultMapping = { faultType: 'COOLING', category: 'Air Conditioning' };
const UPS_ELECTRICAL: FaultMapping = { faultType: 'UPS', category: 'Electrical' };

const SECTIONS: Record<string, TemplateSectionDefinition> = {
  devices: { sectionKey: 'devices', label: 'Registered systems', labelAr: 'الأنظمة المسجلة' },
  environment: { sectionKey: 'environment', label: 'Room environment', labelAr: 'بيئة الغرفة' },
  facility: { sectionKey: 'facility', label: 'Facility systems', labelAr: 'أنظمة المبنى والسلامة' },
  cooling: { sectionKey: 'cooling', label: 'Cooling', labelAr: 'التبريد' },
  power: { sectionKey: 'power', label: 'UPS & power', labelAr: 'الطاقة الاحتياطية UPS' },
};

function reading(
  readingKey: string,
  label: string,
  labelAr: string,
  sectionKey: string,
  unit: string,
  bandMin: number,
  bandMax: number,
  fault: FaultMapping,
  allowed?: { allowedMin: number; allowedMax: number },
): ReadingDefinition {
  return { readingKey, label, labelAr, sectionKey, unit, bandMin, bandMax, fault, ...allowed };
}

const roomTemperature = reading(
  'roomTemperature', 'Room temperature', 'حرارة الغرفة', 'environment', '°C',
  0, 50, COOLING_AC, { allowedMin: 18, allowedMax: 27 },
);
const roomHumidity = reading(
  'roomHumidity', 'Room humidity', 'رطوبة الغرفة', 'environment', '%',
  0, 100, COOLING_AC, { allowedMin: 40, allowedMax: 60 },
);
const upsChargePercent = reading(
  'upsChargePercent', 'UPS battery charge', 'شحن بطارية UPS', 'power', '%',
  0, 100, UPS_ELECTRICAL,
);
const upsLoadPercent = reading(
  'upsLoadPercent', 'UPS current load', 'حمل UPS الحالي', 'power', '%',
  0, 100, UPS_ELECTRICAL,
);

const DC_FACILITY_ITEMS: FacilityItemDefinition[] = [
  { itemKey: 'accessControl', label: 'Access control system', labelAr: 'نظام التحكم في الدخول', sectionKey: 'facility', fault: OTHER_GENERAL },
  { itemKey: 'fireSmokeAlarm', label: 'Fire / smoke alarm', labelAr: 'إنذار الحريق والدخان', sectionKey: 'facility', fault: OTHER_GENERAL },
  // DC "CCTV-system state" maps OTHER / General Maintenance (data-model amendment).
  { itemKey: 'cctvSystemState', label: 'CCTV system state', labelAr: 'حالة نظام الكاميرات', sectionKey: 'facility', fault: OTHER_GENERAL },
  { itemKey: 'cracInRowCooling', label: 'CRAC / In-Row cooling units', labelAr: 'وحدات تبريد CRAC / In-Row', sectionKey: 'cooling', fault: COOLING_AC },
  // Filters/cleaning maps OTHER / General Maintenance (data-model amendment).
  { itemKey: 'filtersCleaning', label: 'Filters & cleaning state', labelAr: 'حالة الفلاتر والنظافة', sectionKey: 'cooling', fault: OTHER_GENERAL },
  { itemKey: 'upsOperatingState', label: 'UPS operating state', labelAr: 'حالة تشغيل UPS', sectionKey: 'power', fault: UPS_ELECTRICAL },
];

const DC_READINGS: ReadingDefinition[] = [
  roomTemperature,
  roomHumidity,
  reading('supplyAirTemperature', 'Supply-air temperature', 'حرارة هواء الإمداد', 'cooling', '°C', 0, 40, COOLING_AC),
  reading('returnAirTemperature', 'Return-air temperature', 'حرارة هواء الراجع', 'cooling', '°C', 0, 50, COOLING_AC),
  upsChargePercent,
  upsLoadPercent,
  reading('batteryTemperature', 'UPS battery temperature', 'حرارة بطارية UPS', 'power', '°C', 0, 60, UPS_ELECTRICAL),
];

const CCTV_FACILITY_ITEMS: FacilityItemDefinition[] = [
  { itemKey: 'ventilationAirConditioning', label: 'Ventilation / air conditioning', labelAr: 'التهوية والتكييف', sectionKey: 'cooling', fault: COOLING_AC },
  { itemKey: 'roomCleanliness', label: 'Room cleanliness', labelAr: 'نظافة الغرفة', sectionKey: 'facility', fault: OTHER_GENERAL },
  { itemKey: 'cableOrganization', label: 'Cable organization', labelAr: 'تنظيم الكابلات', sectionKey: 'facility', fault: OTHER_GENERAL },
  { itemKey: 'upsOperatingState', label: 'UPS operating state', labelAr: 'حالة تشغيل UPS', sectionKey: 'power', fault: UPS_ELECTRICAL },
];

const CCTV_READINGS: ReadingDefinition[] = [
  roomTemperature,
  roomHumidity,
  upsChargePercent,
  upsLoadPercent,
  reading('backupRuntimeMinutes', 'UPS backup runtime', 'زمن التشغيل الاحتياطي', 'power', 'min', 0, 1440, UPS_ELECTRICAL),
];

function defineTemplate(
  code: ChecklistTemplateCode,
  areaCode: ChecklistAreaCode,
  shifts: ChecklistShift[],
  sectionKeys: string[],
  facilityItems: FacilityItemDefinition[],
  readings: ReadingDefinition[],
): ChecklistTemplateDefinition {
  const labels: BilingualLabel = CHECKLIST_TEMPLATE_LABELS[code];
  return {
    code,
    areaCode,
    label: labels.en,
    labelAr: labels.ar,
    shifts,
    templateVersion: CHECKLIST_TEMPLATE_VERSION,
    sections: sectionKeys.map((key) => {
      const section = SECTIONS[key];
      if (!section) throw new Error(`Unknown checklist section ${key}`);
      return section;
    }),
    facilityItems,
    readings,
  };
}

export const CHECKLIST_TEMPLATES: Record<ChecklistTemplateCode, ChecklistTemplateDefinition> = {
  DC_RECEIVING: defineTemplate(
    'DC_RECEIVING', 'DATA_CENTER', ['MORNING', 'EVENING'],
    ['devices', 'environment', 'facility', 'cooling', 'power'],
    DC_FACILITY_ITEMS, DC_READINGS,
  ),
  DC_MAINTENANCE: defineTemplate(
    'DC_MAINTENANCE', 'DATA_CENTER', ['MORNING'],
    ['devices', 'environment', 'facility', 'cooling', 'power'],
    [
      ...DC_FACILITY_ITEMS,
      { itemKey: 'waterLeakAbsence', label: 'No water leakage', labelAr: 'عدم وجود تسريب مياه', sectionKey: 'facility', fault: COOLING_AC },
      { itemKey: 'upsAlarmsFaults', label: 'UPS alarms / faults check', labelAr: 'فحص إنذارات وأعطال UPS', sectionKey: 'power', fault: UPS_ELECTRICAL },
    ],
    DC_READINGS,
  ),
  CCTV_RECEIVING: defineTemplate(
    'CCTV_RECEIVING', 'CCTV_ROOM', ['MORNING', 'EVENING'],
    ['devices', 'environment', 'facility', 'cooling', 'power'],
    CCTV_FACILITY_ITEMS, CCTV_READINGS,
  ),
};

export function templateAreaLabel(areaCode: ChecklistAreaCode): BilingualLabel {
  return CHECKLIST_AREA_LABELS[areaCode];
}

/**
 * Fault mapping for a registry device (data-model FR-063 table). Matched on
 * the registry name/category so manager-added rows map sensibly; unknown
 * rows fall back to OTHER / Hardware, never to a silent guess elsewhere.
 */
export function deviceFaultMapping(device: Pick<IChecklistDevice, 'name' | 'category'>): FaultMapping {
  const haystack = `${device.name} ${device.category}`.toLowerCase();
  if (haystack.includes('firewall')) return { faultType: 'FIREWALL', category: 'Network' };
  if (haystack.includes('backup') || haystack.includes('nvr') || haystack.includes('dvr')) {
    return { faultType: 'BACKUP', category: 'Software' };
  }
  if (haystack.includes('storage') || haystack.includes('san') || haystack.includes('nas')) {
    // CCTV storage/recording maps BACKUP / Software; DC storage maps STORAGE.
    return haystack.includes('nas') && !haystack.includes('san')
      ? { faultType: 'BACKUP', category: 'Software' }
      : { faultType: 'STORAGE', category: 'Hardware' };
  }
  if (haystack.includes('switch') || haystack.includes('router') || haystack.includes('network') || haystack.includes('poe') || haystack.includes('vms')) {
    return { faultType: 'NETWORK', category: 'Network' };
  }
  if (haystack.includes('server')) return { faultType: 'SERVER', category: 'Hardware' };
  if (haystack.includes('ups') || haystack.includes('pdu') || haystack.includes('power')) {
    return UPS_ELECTRICAL;
  }
  if (haystack.includes('cooling') || haystack.includes('crac') || haystack.includes('air condition')) {
    return COOLING_AC;
  }
  // Monitoring/BMS, screens/video wall, cameras, NVR/DVR and anything else.
  return { faultType: 'OTHER', category: 'Hardware' };
}

/** Item key for a registry device inside a submission's exact item set. */
export function deviceItemKey(deviceId: string): string {
  return `device:${deviceId}`;
}

export interface TemplateDeviceItem {
  itemKey: string;
  kind: 'DEVICE';
  deviceId: string;
  label: string;
  labelAr: string;
  category: string;
  categoryAr: string;
  granularity: IChecklistDevice['granularity'];
  quantity: number;
  sectionKey: 'devices';
  fault: FaultMapping;
}

export interface MergedTemplate {
  code: ChecklistTemplateCode;
  areaCode: ChecklistAreaCode;
  label: string;
  labelAr: string;
  areaLabel: string;
  areaLabelAr: string;
  shifts: ChecklistShift[];
  templateVersion: number;
  registryFingerprint: string;
  sections: TemplateSectionDefinition[];
  deviceItems: TemplateDeviceItem[];
  facilityItems: FacilityItemDefinition[];
  readings: ReadingDefinition[];
}

type DeviceLike = IChecklistDevice & { _id: { toString(): string } };

/**
 * Registry fingerprint (FR-051): hash of the active device ids + their
 * check-relevant fields. Any registry change between form load and submit
 * changes it, and the submission is refused TEMPLATE_STALE.
 */
export function registryFingerprint(devices: DeviceLike[]): string {
  const material = devices
    .map((device) =>
      [
        device._id.toString(),
        device.name,
        device.nameAr,
        device.granularity,
        String(device.quantity),
        String(device.sortOrder),
        device.updatedAt ? new Date(device.updatedAt).toISOString() : '',
      ].join('|'),
    )
    .sort()
    .join('\n');
  return createHash('sha256').update(material).digest('hex').slice(0, 32);
}

/** Template definition merged with the area's active devices (sorted). */
export function mergeTemplate(
  code: ChecklistTemplateCode,
  activeDevices: DeviceLike[],
): MergedTemplate {
  const definition = CHECKLIST_TEMPLATES[code];
  const sorted = [...activeDevices].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
  );
  const areaLabels = CHECKLIST_AREA_LABELS[definition.areaCode];
  return {
    code: definition.code,
    areaCode: definition.areaCode,
    label: definition.label,
    labelAr: definition.labelAr,
    areaLabel: areaLabels.en,
    areaLabelAr: areaLabels.ar,
    shifts: [...definition.shifts],
    templateVersion: definition.templateVersion,
    registryFingerprint: registryFingerprint(sorted),
    sections: definition.sections,
    deviceItems: sorted.map((device) => ({
      itemKey: deviceItemKey(device._id.toString()),
      kind: 'DEVICE' as const,
      deviceId: device._id.toString(),
      label: device.name,
      labelAr: device.nameAr,
      category: device.category,
      categoryAr: device.categoryAr,
      granularity: device.granularity,
      quantity: device.quantity,
      sectionKey: 'devices' as const,
      fault: deviceFaultMapping(device),
    })),
    facilityItems: definition.facilityItems,
    readings: definition.readings,
  };
}

/** Roll-up state derived from downCount (FR-060). */
export function rollupDerivedState(downCount: number, quantity: number): ChecklistResultState {
  if (downCount <= 0) return 'OK';
  if (downCount >= quantity) return 'DOWN';
  return 'PARTIAL';
}

const STATE_RANK: Record<ChecklistResultState, number> = { OK: 0, PARTIAL: 1, DOWN: 2 };

export function isWorseOrEqualState(
  state: ChecklistResultState,
  floor: ChecklistResultState,
): boolean {
  return STATE_RANK[state] >= STATE_RANK[floor];
}

/**
 * Overall state derivation (FR-009/FR-011): DOWN if any item is DOWN or any
 * reading is out of range, else PARTIAL if any item is PARTIAL, else OK.
 * Critical flags on OK items deliberately do not change the overall state
 * (Analyze amendment) — they still raise their fault in Phase 4.
 */
export function deriveOverallState(
  itemStates: ChecklistResultState[],
  readingsInRange: boolean[],
): ChecklistResultState {
  if (itemStates.includes('DOWN') || readingsInRange.includes(false)) return 'DOWN';
  if (itemStates.includes('PARTIAL')) return 'PARTIAL';
  return 'OK';
}

/** Critical finding test (FR-021): DOWN, out-of-range, or flagged critical. */
export function isCriticalFinding(input: {
  state?: ChecklistResultState;
  inRange?: boolean;
  critical: boolean;
}): boolean {
  return input.critical || input.state === 'DOWN' || input.inRange === false;
}

// ---------------------------------------------------------------------------
// Handover minutes definitions (Phase 6, FR-027–FR-029/FR-053)
//
// Cleaned from the doctor's CCTV handover form: the misplaced Data Center
// equipment list is replaced by each area's live registry, the incoherent
// power-consumption KPI is dropped, and operational checks are adapted per
// area. The nine maintenance tasks stay done/not-done in both areas.
// ---------------------------------------------------------------------------

export interface HandoverCheckDefinition {
  key: string;
  label: string;
  labelAr: string;
}

export interface HandoverKpiDefinition {
  kpiKey: HandoverKpiKey;
  label: string;
  labelAr: string;
  unit: string;
  /** Plausibility band: values outside are rejected (FR-059). */
  bandMin: number;
  bandMax: number;
  target: string;
  targetAr: string;
}

const HANDOVER_MAINTENANCE_TASK_KEYS = [
  'periodicMaintenancePlan',
  'systemUpdatesRecords',
  'networkIntegrity',
  'firewallSettingsReview',
  'backupRestoreTest',
  'upsGeneratorCheck',
  'coolingCheck',
  'fireDetectionTest',
  'accessControlVerification',
] as const;

const CCTV_TASK_LABELS: Record<
  (typeof HANDOVER_MAINTENANCE_TASK_KEYS)[number],
  BilingualLabel
> = {
  periodicMaintenancePlan: {
    en: 'Periodic maintenance performed to plan',
    ar: 'تنفيذ الصيانة الدورية وفق الخطة',
  },
  systemUpdatesRecords: {
    en: 'Camera system updates and records reviewed',
    ar: 'تحديثات نظام الكاميرات ومراجعة السجلات',
  },
  networkIntegrity: {
    en: 'Network integrity verified',
    ar: 'التحقق من سلامة الشبكة',
  },
  firewallSettingsReview: {
    en: 'Firewall settings reviewed',
    ar: 'مراجعة إعدادات الجدار الناري',
  },
  backupRestoreTest: {
    en: 'Backup / restore test performed',
    ar: 'اختبار النسخ الاحتياطي والاستعادة',
  },
  upsGeneratorCheck: {
    en: 'UPS and generator checked',
    ar: 'فحص وحدة الطاقة الاحتياطية والمولد',
  },
  coolingCheck: { en: 'Cooling checked', ar: 'فحص التبريد' },
  fireDetectionTest: {
    en: 'Fire-detection system tested',
    ar: 'اختبار نظام كشف الحريق',
  },
  accessControlVerification: {
    en: 'Room access control verified',
    ar: 'التحقق من التحكم في دخول الغرفة',
  },
};

const DC_TASK_LABELS: Record<
  (typeof HANDOVER_MAINTENANCE_TASK_KEYS)[number],
  BilingualLabel
> = {
  periodicMaintenancePlan: {
    en: 'Periodic maintenance performed to plan',
    ar: 'تنفيذ الصيانة الدورية وفق الخطة',
  },
  systemUpdatesRecords: {
    en: 'System updates and records reviewed',
    ar: 'تحديثات الأنظمة ومراجعة السجلات',
  },
  networkIntegrity: {
    en: 'Network integrity verified',
    ar: 'التحقق من سلامة الشبكة',
  },
  firewallSettingsReview: {
    en: 'Firewall settings reviewed',
    ar: 'مراجعة إعدادات الجدار الناري',
  },
  backupRestoreTest: {
    en: 'Backup / restore test performed',
    ar: 'اختبار النسخ الاحتياطي والاستعادة',
  },
  upsGeneratorCheck: {
    en: 'UPS and generator checked',
    ar: 'فحص وحدة الطاقة الاحتياطية والمولد',
  },
  coolingCheck: { en: 'Cooling checked', ar: 'فحص التبريد' },
  fireDetectionTest: {
    en: 'Fire-detection system tested',
    ar: 'اختبار نظام كشف الحريق',
  },
  accessControlVerification: {
    en: 'Data Center access control verified',
    ar: 'التحقق من التحكم في دخول مركز البيانات',
  },
};

export const HANDOVER_MAINTENANCE_TASKS: Record<
  ChecklistAreaCode,
  HandoverCheckDefinition[]
> = {
  CCTV_ROOM: HANDOVER_MAINTENANCE_TASK_KEYS.map((key) => ({
    key,
    label: CCTV_TASK_LABELS[key].en,
    labelAr: CCTV_TASK_LABELS[key].ar,
  })),
  DATA_CENTER: HANDOVER_MAINTENANCE_TASK_KEYS.map((key) => ({
    key,
    label: DC_TASK_LABELS[key].en,
    labelAr: DC_TASK_LABELS[key].ar,
  })),
};

export const HANDOVER_OPERATIONAL_CHECKS: Record<
  ChecklistAreaCode,
  HandoverCheckDefinition[]
> = {
  CCTV_ROOM: [
    { key: 'recordingContinuity', label: 'Recording continuity', labelAr: 'استمرارية التسجيل' },
    { key: 'playbackRetention', label: 'Playback and retention availability', labelAr: 'إتاحة التشغيل والاحتفاظ بالتسجيلات' },
    { key: 'cameraAvailability', label: 'Camera availability', labelAr: 'إتاحة الكاميرات' },
    { key: 'networkLinkStability', label: 'Network and link stability', labelAr: 'استقرار الشبكة والروابط' },
    { key: 'displayWall', label: 'Monitoring screens / video wall', labelAr: 'شاشات المراقبة وجدار العرض' },
    { key: 'storageHeadroom', label: 'Storage capacity headroom', labelAr: 'السعة المتاحة للتخزين' },
    { key: 'upsPowerStability', label: 'UPS and power stability', labelAr: 'استقرار الطاقة الاحتياطية والكهرباء' },
    { key: 'coolingTemperature', label: 'Cooling and room temperature', labelAr: 'التبريد وحرارة الغرفة' },
    { key: 'roomAccessControl', label: 'Room access control', labelAr: 'التحكم في دخول الغرفة' },
  ],
  DATA_CENTER: [
    { key: 'serverAvailability', label: 'Server availability', labelAr: 'إتاحة الخوادم' },
    { key: 'storageAvailability', label: 'Storage availability', labelAr: 'إتاحة التخزين' },
    { key: 'coreNetworkStability', label: 'Core network stability', labelAr: 'استقرار الشبكة الأساسية' },
    { key: 'firewallProtection', label: 'Firewall protection', labelAr: 'حماية الجدار الناري' },
    { key: 'backupRestoreReadiness', label: 'Backup and restore readiness', labelAr: 'جاهزية النسخ الاحتياطي والاستعادة' },
    { key: 'coolingTemperature', label: 'Cooling and room temperature', labelAr: 'التبريد وحرارة الغرفة' },
    { key: 'upsPowerStability', label: 'UPS and power stability', labelAr: 'استقرار الطاقة الاحتياطية والكهرباء' },
    { key: 'monitoringBms', label: 'Monitoring / BMS operation', labelAr: 'تشغيل المراقبة وإدارة المبنى' },
    { key: 'roomAccessControl', label: 'Data Center access control', labelAr: 'التحكم في دخول مركز البيانات' },
  ],
};

export const HANDOVER_KPI_DEFINITIONS: HandoverKpiDefinition[] = [
  {
    kpiKey: 'uptimePercent',
    label: 'Availability / uptime',
    labelAr: 'الإتاحة / زمن التشغيل',
    unit: '%',
    bandMin: 0,
    bandMax: 100,
    target: '≥ 99.9%',
    targetAr: '≥ 99.9%',
  },
  {
    kpiKey: 'roomTemperature',
    label: 'Room temperature',
    labelAr: 'حرارة الغرفة',
    unit: '°C',
    bandMin: 0,
    bandMax: 50,
    target: '18–27°C',
    targetAr: '18–27°م',
  },
  {
    kpiKey: 'networkLatencyMs',
    label: 'Network latency',
    labelAr: 'زمن استجابة الشبكة',
    unit: 'ms',
    bandMin: 0,
    bandMax: 10_000,
    target: '≤ 5 ms',
    targetAr: '≤ 5 مللي ثانية',
  },
];

/** KPI attainment against the retained paper targets (FR-029). */
export function handoverKpiAttained(kpiKey: HandoverKpiKey, value: number): boolean {
  switch (kpiKey) {
    case 'uptimePercent':
      return value >= 99.9;
    case 'roomTemperature':
      return value >= 18 && value <= 27;
    case 'networkLatencyMs':
      return value <= 5;
  }
}
