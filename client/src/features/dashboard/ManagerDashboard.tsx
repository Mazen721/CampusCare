import { Inbox } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FocalHero } from '@/features/dashboard/FocalHero';
import { ManagerCharts } from '@/features/dashboard/ManagerCharts';
import { ManagerSummaryGrid } from '@/features/dashboard/ManagerSummaryGrid';
import { ManagerTriageLedgers } from '@/features/dashboard/ManagerTriageLedgers';
import { formatNumber } from '@/lib/utils';
import type { ManagerDashboard as ManagerDashboardData } from '@/types/dashboard';

export function ManagerDashboard({ data }: { data: ManagerDashboardData }) {
  const { t } = useTranslation();
  const metrics = data.metrics;
  const pending =
    (metrics.requestsByStatus.SUBMITTED ?? 0) +
    (metrics.requestsByStatus.UNDER_REVIEW ?? 0) +
    (metrics.requestsByStatus.REOPENED ?? 0);
  const urgent = metrics.overdueWorkOrders > 0;
  return (
    <div className="space-y-6">
      <FocalHero
        eyebrow={urgent ? t('dashboard.managerFocalUrgentEyebrow') : t('dashboard.managerFocalEyebrow')}
        title={urgent ? t('dashboard.managerFocalUrgentTitle') : pending > 0 ? t('dashboard.managerFocalPendingTitle') : t('dashboard.managerFocalClearTitle')}
        description={t('dashboard.managerFocalDesc')}
        icon={Inbox}
        urgent={urgent}
        stats={[
          { label: t('dashboard.managerPendingReview'), value: formatNumber(pending), tone: 'gold' },
          { label: t('dashboard.overdue'), value: formatNumber(metrics.overdueWorkOrders), tone: urgent ? 'rose' : 'emerald' },
          { label: t('dashboard.activeWorkOrders'), value: formatNumber(metrics.activeWorkOrders), tone: 'sky' },
        ]}
        ctaLabel={t('dashboard.reviewRequests')}
        ctaTo="/maintenance/request-queue"
      />
      <ManagerSummaryGrid metrics={metrics} />
      <ManagerTriageLedgers metrics={metrics} />
      <ManagerCharts metrics={metrics} />
    </div>
  );
}
