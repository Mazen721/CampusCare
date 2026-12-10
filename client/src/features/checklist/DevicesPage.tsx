import {
  Cctv,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Search,
  Server,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/AuthContext';
import { ChecklistHero, ChecklistTabs } from '@/features/checklist/ChecklistPages';
import { checklistApi } from '@/features/checklist/checklistApi';
import { CustodyValue, deviceIcon } from '@/features/checklist/devicePresentation';
import { DeviceFormDialog } from '@/features/checklist/DeviceFormDialog';
import { tr } from '@/i18n/localize';
import { getErrorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_AREA_LABEL_KEYS,
  type ChecklistAreaCode,
  type ChecklistDevice,
} from '@/types/checklist';

type AreaFilter = 'ALL' | ChecklistAreaCode;

const PAGE_SIZE = 100;

function DeviceRowSkeleton() {
  return (
    <li className="flex items-center gap-3 rounded-3xl border border-border/70 bg-card p-4 shadow-card sm:p-5">
      <Skeleton className="h-12 w-12 shrink-0 rounded-2xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-2/5 max-w-full" />
        <Skeleton className="h-3 w-3/5 max-w-full" />
        <Skeleton className="h-3 w-1/3 max-w-full" />
      </div>
      <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
    </li>
  );
}

function DeviceRow({
  device,
  canManage,
  onEdit,
  onToggleActive,
}: {
  device: ChecklistDevice;
  canManage: boolean;
  onEdit: (device: ChecklistDevice) => void;
  onToggleActive: (device: ChecklistDevice) => void;
}) {
  const { t, i18n } = useTranslation();
  const Icon = deviceIcon(device);
  const Chevron = i18n.language === 'ar' ? ChevronLeft : ChevronRight;
  const name = tr(device, 'name');
  return (
    <li
      className={cn(
        'flex min-w-0 items-stretch gap-1 rounded-3xl border bg-card shadow-card transition hover:border-mnu-gold/70',
        device.isActive ? 'border-border/70' : 'border-dashed border-border bg-card/60',
      )}
    >
      <Link
        to={`/checklist/devices/${device.id}`}
        aria-label={t('checklist.deviceOpenHistory', { name })}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-3xl p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold sm:items-center sm:p-5"
      >
        <span
          className={cn(
            'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl',
            !device.isActive
              ? 'bg-muted text-muted-foreground'
              : device.areaCode === 'DATA_CENTER'
                ? 'bg-mnu-navy text-mnu-gold'
                : 'bg-teal-700 text-white',
          )}
        >
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <span className={cn('min-w-0 flex-1', !device.isActive && 'opacity-60')}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 break-words text-sm font-black text-foreground sm:text-base">
              {name}
            </span>
            <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
              {tr(device, 'category')}
            </span>
            {device.granularity === 'ROLLUP' ? (
              <span
                dir="ltr"
                className="inline-flex shrink-0 items-center rounded-full bg-mnu-navy px-2 py-0.5 text-[11px] font-black tabular-nums text-mnu-gold"
              >
                {t('checklist.devicesQuantityBadge', { count: device.quantity })}
              </span>
            ) : null}
            {!device.isActive ? (
              <span className="inline-flex shrink-0 items-center rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-black text-stone-600">
                {t('common.inactive')}
              </span>
            ) : null}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>
              {t('checklist.deviceModel')}: <CustodyValue value={device.model} />
            </span>
            <span>
              {t('checklist.deviceSerial')}: <CustodyValue value={device.serialNumber} />
            </span>
          </span>
          {device.notes ? (
            <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
              {device.notes}
            </span>
          ) : null}
        </span>
        <Chevron
          className="mt-1 h-5 w-5 shrink-0 self-center text-muted-foreground"
          aria-hidden="true"
        />
      </Link>
      {canManage ? (
        <span className="flex shrink-0 flex-col justify-center gap-1 py-3 pe-3 sm:flex-row sm:items-center sm:pe-4">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-11 rounded-full"
            aria-label={`${t('common.edit')} ${name}`}
            onClick={() => onEdit(device)}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'h-11 w-11 rounded-full',
              device.isActive
                ? 'text-muted-foreground hover:text-destructive'
                : 'text-teal-700 hover:text-teal-800',
            )}
            aria-label={`${
              device.isActive
                ? t('checklist.deviceDeactivate')
                : t('checklist.deviceReactivate')
            } ${name}`}
            onClick={() => onToggleActive(device)}
          >
            {device.isActive ? (
              <Power className="h-4 w-4" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </span>
      ) : null}
    </li>
  );
}

export function ChecklistDevicesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = user?.role === 'MAINTENANCE_MANAGER' || user?.role === 'SUPER_ADMIN';

  const [areaFilter, setAreaFilter] = useState<AreaFilter>('ALL');
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ChecklistDevice | null>(null);
  const [toggling, setToggling] = useState<ChecklistDevice | null>(null);

  const areasQuery = useQuery({
    queryKey: ['checklist-areas'],
    queryFn: () => checklistApi.listAreas(),
  });

  const devicesQuery = useInfiniteQuery({
    queryKey: ['checklist-devices', { includeInactive: canManage && includeInactive }],
    queryFn: ({ pageParam }) =>
      checklistApi.listDevices({
        page: pageParam,
        limit: PAGE_SIZE,
        includeInactive: canManage && includeInactive ? true : undefined,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page * lastPage.limit < lastPage.total ? lastPage.page + 1 : undefined,
  });

  const toggleActive = useMutation({
    mutationFn: (device: ChecklistDevice) =>
      checklistApi.updateDevice(device.id, { isActive: !device.isActive }),
    onSuccess: async (_result, device) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['checklist-devices'] }),
        queryClient.invalidateQueries({ queryKey: ['checklist-areas'] }),
        queryClient.invalidateQueries({ queryKey: ['checklist-device', device.id] }),
      ]);
      toast.success(
        device.isActive
          ? t('checklist.deviceDeactivatedSuccess')
          : t('checklist.deviceReactivatedSuccess'),
      );
      setToggling(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
    },
  });

  const devices = useMemo(
    () => devicesQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [devicesQuery.data],
  );
  const total = devicesQuery.data?.pages[0]?.total ?? 0;

  const areaCounts = useMemo(() => {
    const counts = new Map<ChecklistAreaCode, number>();
    for (const area of areasQuery.data?.areas ?? []) {
      counts.set(
        area.code,
        canManage && includeInactive ? area.deviceCount : area.activeDeviceCount,
      );
    }
    // Fall back to the loaded rows if the areas call has not landed.
    if (counts.size === 0) {
      for (const device of devices) {
        counts.set(device.areaCode, (counts.get(device.areaCode) ?? 0) + 1);
      }
    }
    return counts;
  }, [areasQuery.data, devices, canManage, includeInactive]);

  const visibleDevices = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return devices.filter((device) => {
      if (areaFilter !== 'ALL' && device.areaCode !== areaFilter) return false;
      if (!needle) return true;
      return [device.name, device.nameAr, device.category, device.categoryAr, device.model, device.serialNumber]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [devices, areaFilter, search]);

  const groupedAreas =
    areaFilter === 'ALL' ? CHECKLIST_AREA_CODES : [areaFilter as ChecklistAreaCode];

  const heroStats = areasQuery.data
    ? [
        {
          value: String(
            areasQuery.data.areas.reduce((sum, area) => sum + area.activeDeviceCount, 0),
          ),
          label: t('checklist.devicesActiveStat'),
        },
        {
          value: String(areaCounts.get('DATA_CENTER') ?? 0),
          label: t('checklist.areaDataCenter'),
        },
        {
          value: String(areaCounts.get('CCTV_ROOM') ?? 0),
          label: t('checklist.areaCctvRoom'),
        },
      ]
    : undefined;

  const isRegistryEmpty = !devicesQuery.isLoading && !devicesQuery.isError && total === 0;
  const isFilteredEmpty =
    !devicesQuery.isLoading &&
    !devicesQuery.isError &&
    total > 0 &&
    visibleDevices.length === 0;

  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <div className="space-y-5">
      <ChecklistHero
        title={t('checklist.devicesTitle')}
        subtitle={t('checklist.devicesSubtitle')}
        icon={Server}
        stats={heroStats}
      />
      <ChecklistTabs active="devices" />

      <section aria-label={t('checklist.devicesTitle')} className="space-y-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-56">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('checklist.devicesSearchPlaceholder')}
                aria-label={t('checklist.devicesSearchPlaceholder')}
                className="h-11 rounded-full bg-card ps-10"
              />
            </div>
            {canManage ? (
              <>
                <button
                  type="button"
                  aria-pressed={includeInactive}
                  onClick={() => setIncludeInactive((value) => !value)}
                  className={cn(
                    'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-[0.98]',
                    includeInactive
                      ? 'border-mnu-navy bg-mnu-navy text-white'
                      : 'border-border/80 bg-card text-foreground hover:border-mnu-gold',
                  )}
                >
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      includeInactive ? 'bg-mnu-gold' : 'bg-muted-foreground/40',
                    )}
                    aria-hidden="true"
                  />
                  {t('checklist.devicesIncludeInactive')}
                </button>
                <Button type="button" onClick={openAdd} className="min-h-11 shrink-0 rounded-full">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('checklist.devicesAdd')}
                </Button>
              </>
            ) : null}
          </div>

          <div
            role="group"
            aria-label={t('checklist.deviceArea')}
            className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {(['ALL', ...CHECKLIST_AREA_CODES] as AreaFilter[]).map((filter) => {
              const count =
                filter === 'ALL'
                  ? CHECKLIST_AREA_CODES.reduce(
                      (sum, code) => sum + (areaCounts.get(code) ?? 0),
                      0,
                    )
                  : (areaCounts.get(filter) ?? 0);
              const FilterIcon =
                filter === 'DATA_CENTER' ? Server : filter === 'CCTV_ROOM' ? Cctv : null;
              return (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={areaFilter === filter}
                  onClick={() => setAreaFilter(filter)}
                  className={cn(
                    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-black transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mnu-gold active:scale-[0.98]',
                    areaFilter === filter
                      ? 'border-mnu-navy bg-mnu-navy text-white shadow-float'
                      : 'border-border/80 bg-card text-foreground hover:border-mnu-gold hover:text-mnu-navy',
                  )}
                >
                  {FilterIcon ? (
                    <FilterIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : null}
                  <span className="whitespace-nowrap">
                    {filter === 'ALL'
                      ? t('checklist.devicesAllAreas')
                      : t(CHECKLIST_AREA_LABEL_KEYS[filter])}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums',
                      areaFilter === filter
                        ? 'bg-mnu-gold text-mnu-navy'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {devicesQuery.isLoading ? (
          <ul aria-busy="true" aria-label={t('common.loading')} className="space-y-3">
            {Array.from({ length: 6 }, (_, index) => (
              <DeviceRowSkeleton key={index} />
            ))}
          </ul>
        ) : devicesQuery.isError ? (
          <ErrorState
            message={getErrorMessage(devicesQuery.error)}
            onRetry={() => void devicesQuery.refetch()}
          />
        ) : isRegistryEmpty ? (
          <EmptyState
            icon={Server}
            title={t('checklist.devicesEmptyTitle')}
            description={t('checklist.devicesEmptyDesc')}
            className="rounded-3xl"
            action={
              canManage ? (
                <Button type="button" onClick={openAdd} className="min-h-11 rounded-full">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('checklist.devicesAdd')}
                </Button>
              ) : undefined
            }
          />
        ) : isFilteredEmpty ? (
          <EmptyState
            icon={Search}
            title={t('checklist.devicesNoResultsTitle')}
            description={t('checklist.devicesNoResultsDesc')}
            className="rounded-3xl"
            action={
              <Button
                type="button"
                variant="outline"
                className="min-h-11 rounded-full"
                onClick={() => {
                  setSearch('');
                  setAreaFilter('ALL');
                }}
              >
                {t('checklist.devicesClearSearch')}
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {groupedAreas.map((code) => {
              const areaDevices = visibleDevices.filter(
                (device) => device.areaCode === code,
              );
              if (areaDevices.length === 0) return null;
              const AreaIcon = code === 'DATA_CENTER' ? Server : Cctv;
              return (
                <div key={code} className="space-y-2.5">
                  {areaFilter === 'ALL' ? (
                    <h2 className="flex flex-wrap items-center gap-2 text-sm font-black text-foreground">
                      <span
                        className={cn(
                          'flex h-8 w-8 items-center justify-center rounded-xl',
                          code === 'DATA_CENTER'
                            ? 'bg-mnu-navy text-mnu-gold'
                            : 'bg-teal-700 text-white',
                        )}
                      >
                        <AreaIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      {t(CHECKLIST_AREA_LABEL_KEYS[code])}
                      <span className="text-xs font-bold tabular-nums text-muted-foreground">
                        {t('checklist.devicesCountLabel', { count: areaDevices.length })}
                      </span>
                    </h2>
                  ) : null}
                  <ul className="space-y-3">
                    {areaDevices.map((device) => (
                      <DeviceRow
                        key={device.id}
                        device={device}
                        canManage={canManage}
                        onEdit={(target) => {
                          setEditing(target);
                          setFormOpen(true);
                        }}
                        onToggleActive={setToggling}
                      />
                    ))}
                  </ul>
                </div>
              );
            })}

            <div className="flex flex-col items-center gap-2 pt-1">
              <p className="text-xs font-bold tabular-nums text-muted-foreground">
                {t('checklist.devicesShowingCount', {
                  shown: devices.length,
                  total,
                })}
              </p>
              {devicesQuery.hasNextPage ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 rounded-full"
                  disabled={devicesQuery.isFetchingNextPage}
                  onClick={() => void devicesQuery.fetchNextPage()}
                >
                  {t('checklist.devicesLoadMore')}
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </section>

      {canManage ? (
        <DeviceFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          device={editing}
          defaultAreaCode={areaFilter === 'ALL' ? 'DATA_CENTER' : areaFilter}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(toggling)}
        onOpenChange={(open) => {
          if (!open && !toggleActive.isPending) setToggling(null);
        }}
        title={
          toggling?.isActive
            ? t('checklist.deviceDeactivateConfirmTitle')
            : t('checklist.deviceReactivateConfirmTitle')
        }
        description={
          toggling
            ? t(
                toggling.isActive
                  ? 'checklist.deviceDeactivateConfirmDesc'
                  : 'checklist.deviceReactivateConfirmDesc',
                { name: tr(toggling, 'name') },
              )
            : ''
        }
        confirmLabel={
          toggling?.isActive
            ? t('checklist.deviceDeactivate')
            : t('checklist.deviceReactivate')
        }
        tone={toggling?.isActive ? 'destructive' : 'default'}
        isLoading={toggleActive.isPending}
        onConfirm={() => {
          if (toggling) toggleActive.mutate(toggling);
        }}
      />
    </div>
  );
}
