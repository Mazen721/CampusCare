import { LogOut, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '@/components/shared/BrandMark';
import { getNavigation, isNavItemActive } from '@/components/shared/navigation';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/features/auth/AuthContext';
import { tr } from '@/i18n/localize';
import { enumLabel } from '@/lib/labels';
import { cn, getInitials } from '@/lib/utils';

export function NavDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (!user) return null;
  const groups = getNavigation(user.role);
  const displayName = tr(user, 'name') || user.name;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose={false}
        className="fixed inset-y-0 start-0 left-auto top-0 flex h-full w-[86%] max-w-[302px] translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-e border-white/10 bg-mnu-navy p-0 text-white sm:rounded-none"
      >
        <DialogTitle className="sr-only">{t('nav.menu')}</DialogTitle>
        <DialogDescription className="sr-only">CampusCare</DialogDescription>
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-5 sm:h-[76px]">
          <BrandMark inverted />
          <DialogClose
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </DialogClose>
        </div>

        <div className="border-b border-white/10 px-5 py-3.5">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-mnu-gold" aria-hidden="true" />
            {enumLabel('role', user.role)}
          </span>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label={t('nav.menu')}>
          {groups.map((group) => (
            <div key={group.titleKey}>
              <p className="px-2.5 pb-2 text-xs font-bold text-white/50">{t(group.titleKey)}</p>
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isNavItemActive(item, location.pathname);
                  return (
                    <li key={`${group.titleKey}-${item.to}`}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        onClick={() => onOpenChange(false)}
                        className={cn(
                          'relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold',
                          active
                            ? 'bg-white/[0.11] font-bold text-white ring-1 ring-inset ring-white/10'
                            : 'font-semibold text-white/65 hover:bg-white/[0.06] hover:text-white',
                        )}
                      >
                        {active ? (
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-1.5 start-0 w-[3px] rounded-e-full bg-mnu-gold"
                          />
                        ) : null}
                        <Icon
                          className={cn('h-4 w-4 shrink-0', active ? 'text-mnu-gold' : 'text-white/50')}
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                        <span className="truncate">{t(item.labelKey)}</span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.06] p-2.5">
            <Link
              to="/profile"
              onClick={() => onOpenChange(false)}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold"
            >
              <Avatar className="h-9 w-9 shrink-0">
                <AvatarFallback className="bg-mnu-gold text-xs font-black text-mnu-navy">
                  {getInitials(displayName)}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0">
                <bdi className="block truncate text-sm font-bold text-white">{displayName}</bdi>
                <span className="block truncate text-[11px] text-white/55">
                  {enumLabel('role', user.role)}
                  {tr(user, 'department') ? ` · ${tr(user, 'department')}` : ''}
                </span>
              </span>
            </Link>
            <button
              type="button"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold"
              onClick={() => {
                onOpenChange(false);
                logout();
                navigate('/login', { replace: true });
              }}
              aria-label={t('auth.signOut')}
              title={t('auth.signOut')}
            >
              <LogOut className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
