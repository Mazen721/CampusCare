import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { getBottomTabs, isNavItemActive, type BottomTab } from '@/components/shared/navigation';
import { NOTIFICATIONS_QUERY_KEY } from '@/components/shared/NotificationBell';
import { notificationsApi } from '@/features/notifications/notificationsApi';
import { useAuth } from '@/features/auth/AuthContext';
import { cn, formatNumber } from '@/lib/utils';

/** Hide the dock while the software keyboard is open (form focus + viewport shrink). */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const baseHeight = vv.height;
    const update = () => {
      const el = document.activeElement;
      const inForm =
        el instanceof HTMLElement &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      setOpen(Boolean(inForm && baseHeight - vv.height > 120));
    };
    vv.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      vv.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);
  return open;
}

export function MobileBottomNav({ onMore }: { onMore: () => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const keyboardOpen = useKeyboardOpen();
  const notificationsQuery = useQuery({
    queryKey: NOTIFICATIONS_QUERY_KEY,
    queryFn: () => notificationsApi.list({ limit: 10 }),
    refetchInterval: 30_000,
    staleTime: 15_000,
    enabled: Boolean(user),
  });
  const unread = notificationsQuery.data?.unreadCount ?? 0;

  if (!user) return null;
  const tabs = getBottomTabs(user.role);
  const anyActive = tabs.some((tab) => !tab.more && isNavItemActive(tab, location.pathname));

  const renderTab = (tab: BottomTab) => {
    const Icon = tab.icon;
    const active = tab.more ? !anyActive && location.pathname !== '/profile' : isNavItemActive(tab, location.pathname);
    const badge = tab.more && unread > 0 ? unread : 0;

    if (tab.centre) {
      return (
        <Link
          key={tab.to}
          to={tab.to}
          aria-label={t(tab.labelKey)}
          className="group relative flex min-w-0 flex-1 flex-col items-center justify-end pb-1 pt-5 focus-visible:outline-none"
        >
          <span className="absolute -top-5 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-mnu-gold text-mnu-navy shadow-[0_8px_20px_-6px_rgba(4,21,62,0.45)] ring-4 ring-mnu-navy transition-transform group-active:scale-95 group-focus-visible:ring-mnu-gold">
            <Icon className="h-6 w-6" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="max-w-full truncate px-0.5 text-[10px] font-bold leading-tight text-white min-[380px]:text-[11px]">
            {t(tab.labelKey)}
          </span>
        </Link>
      );
    }

    const inner = (
      <>
        <span
          className={cn(
            'relative flex items-center justify-center rounded-[20px] px-3 py-1 transition-colors',
            active ? 'bg-mnu-gold text-mnu-navy shadow-md' : 'text-white/60',
          )}
        >
          <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.9} aria-hidden="true" />
          {badge > 0 ? (
            <span className="absolute -end-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white ring-2 ring-mnu-navy">
              {badge > 99 ? '99+' : formatNumber(badge)}
            </span>
          ) : null}
        </span>
        <span
          className={cn(
            'max-w-full truncate px-0.5 text-[10px] font-bold leading-tight min-[380px]:text-[11px] [@media(orientation:landscape)_and_(max-height:500px)]:hidden',
            active ? 'text-white' : 'text-white/60',
          )}
        >
          {t(tab.labelKey)}
        </span>
      </>
    );
    const className =
      'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] py-1.5 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold';

    return tab.more ? (
      <button key={tab.labelKey} type="button" onClick={onMore} className={className} aria-label={t(tab.labelKey)}>
        {inner}
      </button>
    ) : (
      <Link key={tab.to} to={tab.to} className={className} aria-current={active ? 'page' : undefined}>
        {inner}
      </Link>
    );
  };

  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          'shrink-0 transition-[height] duration-200 lg:hidden',
          keyboardOpen ? 'h-0' : 'h-[calc(5.75rem+env(safe-area-inset-bottom))]',
        )}
      />
      <nav
        aria-label={t('nav.menu')}
        className={cn(
          'fixed inset-x-2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 transition-transform duration-200 lg:hidden',
          keyboardOpen && 'translate-y-[calc(100%+1.5rem)]',
        )}
      >
        <div className="flex items-stretch rounded-[28px] bg-mnu-navy/95 p-1.5 shadow-dock ring-1 ring-white/10 backdrop-blur-md">
          {tabs.map(renderTab)}
        </div>
      </nav>
    </>
  );
}
