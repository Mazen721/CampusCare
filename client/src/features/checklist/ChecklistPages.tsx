import {
  ClipboardCheck,
  FileCheck2,
  History,
  MonitorCog,
  OctagonAlert,
  Server,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { cn } from '@/lib/utils';

export type ChecklistSection =
  | 'today'
  | 'history'
  | 'devices'
  | 'faults'
  | 'handovers'
  | 'reports';

interface SectionTab {
  section: ChecklistSection;
  labelKey: string;
  to: string;
  icon: LucideIcon;
}

const SECTION_TABS: SectionTab[] = [
  { section: 'today', labelKey: 'nav.checklistToday', to: '/checklist/today', icon: ClipboardCheck },
  { section: 'history', labelKey: 'nav.checklistHistory', to: '/checklist/history', icon: History },
  { section: 'devices', labelKey: 'nav.checklistDevices', to: '/checklist/devices', icon: Server },
  { section: 'faults', labelKey: 'nav.checklistFaults', to: '/checklist/faults', icon: OctagonAlert },
  { section: 'handovers', labelKey: 'nav.checklistHandovers', to: '/checklist/handovers', icon: FileCheck2 },
  { section: 'reports', labelKey: 'nav.checklistReports', to: '/checklist/reports', icon: MonitorCog },
];

export function ChecklistTabs({ active }: { active: ChecklistSection }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  // Engineers see their five sections; manager/admin tabs add Reports
  // (the grouped «القوائم اليومية» entry, FR-061).
  const tabs =
    user?.role === 'ENGINEER'
      ? SECTION_TABS.filter((tab) => tab.section !== 'reports')
      : SECTION_TABS;
  return (
    <nav
      aria-label={t('nav.dailyChecklists')}
      className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 print:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map(({ section, labelKey, to, icon: Icon }) => (
        <NavLink
          key={section}
          to={to}
          aria-current={section === active ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-[0.98]',
            section === active
              ? 'border-mnu-navy bg-mnu-navy text-white shadow-float'
              : 'border-border/80 bg-card text-foreground hover:border-mnu-gold hover:text-mnu-navy',
          )}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">{t(labelKey)}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function ChecklistHero({
  title,
  subtitle,
  icon: Icon,
  stats,
}: {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  stats?: Array<{ value: string; label: string }>;
}) {
  const { t } = useTranslation();
  return (
    <header className="bg-hero-navy relative overflow-hidden rounded-3xl p-6 text-white shadow-hero sm:p-8">
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold">
            <span className="h-1.5 w-1.5 rounded-full bg-mnu-gold" aria-hidden="true" />
            {t('checklist.eyebrow')}
          </span>
          <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-white/70">{subtitle}</p>
        </div>
        {stats ? (
          <dl className="grid shrink-0 grid-cols-3 gap-3 lg:w-[360px]">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-white/15 bg-white/[0.08] p-2.5 text-center sm:p-3.5"
              >
                <dd className="text-xl font-black tabular-nums text-mnu-gold sm:text-3xl">
                  {stat.value}
                </dd>
                <dt className="mt-1 text-[10px] font-bold leading-snug text-white/65 sm:text-[11px]">
                  {stat.label}
                </dt>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      <Icon
        className="pointer-events-none absolute -bottom-10 end-6 h-40 w-40 text-white/[0.06]"
        strokeWidth={1.1}
        aria-hidden="true"
      />
    </header>
  );
}
