import type { TFunction } from 'i18next';
import { tr } from '@/i18n/localize';
import type { StudentDashboard as StudentDashboardData } from '@/types/dashboard';
import type { RequestStatus } from '@/types/meta';

export type TrackerTone = 'navy' | 'emerald' | 'danger';

export interface StudentTrackerProgress {
  activeStep: 1 | 2 | 3;
  tone: TrackerTone;
  steps: [string, string, string];
}

export interface StudentTrackerItem {
  id: string;
  to: string;
  code: string;
  title: string;
  status: RequestStatus;
  priority: string;
  createdAt: string;
  progress: StudentTrackerProgress;
}

const REQUEST_PROGRESS_MAP: Record<
  RequestStatus,
  { activeStep: 1 | 2 | 3; tone: TrackerTone; step2Key: string; step3Key: string }
> = {
  SUBMITTED: { activeStep: 1, tone: 'navy', step2Key: 'dashboard.studentStepUnderReview', step3Key: 'dashboard.studentStepCompleted' },
  UNDER_REVIEW: { activeStep: 2, tone: 'navy', step2Key: 'dashboard.studentStepUnderReview', step3Key: 'dashboard.studentStepCompleted' },
  APPROVED: { activeStep: 2, tone: 'navy', step2Key: 'dashboard.studentStepInProgress', step3Key: 'dashboard.studentStepCompleted' },
  IN_PROGRESS: { activeStep: 2, tone: 'navy', step2Key: 'dashboard.studentStepInProgress', step3Key: 'dashboard.studentStepCompleted' },
  REOPENED: { activeStep: 2, tone: 'navy', step2Key: 'dashboard.studentStepInProgress', step3Key: 'dashboard.studentStepCompleted' },
  COMPLETED: { activeStep: 3, tone: 'emerald', step2Key: 'dashboard.studentStepInProgress', step3Key: 'dashboard.studentStepCompleted' },
  CLOSED: { activeStep: 3, tone: 'emerald', step2Key: 'dashboard.studentStepInProgress', step3Key: 'dashboard.studentStepCompleted' },
  REJECTED: { activeStep: 3, tone: 'danger', step2Key: 'dashboard.studentStepUnderReview', step3Key: 'dashboard.studentStepRejected' },
};

function resolveMaintenanceProgress(status: RequestStatus, t: TFunction): StudentTrackerProgress {
  const spec = REQUEST_PROGRESS_MAP[status] ?? REQUEST_PROGRESS_MAP.SUBMITTED;
  return {
    activeStep: spec.activeStep,
    tone: spec.tone,
    steps: [t('dashboard.studentStepSubmitted'), t(spec.step2Key), t(spec.step3Key)],
  };
}

export function buildMaintenanceTrackerItems(
  requests: StudentDashboardData['requests']['recent'],
  t: TFunction,
): StudentTrackerItem[] {
  return requests.map((request) => ({
    id: `req-${request.id}`,
    to: `/maintenance/requests/${request.id}`,
    code: request.requestNumber,
    title: tr(request, 'title'),
    status: request.status,
    priority: request.priority,
    createdAt: request.createdAt,
    progress: resolveMaintenanceProgress(request.status, t),
  }));
}
