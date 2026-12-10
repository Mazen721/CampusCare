import type { Types } from 'mongoose';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_AREA_LABELS,
  CHECKLIST_SHIFT_LABELS,
  CHECKLIST_TEMPLATE_LABELS,
  type ChecklistAreaCode,
  type ChecklistResultState,
  type ChecklistShift,
} from '../../config/constants';
import { ActivityLog } from '../../shared/models/ActivityLog.model';
import { ApiError } from '../../shared/utils/ApiError';
import {
  addServiceDays,
  cairoDateString,
  hasShiftEnded,
  isSaturday,
  shiftWindow,
  weekStartSaturday,
} from '../../shared/utils/cairoTime';
import { User } from '../auth/user.model';
import { MaintenanceRequest } from '../maintenance/requests/maintenanceRequest.model';
import { ChecklistArea } from './area.model';
import type { ChecklistActor } from './checklist.service';
import { ChecklistExcusedSlot } from './excused-slot.model';
import { FaultReport, type IFaultReport } from './fault.model';
import { HandoverRecord } from './handover.model';
import { EXPECTED_DAILY_SLOTS, datedSlotKey } from './slots';
import {
  ChecklistSubmission,
  type IChecklistSubmission,
} from './submission.model';
import { criticalCount, effectiveAnswers } from './submission.service';
import { deriveOverallState, isCriticalFinding } from './templates';

/**
 * Reports service (spec 003 Phase 7, T053; FR-036–FR-038, FR-044, FR-045,
 * FR-048, FR-052, FR-066, SC-005). Every figure is recomputed from stored
 * records at generation time with approved-correction overlays applied;
 * nothing is hardcoded or manually entered.
 *
 * Pinned definitions:
 * - Denominator: expected slots whose shift has ended at generation,
 *   excluding excused, not-expected (pre-module-start) and seeded slots.
 *   Emergency-performed slots count as done. Denominator 0 renders «—».
 * - Fault raised/closed "that day/week" is by Africa/Cairo calendar date
 *   of creation / true closure; still-open is as of generation time.
 *   True closure = linked request CLOSED (confirm/close stamp from the
 *   activity log, request updatedAt as fallback). Rejections are not
 *   closures; created-in-error auto-closures are shown separately and
 *   excluded from closure counts and average closure time (FR-066).
 * - Recurring PARTIAL/DOWN items dedupe per device/facility item per day.
 * - Temperature/humidity trends use receiving readings only; maintenance
 *   readings are summarized separately, never double-counted.
 * - KPI attainment comes from approved handovers only, latest approved
 *   per area whose KPI period intersects the week, labeled self-reported.
 * - Amendment annotations display alongside figures for manager/admin
 *   only and never change a computed number (FR-052). Engineers receive
 *   no amendment text and no per-engineer section (FR-048); the daily
 *   report carries no per-engineer section for any role (contracts
 *   amendment).
 */

type SubmissionDocument = IChecklistSubmission & { _id: Types.ObjectId };
type FaultDocument = IFaultReport & { _id: Types.ObjectId };

export interface SlotSummary {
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
  /** Done among denominator slots (ended, non-seeded). */
  doneInDenominator: number;
  compliancePercent: number | null;
  complianceLabel: string;
}

function emptySlotSummary(): SlotSummary {
  return {
    expected: 0,
    done: 0,
    missed: 0,
    excused: 0,
    pending: 0,
    notExpected: 0,
    emergency: 0,
    seededDone: 0,
    late: 0,
    submittedLate: 0,
    voidReplacements: 0,
    criticalFindings: 0,
    denominator: 0,
    doneInDenominator: 0,
    compliancePercent: null,
    complianceLabel: '—',
  };
}

function finalizeSummary(summary: SlotSummary): SlotSummary {
  summary.compliancePercent =
    summary.denominator === 0
      ? null
      : Math.round((summary.doneInDenominator / summary.denominator) * 1000) / 10;
  summary.complianceLabel =
    summary.compliancePercent === null ? '—' : `${summary.compliancePercent}%`;
  return summary;
}

function addSummaryInto(target: SlotSummary, source: SlotSummary): void {
  for (const key of Object.keys(target) as Array<keyof SlotSummary>) {
    if (key === 'compliancePercent' || key === 'complianceLabel') continue;
    (target[key] as number) += source[key] as number;
  }
}

interface SlotRow {
  serviceDate: string;
  areaCode: ChecklistAreaCode;
  templateCode: string;
  templateLabel: string;
  templateLabelAr: string;
  shift: ChecklistShift;
  shiftLabel: string;
  shiftLabelAr: string;
  state: 'DONE' | 'MISSED' | 'EXCUSED' | 'PENDING' | 'NOT_EXPECTED';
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
    inspectedAt: Date;
    submittedAt: Date;
    late: boolean;
    submittedLate: boolean;
    overallState: ChecklistResultState;
    criticalCount: number;
    seeded: boolean;
    voidReplacement: boolean;
    hasCorrections: boolean;
  } | null;
}

interface PeriodData {
  areas: Array<{ code: ChecklistAreaCode; name: string; nameAr: string; moduleStartDate: string }>;
  submissions: SubmissionDocument[];
  slotRows: SlotRow[];
  asOf: Date | null;
}

async function loadPeriod(
  dates: string[],
  areaCodes: ChecklistAreaCode[],
  now: Date,
): Promise<PeriodData> {
  const from = dates[0] as string;
  const to = dates[dates.length - 1] as string;
  const [areaRows, submissions, excusedRows] = await Promise.all([
    ChecklistArea.find({ code: { $in: areaCodes } }).lean(),
    ChecklistSubmission.find({
      serviceDate: { $gte: from, $lte: to },
      areaCode: { $in: areaCodes },
      isVoided: false,
    }).sort({ serviceDate: 1, submittedAt: 1 }),
    ChecklistExcusedSlot.find({
      serviceDate: { $gte: from, $lte: to },
      areaCode: { $in: areaCodes },
      unexcused: { $exists: false },
    }).lean(),
  ]);
  const moduleStartByArea = new Map(
    areaRows.map((area) => [area.code, area.moduleStartDate]),
  );
  const submissionBySlot = new Map(
    submissions.map((submission) => [datedSlotKey(submission), submission]),
  );
  const excusedBySlot = new Map(
    excusedRows.map((row) => [datedSlotKey(row), row]),
  );

  const slotRows: SlotRow[] = [];
  let asOf: Date | null = null;
  for (const serviceDate of dates) {
    for (const slot of EXPECTED_DAILY_SLOTS) {
      if (!areaCodes.includes(slot.areaCode)) continue;
      const moduleStart = moduleStartByArea.get(slot.areaCode);
      const notExpected = !moduleStart || serviceDate < moduleStart;
      const ended = hasShiftEnded(serviceDate, slot.shift, now);
      if (!notExpected && ended) {
        const end = shiftWindow(serviceDate, slot.shift).end;
        if (!asOf || end > asOf) asOf = end;
      }
      const key = datedSlotKey({ ...slot, serviceDate });
      const submission = submissionBySlot.get(key);
      const excused = excusedBySlot.get(key);
      let state: SlotRow['state'];
      if (notExpected) state = 'NOT_EXPECTED';
      else if (submission) state = 'DONE';
      else if (excused) state = 'EXCUSED';
      else if (ended) state = 'MISSED';
      else state = 'PENDING';
      const inDenominator =
        !notExpected &&
        ended &&
        state !== 'EXCUSED' &&
        !(submission?.seeded ?? false);
      slotRows.push({
        serviceDate,
        areaCode: slot.areaCode,
        templateCode: slot.templateCode,
        templateLabel: CHECKLIST_TEMPLATE_LABELS[slot.templateCode].en,
        templateLabelAr: CHECKLIST_TEMPLATE_LABELS[slot.templateCode].ar,
        shift: slot.shift,
        shiftLabel: CHECKLIST_SHIFT_LABELS[slot.shift].en,
        shiftLabelAr: CHECKLIST_SHIFT_LABELS[slot.shift].ar,
        state,
        shiftEnded: ended,
        inDenominator,
        excusedReason: excused?.reason ?? null,
        submission: submission
          ? {
              id: submission._id.toString(),
              number: submission.number,
              performerName: submission.performerName,
              performerNameAr: submission.performerNameAr,
              performerRole: submission.performerRole,
              emergency: submission.emergency,
              emergencyReason: submission.emergencyReason ?? null,
              inspectedAt: submission.inspectedAt,
              submittedAt: submission.submittedAt,
              late: submission.late,
              submittedLate: submission.submittedLate,
              overallState: deriveOverallState(
                effectiveAnswers(submission).itemResults.map((item) => item.state),
                effectiveAnswers(submission).readings.map((reading) => reading.inRange),
              ),
              criticalCount: criticalCount(submission),
              seeded: submission.seeded,
              voidReplacement: Boolean(submission.voidExceptionOf),
              hasCorrections: submission.corrections.length > 0,
            }
          : null,
      });
    }
  }

  return {
    areas: areaCodes.map((code) => {
      const row = areaRows.find((area) => area.code === code);
      return {
        code,
        name: row?.name ?? CHECKLIST_AREA_LABELS[code].en,
        nameAr: row?.nameAr ?? CHECKLIST_AREA_LABELS[code].ar,
        moduleStartDate: row?.moduleStartDate ?? '',
      };
    }),
    submissions: submissions as SubmissionDocument[],
    slotRows,
    asOf,
  };
}

function summarizeSlots(rows: SlotRow[]): SlotSummary {
  const summary = emptySlotSummary();
  for (const row of rows) {
    if (row.state === 'NOT_EXPECTED') {
      summary.notExpected += 1;
      continue;
    }
    summary.expected += 1;
    if (row.state === 'DONE') summary.done += 1;
    if (row.state === 'MISSED') summary.missed += 1;
    if (row.state === 'EXCUSED') summary.excused += 1;
    if (row.state === 'PENDING') summary.pending += 1;
    if (row.inDenominator) {
      summary.denominator += 1;
      if (row.state === 'DONE') summary.doneInDenominator += 1;
    }
    const submission = row.submission;
    if (submission) {
      if (submission.emergency) summary.emergency += 1;
      if (submission.seeded) summary.seededDone += 1;
      if (submission.voidReplacement) summary.voidReplacements += 1;
      if (!submission.seeded) {
        if (submission.late) summary.late += 1;
        if (submission.submittedLate) summary.submittedLate += 1;
        summary.criticalFindings += submission.criticalCount;
      }
    }
  }
  return finalizeSummary(summary);
}

// ---------------------------------------------------------------------------
// Fault closure definitions (FR-066)
// ---------------------------------------------------------------------------

export interface FaultPeriodStats {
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
    createdAt: Date;
    occurrenceCount: number;
  }>;
}

interface FaultClosureInfo {
  fault: FaultDocument;
  requestStatus: string | undefined;
  closedAt: Date | null;
  rejectedAt: Date | null;
}

async function loadFaultClosures(
  areaCodes: ChecklistAreaCode[] | null,
): Promise<FaultClosureInfo[]> {
  const filter =
    areaCodes === null
      ? {}
      : { $or: [{ areaCode: { $in: areaCodes } }, { areaCode: { $exists: false } }] };
  const faults = (await FaultReport.find(filter).sort({ createdAt: 1 })) as FaultDocument[];
  if (faults.length === 0) return [];
  const requestIds = faults.map((fault) => fault.maintenanceRequestId);
  const [requests, logs] = await Promise.all([
    MaintenanceRequest.find({ _id: { $in: requestIds } })
      .select('status updatedAt')
      .lean(),
    ActivityLog.find({
      entityType: 'MaintenanceRequest',
      entityId: { $in: requestIds },
      action: { $in: ['REQUEST_CONFIRMED', 'REQUEST_CLOSED', 'REQUEST_REJECTED'] },
    })
      .select('entityId action createdAt')
      .sort({ createdAt: 1 })
      .lean(),
  ]);
  const requestById = new Map(requests.map((row) => [row._id.toString(), row]));
  const latestLog = new Map<string, Date>();
  for (const log of logs) {
    latestLog.set(`${log.entityId.toString()}|${log.action}`, log.createdAt);
  }
  return faults.map((fault) => {
    const request = requestById.get(fault.maintenanceRequestId.toString());
    const requestKey = fault.maintenanceRequestId.toString();
    let closedAt: Date | null = null;
    let rejectedAt: Date | null = null;
    if (!fault.createdInError && request?.status === 'CLOSED') {
      closedAt =
        latestLog.get(`${requestKey}|REQUEST_CONFIRMED`) ??
        latestLog.get(`${requestKey}|REQUEST_CLOSED`) ??
        request.updatedAt;
    }
    if (!fault.createdInError && request?.status === 'REJECTED') {
      rejectedAt = latestLog.get(`${requestKey}|REQUEST_REJECTED`) ?? request.updatedAt;
    }
    return { fault, requestStatus: request?.status, closedAt, rejectedAt };
  });
}

function faultStatsForPeriod(
  closures: FaultClosureInfo[],
  fromDate: string,
  toDate: string,
  areaCode: ChecklistAreaCode | null,
): FaultPeriodStats {
  const inScope = closures.filter(
    (info) => areaCode === null || info.fault.areaCode === areaCode,
  );
  const stats: FaultPeriodStats = {
    raised: 0,
    closed: 0,
    rejected: 0,
    createdInError: 0,
    stillOpen: 0,
    occurrencesAppended: 0,
    averageClosureHours: null,
    seededExcluded: 0,
    raisedFaults: [],
  };
  const closureHours: number[] = [];
  const inPeriod = (instant: Date) => {
    const date = cairoDateString(instant);
    return date >= fromDate && date <= toDate;
  };
  for (const info of inScope) {
    const { fault } = info;
    if (fault.seeded) {
      if (inPeriod(fault.createdAt)) stats.seededExcluded += 1;
      continue;
    }
    if (inPeriod(fault.createdAt)) {
      stats.raised += 1;
      stats.raisedFaults.push({
        id: fault._id.toString(),
        number: fault.number,
        subjectLabel: fault.subjectLabel,
        subjectLabelAr: fault.subjectLabelAr,
        areaCode: fault.areaCode ?? null,
        derivedStatus: fault.createdInError
          ? 'CREATED_IN_ERROR'
          : info.requestStatus === 'CLOSED' || info.requestStatus === 'REJECTED'
            ? 'CLOSED'
            : info.requestStatus === 'COMPLETED'
              ? 'RESOLVED'
              : 'OPEN',
        createdAt: fault.createdAt,
        occurrenceCount: fault.occurrences.length,
      });
    }
    if (info.closedAt && inPeriod(info.closedAt)) {
      stats.closed += 1;
      closureHours.push(
        (info.closedAt.getTime() - fault.createdAt.getTime()) / 3_600_000,
      );
    }
    if (info.rejectedAt && inPeriod(info.rejectedAt)) stats.rejected += 1;
    if (fault.createdInError && inPeriod(fault.createdInError.at)) {
      stats.createdInError += 1;
    }
    if (fault.openFaultKey) stats.stillOpen += 1;
    // First occurrence is the creation finding; later ones are appends.
    for (const occurrence of fault.occurrences.slice(1)) {
      if (inPeriod(occurrence.at)) stats.occurrencesAppended += 1;
    }
  }
  stats.averageClosureHours =
    closureHours.length === 0
      ? null
      : Math.round(
          (closureHours.reduce((sum, value) => sum + value, 0) / closureHours.length) *
            10,
        ) / 10;
  return stats;
}

// ---------------------------------------------------------------------------
// Annotations + corrections (FR-046/FR-052, manager/admin only)
// ---------------------------------------------------------------------------

async function reportAnnotations(
  appliesTo: 'DAILY' | 'WEEKLY',
  periodKey: string,
  areaCodes: ChecklistAreaCode[],
) {
  const submissions = await ChecklistSubmission.find({
    areaCode: { $in: areaCodes },
    'amendments.reportAnnotation.appliesTo': appliesTo,
    'amendments.reportAnnotation.periodKey': periodKey,
  }).select('number areaCode serviceDate amendments');
  const annotations: Array<Record<string, unknown>> = [];
  for (const submission of submissions) {
    for (const amendment of submission.amendments) {
      const annotation = amendment.reportAnnotation;
      if (!annotation || annotation.appliesTo !== appliesTo) continue;
      if (annotation.periodKey !== periodKey) continue;
      annotations.push({
        text: annotation.text,
        appliesTo: annotation.appliesTo,
        periodKey: annotation.periodKey,
        submissionId: submission._id.toString(),
        submissionNumber: submission.number,
        areaCode: submission.areaCode,
        authorName: amendment.authorName,
        authorNameAr: amendment.authorNameAr ?? amendment.authorName,
        authorRole: amendment.authorRole,
        at: amendment.at,
      });
    }
  }
  return annotations.sort(
    (a, b) => new Date(a.at as Date).getTime() - new Date(b.at as Date).getTime(),
  );
}

function correctionDetails(submissions: SubmissionDocument[]) {
  const details: Array<Record<string, unknown>> = [];
  for (const submission of submissions) {
    for (const correction of submission.corrections) {
      details.push({
        submissionId: submission._id.toString(),
        submissionNumber: submission.number,
        areaCode: submission.areaCode,
        serviceDate: submission.serviceDate,
        fieldPath: correction.fieldPath,
        originalValue: correction.originalValue ?? null,
        correctedValue: correction.correctedValue ?? null,
        at: correction.at,
      });
    }
  }
  return details;
}

function generatedBy(actor: ChecklistActor) {
  return {
    id: actor.id,
    name: actor.name,
    nameAr: actor.nameAr ?? actor.name,
    role: actor.role,
  };
}

function isManagerOrAdmin(actor: ChecklistActor): boolean {
  return actor.role === 'MAINTENANCE_MANAGER' || actor.role === 'SUPER_ADMIN';
}

// ---------------------------------------------------------------------------
// Daily report (FR-036)
// ---------------------------------------------------------------------------

export interface DailyReportQuery {
  date?: string;
  areaCode?: ChecklistAreaCode;
}

export async function getDailyReport(
  actor: ChecklistActor,
  query: DailyReportQuery,
  now: Date = new Date(),
) {
  const date = query.date ?? cairoDateString(now);
  if (date > cairoDateString(now)) {
    throw new ApiError(
      400,
      'FUTURE_REPORT_DATE',
      'Report date cannot be in the future',
      'checklistReportFutureDate',
    );
  }
  const areaCodes = query.areaCode ? [query.areaCode] : [...CHECKLIST_AREA_CODES];
  const period = await loadPeriod([date], areaCodes, now);
  const closures = await loadFaultClosures(areaCodes);
  const managerView = isManagerOrAdmin(actor);

  const areas = period.areas.map((area) => {
    const rows = period.slotRows.filter((row) => row.areaCode === area.code);
    const areaSubmissions = period.submissions.filter(
      (submission) => submission.areaCode === area.code && !submission.seeded,
    );
    const itemStates: Record<ChecklistResultState, number> = { OK: 0, PARTIAL: 0, DOWN: 0 };
    const criticalFindings: Array<Record<string, unknown>> = [];
    const readings: Array<Record<string, unknown>> = [];
    for (const submission of areaSubmissions) {
      const effective = effectiveAnswers(submission);
      for (const item of effective.itemResults) {
        itemStates[item.state] += 1;
        if (isCriticalFinding({ state: item.state, critical: item.critical })) {
          criticalFindings.push({
            kind: 'ITEM',
            submissionId: submission._id.toString(),
            submissionNumber: submission.number,
            templateCode: submission.templateCode,
            shift: submission.shift,
            itemKey: item.itemKey,
            deviceId: item.deviceId ? item.deviceId.toString() : null,
            label: item.label,
            labelAr: item.labelAr,
            state: item.state,
            note: item.note ?? null,
            faultReportId: item.faultReportId ? item.faultReportId.toString() : null,
          });
        }
      }
      for (const reading of effective.readings) {
        readings.push({
          submissionId: submission._id.toString(),
          submissionNumber: submission.number,
          templateCode: submission.templateCode,
          shift: submission.shift,
          readingKey: reading.readingKey,
          label: reading.label,
          labelAr: reading.labelAr,
          value: reading.value,
          unit: reading.unit,
          allowedMin: reading.allowedMin ?? null,
          allowedMax: reading.allowedMax ?? null,
          inRange: reading.inRange,
          critical: reading.critical,
        });
        if (isCriticalFinding({ inRange: reading.inRange, critical: reading.critical })) {
          criticalFindings.push({
            kind: 'READING',
            submissionId: submission._id.toString(),
            submissionNumber: submission.number,
            templateCode: submission.templateCode,
            shift: submission.shift,
            itemKey: reading.readingKey,
            deviceId: null,
            label: reading.label,
            labelAr: reading.labelAr,
            state: null,
            value: reading.value,
            unit: reading.unit,
            note: reading.note ?? null,
            faultReportId: reading.faultReportId
              ? reading.faultReportId.toString()
              : null,
          });
        }
      }
    }
    return {
      areaCode: area.code,
      areaLabel: area.name,
      areaLabelAr: area.nameAr,
      moduleStartDate: area.moduleStartDate || null,
      summary: summarizeSlots(rows),
      byShift: {
        MORNING: summarizeSlots(rows.filter((row) => row.shift === 'MORNING')),
        EVENING: summarizeSlots(rows.filter((row) => row.shift === 'EVENING')),
      },
      slots: rows,
      itemStateSummary: itemStates,
      readings,
      readingsOutOfRange: readings.filter((reading) => reading.inRange === false).length,
      criticalFindings,
      faults: faultStatsForPeriod(closures, date, date, area.code),
    };
  });

  const overall = emptySlotSummary();
  for (const area of areas) addSummaryInto(overall, area.summary);
  finalizeSummary(overall);

  const periodSubmissions = period.submissions.filter(
    (submission) => !submission.seeded,
  );
  return {
    reportType: 'DAILY' as const,
    date,
    areaCode: query.areaCode ?? null,
    generatedAt: now,
    asOf: period.asOf,
    generatedBy: generatedBy(actor),
    summary: overall,
    areas,
    faults: faultStatsForPeriod(closures, date, date, null),
    seededSubmissions: period.submissions.filter((s) => s.seeded).length,
    correctionsApplied: periodSubmissions.reduce(
      (sum, submission) => sum + submission.corrections.length,
      0,
    ),
    // Amendment annotations + correction originals: manager/admin only.
    ...(managerView
      ? {
          annotations: await reportAnnotations('DAILY', date, areaCodes),
          corrections: correctionDetails(periodSubmissions),
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Weekly report (FR-037/FR-045/FR-066)
// ---------------------------------------------------------------------------

export interface WeeklyReportQuery {
  weekStart?: string;
}

interface TrendBucket {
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

function trendBuckets(
  submissions: SubmissionDocument[],
  templateCodes: string[],
  dates: string[],
): TrendBucket[] {
  const buckets = new Map<
    string,
    {
      bucket: TrendBucket;
      values: number[];
      dayValues: Map<string, { values: number[]; outOfRange: number }>;
    }
  >();
  for (const submission of submissions) {
    if (submission.seeded) continue;
    if (!templateCodes.includes(submission.templateCode)) continue;
    for (const reading of effectiveAnswers(submission).readings) {
      if (reading.readingKey !== 'roomTemperature' && reading.readingKey !== 'roomHumidity') {
        continue;
      }
      const key = `${submission.areaCode}|${reading.readingKey}`;
      let entry = buckets.get(key);
      if (!entry) {
        entry = {
          bucket: {
            areaCode: submission.areaCode,
            readingKey: reading.readingKey,
            label: reading.label,
            labelAr: reading.labelAr,
            unit: reading.unit,
            allowedMin: reading.allowedMin ?? null,
            allowedMax: reading.allowedMax ?? null,
            count: 0,
            min: null,
            max: null,
            average: null,
            outOfRange: 0,
            byDay: [],
          },
          values: [],
          dayValues: new Map(),
        };
        buckets.set(key, entry);
      }
      entry.values.push(reading.value);
      if (!reading.inRange) entry.bucket.outOfRange += 1;
      const day = entry.dayValues.get(submission.serviceDate) ?? {
        values: [],
        outOfRange: 0,
      };
      day.values.push(reading.value);
      if (!reading.inRange) day.outOfRange += 1;
      entry.dayValues.set(submission.serviceDate, day);
    }
  }
  const stats = (values: number[]) =>
    values.length === 0
      ? { count: 0, min: null, max: null, average: null }
      : {
          count: values.length,
          min: Math.min(...values),
          max: Math.max(...values),
          average:
            Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 10) / 10,
        };
  return [...buckets.values()]
    .map(({ bucket, values, dayValues }) => ({
      ...bucket,
      ...stats(values),
      byDay: dates.map((serviceDate) => {
        const day = dayValues.get(serviceDate);
        return {
          serviceDate,
          ...stats(day?.values ?? []),
          outOfRange: day?.outOfRange ?? 0,
        };
      }),
    }))
    .sort((a, b) =>
      `${a.areaCode}|${a.readingKey}`.localeCompare(`${b.areaCode}|${b.readingKey}`),
    );
}

export async function getWeeklyReport(
  actor: ChecklistActor,
  query: WeeklyReportQuery,
  now: Date = new Date(),
) {
  const weekStart = query.weekStart ?? weekStartSaturday(cairoDateString(now));
  if (!isSaturday(weekStart)) {
    throw new ApiError(
      400,
      'WEEK_START_NOT_SATURDAY',
      'weekStart must be a Saturday (reporting week is Saturday–Friday)',
      'checklistWeekStartNotSaturday',
    );
  }
  if (weekStart > cairoDateString(now)) {
    throw new ApiError(
      400,
      'FUTURE_REPORT_DATE',
      'Report week cannot start in the future',
      'checklistReportFutureDate',
    );
  }
  const dates = Array.from({ length: 7 }, (_, index) => addServiceDays(weekStart, index));
  const weekEnd = dates[6] as string;
  const areaCodes = [...CHECKLIST_AREA_CODES];
  const period = await loadPeriod(dates, areaCodes, now);
  const closures = await loadFaultClosures(areaCodes);

  const areas = period.areas.map((area) => ({
    areaCode: area.code,
    areaLabel: area.name,
    areaLabelAr: area.nameAr,
    moduleStartDate: area.moduleStartDate || null,
    summary: summarizeSlots(period.slotRows.filter((row) => row.areaCode === area.code)),
    faults: faultStatsForPeriod(closures, weekStart, weekEnd, area.code),
  }));
  const overall = emptySlotSummary();
  for (const area of areas) addSummaryInto(overall, area.summary);
  finalizeSummary(overall);

  const byDay = dates.map((serviceDate) => ({
    serviceDate,
    summary: summarizeSlots(
      period.slotRows.filter((row) => row.serviceDate === serviceDate),
    ),
    areas: areaCodes.map((areaCode) => ({
      areaCode,
      summary: summarizeSlots(
        period.slotRows.filter(
          (row) => row.serviceDate === serviceDate && row.areaCode === areaCode,
        ),
      ),
    })),
  }));

  // Per-engineer counts (manager/admin only — the route enforces it):
  // performed / late / critical counts, excused and emergency excluded,
  // no fabricated percentage (FR-037/FR-066).
  const engineerUsers = await User.find({ role: 'ENGINEER' })
    .select('name nameAr')
    .lean();
  const perEngineerMap = new Map<
    string,
    {
      engineerId: string;
      name: string;
      nameAr: string;
      performed: number;
      late: number;
      submittedLate: number;
      criticalFindings: number;
    }
  >();
  for (const user of engineerUsers) {
    perEngineerMap.set(user._id.toString(), {
      engineerId: user._id.toString(),
      name: user.name,
      nameAr: user.nameAr ?? user.name,
      performed: 0,
      late: 0,
      submittedLate: 0,
      criticalFindings: 0,
    });
  }
  for (const submission of period.submissions) {
    if (submission.seeded || submission.emergency) continue;
    if (submission.performerRole !== 'ENGINEER') continue;
    const key = submission.performerId.toString();
    const entry =
      perEngineerMap.get(key) ??
      {
        engineerId: key,
        name: submission.performerName,
        nameAr: submission.performerNameAr,
        performed: 0,
        late: 0,
        submittedLate: 0,
        criticalFindings: 0,
      };
    entry.performed += 1;
    if (submission.late) entry.late += 1;
    if (submission.submittedLate) entry.submittedLate += 1;
    entry.criticalFindings += criticalCount(submission);
    perEngineerMap.set(key, entry);
  }
  const perEngineer = [...perEngineerMap.values()].sort(
    (a, b) => b.performed - a.performed || a.name.localeCompare(b.name),
  );

  // Recurring PARTIAL/DOWN deduped per device/facility item per day.
  const recurringMap = new Map<
    string,
    {
      areaCode: ChecklistAreaCode;
      itemKey: string;
      deviceId: string | null;
      label: string;
      labelAr: string;
      days: Set<string>;
      occurrences: number;
      worstState: ChecklistResultState;
      lastSeenDate: string;
    }
  >();
  for (const submission of period.submissions) {
    if (submission.seeded) continue;
    for (const item of effectiveAnswers(submission).itemResults) {
      if (item.state === 'OK') continue;
      const deviceKey = item.deviceId ? item.deviceId.toString() : item.itemKey;
      const key = `${submission.areaCode}|${deviceKey}`;
      const entry =
        recurringMap.get(key) ??
        {
          areaCode: submission.areaCode,
          itemKey: item.itemKey,
          deviceId: item.deviceId ? item.deviceId.toString() : null,
          label: item.label,
          labelAr: item.labelAr,
          days: new Set<string>(),
          occurrences: 0,
          worstState: item.state,
          lastSeenDate: submission.serviceDate,
        };
      entry.days.add(submission.serviceDate);
      entry.occurrences += 1;
      if (item.state === 'DOWN') entry.worstState = 'DOWN';
      if (submission.serviceDate > entry.lastSeenDate) {
        entry.lastSeenDate = submission.serviceDate;
      }
      entry.label = item.label;
      entry.labelAr = item.labelAr;
      recurringMap.set(key, entry);
    }
  }
  const recurring = [...recurringMap.values()]
    .map((entry) => ({
      areaCode: entry.areaCode,
      itemKey: entry.itemKey,
      deviceId: entry.deviceId,
      label: entry.label,
      labelAr: entry.labelAr,
      days: entry.days.size,
      occurrences: entry.occurrences,
      worstState: entry.worstState,
      lastSeenDate: entry.lastSeenDate,
    }))
    .sort((a, b) => b.days - a.days || b.occurrences - a.occurrences);

  // KPI attainment: approved handovers only, period intersecting the
  // week, latest approved per area, self-reported (FR-037/FR-053).
  const approvedHandovers = await HandoverRecord.find({
    status: 'APPROVED',
    seeded: false,
    kpiPeriodStart: { $lte: weekEnd },
    kpiPeriodEnd: { $gte: weekStart },
  }).sort({ 'approval.at': -1, createdAt: -1 });
  const seededApproved = await HandoverRecord.countDocuments({
    status: 'APPROVED',
    seeded: true,
    kpiPeriodStart: { $lte: weekEnd },
    kpiPeriodEnd: { $gte: weekStart },
  });
  const kpiByArea = new Map<string, (typeof approvedHandovers)[number]>();
  for (const handover of approvedHandovers) {
    if (!kpiByArea.has(handover.areaCode)) kpiByArea.set(handover.areaCode, handover);
  }
  const kpis = areaCodes.map((areaCode) => {
    const handover = kpiByArea.get(areaCode);
    if (!handover) {
      return { areaCode, handover: null, values: [] as Array<Record<string, unknown>> };
    }
    return {
      areaCode,
      handover: {
        id: handover._id.toString(),
        number: handover.number,
        approvedAt: handover.approval?.at ?? null,
        kpiSourceNote: handover.kpiSourceNote,
        kpiPeriodStart: handover.kpiPeriodStart,
        kpiPeriodEnd: handover.kpiPeriodEnd,
        selfReported: true as const,
      },
      values: handover.kpis.map((kpi) => ({
        kpiKey: kpi.kpiKey,
        label: kpi.label,
        labelAr: kpi.labelAr,
        value: kpi.value,
        unit: kpi.unit,
        target: kpi.target,
        targetAr: kpi.targetAr,
        attained: kpi.attained,
        selfReported: true as const,
      })),
    };
  });

  const periodSubmissions = period.submissions.filter((s) => !s.seeded);
  return {
    reportType: 'WEEKLY' as const,
    weekStart,
    weekEnd,
    dates,
    generatedAt: now,
    asOf: period.asOf,
    generatedBy: generatedBy(actor),
    summary: overall,
    areas,
    byDay,
    perEngineer,
    recurring,
    trends: trendBuckets(period.submissions, ['DC_RECEIVING', 'CCTV_RECEIVING'], dates),
    maintenanceTrends: trendBuckets(period.submissions, ['DC_MAINTENANCE'], dates),
    faults: faultStatsForPeriod(closures, weekStart, weekEnd, null),
    kpis,
    seededExcluded: {
      submissions: period.submissions.filter((s) => s.seeded).length,
      approvedHandovers: seededApproved,
    },
    correctionsApplied: periodSubmissions.reduce(
      (sum, submission) => sum + submission.corrections.length,
      0,
    ),
    annotations: await reportAnnotations('WEEKLY', weekStart, areaCodes),
    corrections: correctionDetails(periodSubmissions),
  };
}

/**
 * Manager/admin dashboard checklist summary (T056, FR-004/FR-050): real
 * numbers from the same slot derivation as the daily report, so the
 * dashboard and the report can never disagree.
 */
export async function checklistDashboardSummary(now: Date = new Date()) {
  const today = cairoDateString(now);
  const period = await loadPeriod([today], [...CHECKLIST_AREA_CODES], now);
  const summary = summarizeSlots(period.slotRows);
  const openFaults = await FaultReport.countDocuments({
    openFaultKey: { $exists: true },
    seeded: false,
  });
  return {
    serviceDate: today,
    expectedToday: summary.expected,
    doneToday: summary.done,
    pendingToday: summary.pending,
    missedToday: summary.missed,
    excusedToday: summary.excused,
    emergencyToday: summary.emergency,
    criticalToday: summary.criticalFindings,
    openFaults,
    complianceRate: summary.compliancePercent,
    complianceLabel: summary.complianceLabel,
    denominator: summary.denominator,
    slots: period.slotRows.map((row) => ({
      areaCode: row.areaCode,
      templateCode: row.templateCode,
      templateLabel: row.templateLabel,
      templateLabelAr: row.templateLabelAr,
      shift: row.shift,
      state: row.state,
      emergency: row.submission?.emergency ?? false,
      performerName: row.submission?.performerName ?? null,
      performerNameAr: row.submission?.performerNameAr ?? null,
      criticalCount: row.submission?.criticalCount ?? 0,
    })),
  };
}
