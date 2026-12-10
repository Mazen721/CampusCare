import { ChevronDown, LogOut, Menu, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '@/components/shared/BrandMark';
import { LanguageToggle } from '@/components/shared/LanguageToggle';
import { MobileBottomNav } from '@/components/shared/MobileBottomNav';
import { NavDrawer } from '@/components/shared/NavDrawer';
import { getTopLinks, isNavItemActive } from '@/components/shared/navigation';
import { NotificationBell } from '@/components/shared/NotificationBell';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/features/auth/AuthContext';
import { tr } from '@/i18n/localize';
import { enumLabel } from '@/lib/labels';
import { cn, getInitials } from '@/lib/utils';
import { landingPathForRole } from '@/types/auth';

function UserMenu() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  const displayName = tr(user, 'name') || user.name;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.08] py-1.5 pe-2.5 ps-1.5 text-start transition hover:bg-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-95"
          aria-label={t('auth.profileTitle')}
        >
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-mnu-gold text-xs font-black text-mnu-navy">
              {getInitials(displayName)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden min-w-0 xl:block">
            <bdi className="block max-w-[140px] truncate text-xs font-bold leading-[1.35] text-white">
              {displayName}
            </bdi>
            <span className="mt-0.5 block text-[11px] leading-[1.35] text-white/60">
              {enumLabel('role', user.role)}
            </span>
          </span>
          <ChevronDown className="hidden h-3.5 w-3.5 text-white/60 xl:block" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="normal-case tracking-normal">
          <bdi className="block truncate text-sm font-bold text-foreground">{displayName}</bdi>
          <span dir="ltr" className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">
            {user.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profile" className="cursor-pointer">
            <UserRound className="h-4 w-4" aria-hidden="true" />
            {t('nav.profile')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="cursor-pointer text-destructive focus:text-destructive"
          onSelect={() => {
            logout();
            navigate('/login', { replace: true });
          }}
        >
          <LogOut className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          {t('auth.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  if (!user) return null;
  const topLinks = getTopLinks(user.role);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-mnu-gold focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-mnu-navy"
      >
        CampusCare
      </a>

      <header className="sticky top-0 z-40 print:hidden bg-mnu-navy/95 shadow-[0_10px_30px_-18px_rgba(4,21,62,0.7)] backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-2 px-4 sm:h-[76px] sm:gap-3 sm:px-6">
          <Link
            to={landingPathForRole(user.role)}
            className="shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold"
            aria-label="CampusCare"
          >
            <BrandMark inverted compactOnMobile />
          </Link>

          <nav
            aria-label={t('nav.menu')}
            className="ms-4 hidden min-w-0 flex-1 items-center gap-1 overflow-hidden lg:flex"
          >
            {topLinks.map((item) => {
              const active = isNavItemActive(item, location.pathname);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative whitespace-nowrap px-3 py-2 text-sm transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-full after:bg-mnu-gold after:transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold',
                    active
                      ? 'font-extrabold text-white after:opacity-100'
                      : 'font-semibold text-white/65 after:opacity-0 hover:text-white',
                  )}
                >
                  {t(item.labelKey)}
                </NavLink>
              );
            })}
          </nav>

          <div className="ms-auto flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-white/35 px-3 text-xs font-bold text-white transition hover:border-mnu-gold hover:text-mnu-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-95"
              aria-label={t('nav.menu')}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.menu')}</span>
            </button>
            <LanguageToggle
              compactOnMobile
              className="rounded-full px-2 text-white/80 hover:bg-white/10 hover:text-white focus-visible:ring-mnu-gold"
            />
            <NotificationBell onNavy />
            <UserMenu />
          </div>
        </div>
        <div aria-hidden="true" className="h-[2px] bg-mnu-gold/85" />
      </header>

      <NavDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:py-8 print:max-w-none print:p-0"
      >
        <div key={location.pathname} className="cc-settle">
          <Outlet />
        </div>
      </main>

      <div className="print:hidden">
        <MobileBottomNav onMore={() => setDrawerOpen(true)} />
      </div>
    </div>
  );
}
