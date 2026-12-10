import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AdminCharts } from '@/features/dashboard/AdminCharts';
import { AdminGovernanceLedgers } from '@/features/dashboard/AdminGovernanceLedgers';
import { AdminSummaryGrid } from '@/features/dashboard/AdminSummaryGrid';
import { FocalHero } from '@/features/dashboard/FocalHero';
import { formatNumber } from '@/lib/utils';
import type { AdminDashboard as AdminDashboardData } from '@/types/dashboard';

/** FR-032: focal health hero, two monitors, building chart + governance, ledgers. */
export function AdminDashboard({ data }: { data: AdminDashboardData }) {
  const { t } = useTranslation();
  const { totals, analytics } = data;
  const activeRatio = totals.users > 0 ? Math.round((totals.activeUsers / totals.users) * 100) : 0;
  return (
    <div className="space-y-6">
      <FocalHero
        eyebrow={t('dashboard.adminFocalEyebrow')}
        title={t('dashboard.adminFocalTitle')}
        description={t('dashboard.adminFocalDesc')}
        icon={ShieldCheck}
        stats={[
          { label: t('dashboard.adminActiveRatioPill', { pct: formatNumber(activeRatio) }), value: `${formatNumber(activeRatio)}%`, tone: 'emerald' },
          { label: t('dashboard.adminTotalRequestsLabel'), value: formatNumber(totals.maintenanceRequests), tone: 'gold' },
          { label: t('dashboard.adminWorkOrdersIssuedLabel'), value: formatNumber(totals.workOrders), tone: 'sky' },
        ]}
        ctaLabel={t('dashboard.openActivityLogs')}
        ctaTo="/activity-logs"
      />
      <AdminSummaryGrid totals={totals} />
      {analytics ? <AdminCharts analytics={analytics} /> : null}
      <AdminGovernanceLedgers totals={totals} />
    </div>
  );
}
