import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { enumLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';

interface StatusStyle {
  className: string;
  dotClassName: string;
}

const EMERALD_STYLE: StatusStyle = {
  className: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700',
  dotClassName: 'bg-emerald-600',
};

const GOLD_STYLE: StatusStyle = {
  className: 'border-amber-500/30 bg-amber-500/[0.12] text-amber-800',
  dotClassName: 'bg-amber-600',
};

const NAVY_STYLE: StatusStyle = {
  className: 'border-primary/20 bg-primary/[0.08] text-primary',
  dotClassName: 'bg-primary',
};

const CRIMSON_STYLE: StatusStyle = {
  className: 'border-destructive/25 bg-destructive/10 text-destructive',
  dotClassName: 'bg-destructive',
};

const SKY_STYLE: StatusStyle = {
  className: 'border-sky-500/25 bg-sky-500/10 text-sky-800',
  dotClassName: 'bg-sky-600',
};

const VIOLET_STYLE: StatusStyle = {
  className: 'border-violet-500/25 bg-violet-500/10 text-violet-800',
  dotClassName: 'bg-violet-600',
};

const MUTED_STYLE: StatusStyle = {
  className: 'border-border bg-secondary/60 text-muted-foreground',
  dotClassName: 'bg-muted-foreground/70',
};

const STATUS_STYLES: Record<string, StatusStyle> = {
  SUBMITTED: NAVY_STYLE,
  UNDER_REVIEW: GOLD_STYLE,
  APPROVED: EMERALD_STYLE,
  REJECTED: CRIMSON_STYLE,
  OVERDUE: CRIMSON_STYLE,
  IN_PROGRESS: GOLD_STYLE,
  COMPLETED: EMERALD_STYLE,
  CLOSED: MUTED_STYLE,
  REOPENED: VIOLET_STYLE,
  PENDING_ASSIGNMENT: GOLD_STYLE,
  ASSIGNED: SKY_STYLE,
  CANCELLED: MUTED_STYLE,
};

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  useTranslation();
  const key = status.toUpperCase();
  const style = STATUS_STYLES[key] ?? NAVY_STYLE;

  return (
    <Badge variant="outline" className={cn('font-bold', style.className, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', style.dotClassName)} aria-hidden="true" />
      {enumLabel('status', key)}
    </Badge>
  );
}
