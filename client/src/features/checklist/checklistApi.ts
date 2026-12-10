import { api } from '@/lib/api';
import { toQueryString } from '@/lib/queryString';
import type { PaginatedResponse } from '@/types/api';
import type {
  ChecklistArea,
  ChecklistAreaCode,
  ChecklistDevice,
  CreateChecklistDeviceInput,
  DeviceHistory,
  UpdateChecklistDeviceInput,
} from '@/types/checklist';

export interface ListDevicesParams {
  areaCode?: ChecklistAreaCode;
  includeInactive?: boolean;
  page?: number;
  limit?: number;
}

/** Device registry API (spec 003 Phase 2, role-gated server-side). */
export const checklistApi = {
  listAreas(): Promise<{ areas: ChecklistArea[] }> {
    return api.get<{ areas: ChecklistArea[] }>('/checklist/areas');
  },
  listDevices(
    params: ListDevicesParams = {},
  ): Promise<PaginatedResponse<ChecklistDevice>> {
    return api.get<PaginatedResponse<ChecklistDevice>>(
      `/checklist/devices${toQueryString(params)}`,
    );
  },
  createDevice(
    input: CreateChecklistDeviceInput,
  ): Promise<{ device: ChecklistDevice }> {
    return api.post<{ device: ChecklistDevice }>('/checklist/devices', input);
  },
  updateDevice(
    id: string,
    input: UpdateChecklistDeviceInput,
  ): Promise<{ device: ChecklistDevice }> {
    return api.patch<{ device: ChecklistDevice }>(`/checklist/devices/${id}`, input);
  },
  deviceHistory(id: string): Promise<DeviceHistory> {
    return api.get<DeviceHistory>(`/checklist/devices/${id}/history`);
  },
};

import type {
  ChecklistEngineer,
  ChecklistSubmissionDetail,
  ChecklistSubmissionSummary,
  ChecklistTemplate,
  ChecklistTemplateCode,
  CreateChecklistSubmissionInput,
  SubmitChecklistResponse,
  TodayBoard,
} from '@/types/checklist';

export interface ListSubmissionsParams {
  areaCode?: ChecklistAreaCode;
  templateCode?: ChecklistTemplateCode;
  shift?: 'MORNING' | 'EVENING';
  performerId?: string;
  deviceId?: string;
  from?: string;
  to?: string;
  hasCritical?: boolean;
  page?: number;
  limit?: number;
}

/** Phase 3 template/board/submission/history API. */
export const checklistCheckApi = {
  getTemplate(code: ChecklistTemplateCode): Promise<{ template: ChecklistTemplate }> {
    return api.get<{ template: ChecklistTemplate }>(`/checklist/templates/${code}`);
  },
  todayBoard(date?: string): Promise<TodayBoard> {
    return api.get<TodayBoard>(`/checklist/today${toQueryString({ date })}`);
  },
  submit(input: CreateChecklistSubmissionInput): Promise<SubmitChecklistResponse> {
    return api.post<SubmitChecklistResponse>('/checklist/submissions', input);
  },
  listSubmissions(
    params: ListSubmissionsParams = {},
  ): Promise<PaginatedResponse<ChecklistSubmissionSummary>> {
    return api.get<PaginatedResponse<ChecklistSubmissionSummary>>(
      `/checklist/submissions${toQueryString(params)}`,
    );
  },
  getSubmission(id: string): Promise<{ submission: ChecklistSubmissionDetail }> {
    return api.get<{ submission: ChecklistSubmissionDetail }>(
      `/checklist/submissions/${id}`,
    );
  },
  listEngineers(): Promise<{ engineers: ChecklistEngineer[] }> {
    return api.get<{ engineers: ChecklistEngineer[] }>('/checklist/engineers');
  },
};

import type {
  AssessFaultInput,
  ChecklistFault,
  ChecklistFaultFinalStatus,
  CreateManualFaultInput,
} from '@/types/checklist';

export interface ListFaultsParams {
  areaCode?: ChecklistAreaCode;
  derivedStatus?: ChecklistFaultFinalStatus;
  deviceId?: string;
  page?: number;
  limit?: number;
}

/** Phase 4 fault-report API (MNU-DC-F-01). */
export const checklistFaultApi = {
  listFaults(
    params: ListFaultsParams = {},
  ): Promise<PaginatedResponse<ChecklistFault>> {
    return api.get<PaginatedResponse<ChecklistFault>>(
      `/checklist/faults${toQueryString(params)}`,
    );
  },
  getFault(id: string): Promise<{ fault: ChecklistFault }> {
    return api.get<{ fault: ChecklistFault }>(`/checklist/faults/${id}`);
  },
  createFault(
    input: CreateManualFaultInput,
  ): Promise<{ fault: ChecklistFault; appended: boolean }> {
    return api.post<{ fault: ChecklistFault; appended: boolean }>(
      '/checklist/faults',
      input,
    );
  },
  assessFault(
    id: string,
    input: AssessFaultInput,
  ): Promise<{ fault: ChecklistFault }> {
    return api.patch<{ fault: ChecklistFault }>(
      `/checklist/faults/${id}/assess`,
      input,
    );
  },
  escalateFault(id: string, note: string): Promise<{ fault: ChecklistFault }> {
    return api.patch<{ fault: ChecklistFault }>(
      `/checklist/faults/${id}/escalate`,
      { note },
    );
  },
  clearEscalation(
    id: string,
    note?: string,
  ): Promise<{ fault: ChecklistFault }> {
    return api.patch<{ fault: ChecklistFault }>(
      `/checklist/faults/${id}/clear-escalation`,
      { note },
    );
  },
};

import type {
  ChecklistCorrection,
  CorrectionStatus,
  CreateAmendmentInput,
  CreateCorrectionInput,
  ExcusedSlot,
  OverdueSummary,
  SlotIdentityInput,
} from '@/types/checklist';

/** Phase 5 absence/error-path API (FR-042–FR-046/FR-050/FR-052). */
export const checklistExceptionApi = {
  submitEmergency(
    input: CreateChecklistSubmissionInput & { emergencyReason: string },
  ): Promise<SubmitChecklistResponse> {
    return api.post<SubmitChecklistResponse>(
      '/checklist/submissions/emergency',
      input,
    );
  },
  excuseSlot(input: SlotIdentityInput): Promise<{ slot: ExcusedSlot }> {
    return api.post<{ slot: ExcusedSlot }>('/checklist/slots/excuse', input);
  },
  unexcuseSlot(input: SlotIdentityInput): Promise<{ slot: ExcusedSlot }> {
    return api.post<{ slot: ExcusedSlot }>('/checklist/slots/unexcuse', input);
  },
  acknowledgeOverdue(
    input:
      | { date: string }
      | {
          areaCode: ChecklistAreaCode;
          templateCode: ChecklistTemplateCode;
          serviceDate: string;
          shift: 'MORNING' | 'EVENING';
        },
  ): Promise<{ acknowledged: number; overdue: OverdueSummary }> {
    return api.post<{ acknowledged: number; overdue: OverdueSummary }>(
      '/checklist/overdue/acknowledge',
      input,
    );
  },
  requestCorrection(
    submissionId: string,
    input: CreateCorrectionInput,
  ): Promise<{ correction: ChecklistCorrection }> {
    return api.post<{ correction: ChecklistCorrection }>(
      `/checklist/submissions/${submissionId}/corrections`,
      input,
    );
  },
  listCorrections(
    status?: CorrectionStatus,
  ): Promise<PaginatedResponse<ChecklistCorrection>> {
    return api.get<PaginatedResponse<ChecklistCorrection>>(
      `/checklist/corrections${toQueryString({ status, limit: 50 })}`,
    );
  },
  approveCorrection(
    id: string,
  ): Promise<{ correction: ChecklistCorrection }> {
    return api.patch<{ correction: ChecklistCorrection }>(
      `/checklist/corrections/${id}/approve`,
      {},
    );
  },
  rejectCorrection(
    id: string,
    reason: string,
  ): Promise<{ correction: ChecklistCorrection }> {
    return api.patch<{ correction: ChecklistCorrection }>(
      `/checklist/corrections/${id}/reject`,
      { reason },
    );
  },
  voidSubmission(
    submissionId: string,
    reason: string,
  ): Promise<{ submission: ChecklistSubmissionDetail }> {
    return api.post<{ submission: ChecklistSubmissionDetail }>(
      `/checklist/submissions/${submissionId}/void`,
      { reason },
    );
  },
  addAmendment(
    submissionId: string,
    input: CreateAmendmentInput,
  ): Promise<{ submission: ChecklistSubmissionDetail }> {
    return api.post<{ submission: ChecklistSubmissionDetail }>(
      `/checklist/submissions/${submissionId}/amendments`,
      input,
    );
  },
};

import type {
  ChecklistReference,
  CreateHandoverInput,
  HandoverDetail,
  HandoverStatus,
  HandoverSummary,
  UpdateHandoverInput,
} from '@/types/checklist';

export interface ListHandoversParams {
  areaCode?: ChecklistAreaCode;
  status?: HandoverStatus;
  page?: number;
  limit?: number;
}

/** Phase 6 handover-minutes API (FR-027–FR-030/FR-053). */
export const checklistHandoverApi = {
  reference(): Promise<ChecklistReference> {
    return api.get<ChecklistReference>('/checklist/reference');
  },
  listHandovers(
    params: ListHandoversParams = {},
  ): Promise<PaginatedResponse<HandoverSummary>> {
    return api.get<PaginatedResponse<HandoverSummary>>(
      `/checklist/handovers${toQueryString(params)}`,
    );
  },
  getHandover(id: string): Promise<{ handover: HandoverDetail }> {
    return api.get<{ handover: HandoverDetail }>(`/checklist/handovers/${id}`);
  },
  createHandover(
    input: CreateHandoverInput,
  ): Promise<{ handover: HandoverDetail }> {
    return api.post<{ handover: HandoverDetail }>('/checklist/handovers', input);
  },
  updateHandover(
    id: string,
    input: UpdateHandoverInput,
  ): Promise<{ handover: HandoverDetail }> {
    return api.patch<{ handover: HandoverDetail }>(
      `/checklist/handovers/${id}`,
      input,
    );
  },
  withdrawHandover(
    id: string,
    reason?: string,
  ): Promise<{ handover: HandoverDetail }> {
    return api.post<{ handover: HandoverDetail }>(
      `/checklist/handovers/${id}/withdraw`,
      { reason },
    );
  },
  acceptHandover(id: string): Promise<{ handover: HandoverDetail }> {
    return api.post<{ handover: HandoverDetail }>(
      `/checklist/handovers/${id}/accept`,
      {},
    );
  },
  cloneHandover(id: string): Promise<{ handover: HandoverDetail }> {
    return api.post<{ handover: HandoverDetail }>(
      `/checklist/handovers/${id}/clone`,
      {},
    );
  },
  approveHandover(id: string): Promise<{ handover: HandoverDetail }> {
    return api.patch<{ handover: HandoverDetail }>(
      `/checklist/handovers/${id}/approve`,
      {},
    );
  },
  rejectHandover(
    id: string,
    reason: string,
  ): Promise<{ handover: HandoverDetail }> {
    return api.patch<{ handover: HandoverDetail }>(
      `/checklist/handovers/${id}/reject`,
      { reason },
    );
  },
  addAmendment(
    id: string,
    text: string,
  ): Promise<{ handover: HandoverDetail }> {
    return api.post<{ handover: HandoverDetail }>(
      `/checklist/handovers/${id}/amendments`,
      { text },
    );
  },
};

import type { DailyReport, WeeklyReport } from '@/types/checklist';

/** Phase 7 reports API (FR-036/FR-037; weekly manager/admin only). */
export const checklistReportApi = {
  dailyReport(params: { date?: string; areaCode?: ChecklistAreaCode } = {}): Promise<DailyReport> {
    return api.get<DailyReport>(`/checklist/reports/daily${toQueryString(params)}`);
  },
  weeklyReport(params: { weekStart?: string } = {}): Promise<WeeklyReport> {
    return api.get<WeeklyReport>(`/checklist/reports/weekly${toQueryString(params)}`);
  },
};
