import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Shaped skeleton placeholder (hero + cards + rows), never a bare spinner. */
export function LoadingState({ label, className }: { label?: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label ?? t('common.loading')}
      className={cn('space-y-6', className)}
    >
      <Skeleton className="h-44 w-full rounded-3xl sm:h-52" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="hidden h-28 rounded-2xl lg:block" />
        <Skeleton className="hidden h-28 rounded-2xl lg:block" />
      </div>
      <div className="space-y-3 rounded-3xl border border-border/70 bg-card p-5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-14 w-2/3 rounded-2xl" />
      </div>
      <span className="sr-only">{label ?? t('common.loading')}</span>
    </div>
  );
}
