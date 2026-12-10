import {
  Armchair,
  Droplets,
  Hammer,
  MonitorSmartphone,
  Network,
  Snowflake,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface CategoryStyle {
  icon: LucideIcon;
  chipClass: string;
  tileClass: string;
  barClass: string;
}

const STYLES: Record<string, CategoryStyle> = {
  Electrical: {
    icon: Zap,
    chipClass: 'bg-amber-50 text-amber-800 ring-amber-600/25',
    tileClass: 'bg-amber-100 text-amber-700',
    barClass: 'bg-amber-500',
  },
  Plumbing: {
    icon: Droplets,
    chipClass: 'bg-sky-50 text-sky-800 ring-sky-600/25',
    tileClass: 'bg-sky-100 text-sky-700',
    barClass: 'bg-sky-500',
  },
  'Air Conditioning': {
    icon: Snowflake,
    chipClass: 'bg-cyan-50 text-cyan-800 ring-cyan-600/25',
    tileClass: 'bg-cyan-100 text-cyan-700',
    barClass: 'bg-cyan-500',
  },
  Hardware: {
    icon: MonitorSmartphone,
    chipClass: 'bg-indigo-50 text-indigo-800 ring-indigo-600/25',
    tileClass: 'bg-indigo-100 text-indigo-700',
    barClass: 'bg-indigo-500',
  },
  Software: {
    icon: MonitorSmartphone,
    chipClass: 'bg-violet-50 text-violet-800 ring-violet-600/25',
    tileClass: 'bg-violet-100 text-violet-700',
    barClass: 'bg-violet-500',
  },
  Network: {
    icon: Network,
    chipClass: 'bg-teal-50 text-teal-800 ring-teal-600/25',
    tileClass: 'bg-teal-100 text-teal-700',
    barClass: 'bg-teal-500',
  },
  Furniture: {
    icon: Armchair,
    chipClass: 'bg-orange-50 text-orange-800 ring-orange-600/25',
    tileClass: 'bg-orange-100 text-orange-700',
    barClass: 'bg-orange-500',
  },
  'General Maintenance': {
    icon: Hammer,
    chipClass: 'bg-emerald-50 text-emerald-800 ring-emerald-600/25',
    tileClass: 'bg-emerald-100 text-emerald-700',
    barClass: 'bg-emerald-500',
  },
};

const FALLBACK: CategoryStyle = {
  icon: Wrench,
  chipClass: 'bg-secondary text-muted-foreground ring-border',
  tileClass: 'bg-secondary text-muted-foreground',
  barClass: 'bg-mnu-navy',
};

export function categoryStyle(category: string): CategoryStyle {
  return STYLES[category] ?? FALLBACK;
}
