import { categoryStyle } from '@/lib/categoryStyle';
import { enumLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';

export function CategoryChip({ category, className }: { category: string; className?: string }) {
  const style = categoryStyle(category);
  const Icon = style.icon;
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset',
        style.chipClass,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
      <span className="truncate">{enumLabel('maintenanceCategory', category)}</span>
    </span>
  );
}
