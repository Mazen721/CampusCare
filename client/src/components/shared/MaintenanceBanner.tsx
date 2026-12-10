import { Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchMaintenanceFlag } from '@/lib/api';

/**
 * Spec 002 FR-029: while the server reports maintenance mode, every surface
 * (login + signed-in shell) shows this banner. Polls /health so the banner
 * appears and clears without a manual refresh when the window opens/closes.
 */
export function MaintenanceBanner() {
  const { t } = useTranslation();
  const [maintenance, setMaintenance] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      fetchMaintenanceFlag()
        .then((flag) => {
          if (!cancelled) setMaintenance(flag);
        })
        // Keep the last known state on a failed poll; the next tick retries.
        .catch(() => undefined);
    };
    check();
    const timer = window.setInterval(check, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  if (!maintenance) return null;

  return (
    <div
      role="status"
      data-testid="maintenance-banner"
      className="sticky top-0 z-50 flex items-start gap-3 bg-mnu-gold px-4 py-3 text-mnu-navy shadow-[0_10px_30px_-18px_rgba(4,21,62,0.7)] sm:items-center sm:px-6"
    >
      <Wrench className="mt-0.5 h-5 w-5 shrink-0 sm:mt-0" aria-hidden="true" />
      <p className="min-w-0 text-sm leading-6">
        <strong className="font-black">{t('common.maintenanceModeTitle')}</strong>
        <span className="mx-2" aria-hidden="true">
          ·
        </span>
        <span>{t('common.maintenanceModeBody')}</span>
      </p>
    </div>
  );
}
