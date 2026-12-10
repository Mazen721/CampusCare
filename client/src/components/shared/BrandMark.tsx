import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface BrandMarkProps {
  inverted?: boolean;
  compactOnMobile?: boolean;
  className?: string;
}

export function BrandMark({ inverted = false, compactOnMobile = false, className }: BrandMarkProps) {
  const { t } = useTranslation();
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5 sm:gap-3', className)}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-white shadow-xs ring-1 ring-white/25 sm:h-11 sm:w-11 sm:rounded-xl">
        <img
          src="/Mansoura%20National%20University%20Emblem.png"
          alt=""
          aria-hidden="true"
          width={40}
          height={40}
          className="h-9 w-9 object-contain sm:h-10 sm:w-10"
        />
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            'block truncate text-base font-extrabold leading-tight tracking-[-0.01em]',
            compactOnMobile && 'text-sm sm:text-base',
            inverted ? 'text-white' : 'text-foreground',
          )}
        >
          CampusCare
        </span>
        <span
          className={cn(
            'block truncate text-[11px] font-semibold leading-tight sm:text-xs',
            compactOnMobile && 'hidden min-[420px]:block',
            inverted ? 'text-white/55' : 'text-muted-foreground',
          )}
        >
          {t('meta.tagline')}
        </span>
      </span>
    </div>
  );
}
