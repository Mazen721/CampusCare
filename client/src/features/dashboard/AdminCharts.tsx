import { Building2, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { enumLabel } from '@/lib/labels';
import { cn, formatNumber } from '@/lib/utils';
import type { Role } from '@/types/auth';
import type { AdminDashboard } from '@/types/dashboard';

const BUILDING_AR_FALLBACK: Record<string, string> = {
  'Administration & Central Library Building': 'مبنى إدارة الجامعة والمكتبة المركزية',
  'Medical Sector Complex A & B': 'مجمع الكليات الطبية',
  'Engineering & Technological Complex A & B': 'مجمع الكليات الهندسية والتكنولوجية',
  'Humanities & Business Building': 'مبنى العلوم الإنسانية والاقتصاد وإدارة الأعمال',
  'Central Workshops & Laboratories Building': 'مبنى الورش والمعامل المركزية',
  'Student Activities & Sports Complex': 'منطقة الأنشطة الطلابية والملاعب الرياضية',
  'Engineering & Technological Complex': 'مجمع الكليات الهندسية والتكنولوجية',
  'Medical Sector Complex': 'مجمع الكليات الطبية',
};

const MODULE_LABEL_KEYS: Record<string, string> = {
  Requests: 'dashboard.requests',
  'Work Orders': 'nav.workOrders',
  Maintenance: 'dashboard.maintenance',
};

const ROLE_DOT_CLASSES: Record<Role, string> = {
  STUDENT_EMPLOYEE: 'bg-sky-500',
  ENGINEER: 'bg-teal-500',
  TECHNICIAN: 'bg-emerald-500',
  MAINTENANCE_MANAGER: 'bg-mnu-gold',
  SUPER_ADMIN: 'bg-violet-500',
};

const BUILDING_BAR_CLASSES = ['bg-mnu-navy', 'bg-teal-500', 'bg-violet-500', 'bg-sky-500', 'bg-emerald-500', 'bg-mnu-gold'];

interface NormalizedBuildingRow { building: string; maintenance: number }

function normalizeBuildingData(items: AdminDashboard['analytics']['activityByBuilding'], isArabic: boolean): NormalizedBuildingRow[] {
  const merged = new Map<string, NormalizedBuildingRow>();
  for (const item of items) {
    const enName = (item.name || item.building || '').trim();
    const arName = (item.nameAr || item.buildingAr || '').trim() || BUILDING_AR_FALLBACK[enName] || '';
    const label = isArabic && arName ? arName : enName;
    const key = enName || label;
    if (!key) continue;
    const current = merged.get(key) ?? { building: label, maintenance: 0 };
    current.maintenance += item.maintenance;
    merged.set(key, current);
  }
  return Array.from(merged.values()).sort((a, b) => b.maintenance - a.maintenance).slice(0, 6);
}

function BuildingLoadCard({ buildings }: { buildings: NormalizedBuildingRow[] }) {
  const { t } = useTranslation();
  const maxLoad = Math.max(...buildings.map((item) => item.maintenance), 1);
  return (
    <div className="flex min-w-0 flex-col rounded-3xl border border-border/70 bg-card shadow-card lg:col-span-7">
      <div className="border-b border-border/70 px-5 py-4 sm:px-6">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-100 text-sky-700"><Building2 className="h-4 w-4" aria-hidden="true" /></span>
          {t('dashboard.adminBuildingMatrixTitle')}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{t('dashboard.adminBuildingMatrixDesc')}</p>
      </div>
      {buildings.length === 0 ? (
        <div className="p-5 sm:p-6">
          <p className="flex h-[220px] items-center justify-center rounded-2xl border border-dashed border-border bg-secondary/35 px-4 text-center text-sm text-muted-foreground">{t('dashboard.noRequestsInPeriod')}</p>
        </div>
      ) : (
        <ul className="space-y-3 p-4 sm:p-5">
          {buildings.map((building, index) => {
            const pct = Math.max(building.maintenance > 0 ? 4 : 0, Math.round((building.maintenance / maxLoad) * 100));
            return (
              <li key={building.building} className="rounded-2xl border border-border/70 bg-card p-4 shadow-item">
                <div className="flex items-center justify-between gap-3">
                  <span dir="auto" className="min-w-0 truncate text-sm font-extrabold text-foreground">{building.building}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {index === 0 && building.maintenance > 0 ? (
                      <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-800">{t('dashboard.adminTopLoadBadge')}</span>
                    ) : null}
                    <span className="text-lg font-black tabular-nums text-mnu-navy">{formatNumber(building.maintenance)}</span>
                  </span>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${building.building}: ${formatNumber(building.maintenance)}`}>
                  <div className={cn('h-full rounded-full transition-[width] duration-300', BUILDING_BAR_CLASSES[index % BUILDING_BAR_CLASSES.length])} style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function RoleGovernanceCard({ usersByRole, moduleVolume }: {
  usersByRole: AdminDashboard['analytics']['usersByRole'];
  moduleVolume: AdminDashboard['analytics']['moduleVolume'];
}) {
  const { t } = useTranslation();
  const totalAccounts = usersByRole.reduce((sum, entry) => sum + entry.count, 0);
  const localizedModules = moduleVolume
    .filter((item) => MODULE_LABEL_KEYS[item.module])
    .map((item) => ({ key: item.module, label: t(MODULE_LABEL_KEYS[item.module]!), count: item.count }));
  const hasModuleActivity = localizedModules.some((item) => item.count > 0);
  const maxVolume = Math.max(...localizedModules.map((item) => item.count), 1);
  return (
    <div className="flex min-w-0 flex-col rounded-3xl border border-border/70 bg-card p-5 shadow-card sm:p-6 lg:col-span-5">
      <div className="border-b border-border/70 pb-4">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-700"><ShieldCheck className="h-4 w-4" aria-hidden="true" /></span>
          {t('dashboard.adminRoleGovernanceTitle')}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{t('dashboard.adminRoleGovernanceDesc', { count: formatNumber(totalAccounts) })}</p>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
        {usersByRole.map((entry) => (
          <div key={entry.role} className="flex items-center justify-between rounded-2xl bg-secondary/45 px-3.5 py-3">
            <span className="flex min-w-0 items-center gap-2 font-bold text-foreground">
              <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', ROLE_DOT_CLASSES[entry.role] ?? 'bg-mnu-navy')} aria-hidden="true" />
              <span className="truncate">{enumLabel('role', entry.role)}</span>
            </span>
            <span className="ms-2 shrink-0 text-base font-black tabular-nums text-mnu-navy">{formatNumber(entry.count)}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 space-y-3 text-xs">
        <p className="font-extrabold text-foreground">{t('dashboard.adminCrossModuleVolumeHeading')}</p>
        {!hasModuleActivity ? (
          <p className="flex h-24 items-center justify-center rounded-2xl border border-dashed border-border bg-secondary/35 px-4 text-center text-muted-foreground">{t('dashboard.noActivityInPeriod')}</p>
        ) : localizedModules.map((item, index) => (
          <div key={item.key} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-bold">
              <span className="truncate text-muted-foreground">{item.label}</span>
              <span className="shrink-0 tabular-nums text-foreground">{formatNumber(item.count)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary">
              <div className={cn('h-full rounded-full transition-[width] duration-300', BUILDING_BAR_CLASSES[index % BUILDING_BAR_CLASSES.length])} style={{ width: `${Math.round((item.count / maxVolume) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** FR-032 Row 2: single-series building load + role governance. */
export function AdminCharts({ analytics }: { analytics: AdminDashboard['analytics'] }) {
  const { t, i18n } = useTranslation();
  const buildingData = normalizeBuildingData(analytics.activityByBuilding, i18n.language === 'ar');
  return (
    <section aria-label={t('dashboard.activityByBuilding')} className="grid gap-6 lg:grid-cols-12">
      <BuildingLoadCard buildings={buildingData} />
      <RoleGovernanceCard usersByRole={analytics.usersByRole} moduleVolume={analytics.moduleVolume} />
    </section>
  );
}
