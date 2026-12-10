import {
  BatteryCharging,
  Cctv,
  Database,
  Fan,
  HardDrive,
  Monitor,
  Network,
  PlugZap,
  Server,
  ShieldCheck,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { DEVICE_NOT_RECORDED, type ChecklistDevice } from '@/types/checklist';

const CATEGORY_ICONS: Array<{ keywords: string[]; icon: LucideIcon }> = [
  { keywords: ['camera', 'كاميرا', 'كاميرات'], icon: Cctv },
  { keywords: ['nvr', 'dvr', 'recorder', 'تسجيل', 'vms', 'video', 'فيديو'], icon: Video },
  { keywords: ['screen', 'monitor', 'display', 'شاشة', 'شاشات'], icon: Monitor },
  { keywords: ['ups', 'battery', 'بطارية', 'طاقة احتياطية'], icon: BatteryCharging },
  { keywords: ['pdu', 'power', 'كهرباء', 'توزيع الطاقة'], icon: PlugZap },
  { keywords: ['cooling', 'crac', 'تبريد', 'تكييف'], icon: Fan },
  { keywords: ['firewall', 'جدار ناري', 'حماية'], icon: ShieldCheck },
  {
    keywords: ['network', 'switch', 'router', 'poe', 'شبكة', 'محول', 'موجه', 'سويتش'],
    icon: Network,
  },
  { keywords: ['storage', 'san', 'nas', 'تخزين'], icon: Database },
  { keywords: ['backup', 'نسخ احتياطي'], icon: HardDrive },
  { keywords: ['server', 'خادم', 'خوادم', 'سيرفر'], icon: Server },
];

/** Icon from the device category wording, falling back to its area icon. */
export function deviceIcon(device: ChecklistDevice): LucideIcon {
  const haystack = `${device.category} ${device.categoryAr} ${device.name}`.toLowerCase();
  const found = CATEGORY_ICONS.find(({ keywords }) =>
    keywords.some((keyword) => haystack.includes(keyword)),
  );
  if (found) return found.icon;
  return device.areaCode === 'DATA_CENTER' ? Server : Cctv;
}

export function isNotRecorded(value: string | null | undefined): boolean {
  return !value || value.trim() === '' || value.trim() === DEVICE_NOT_RECORDED;
}

/**
 * Model / serial custody value: the not-recorded sentinel (or an empty
 * value) renders muted in the active locale instead of as a real value.
 */
export function CustodyValue({
  value,
  className,
}: {
  value: string | null | undefined;
  className?: string;
}) {
  const { t } = useTranslation();
  if (isNotRecorded(value)) {
    return (
      <span className={cn('font-semibold text-muted-foreground/70', className)}>
        {t('checklist.deviceNotRecorded')}
      </span>
    );
  }
  return (
    <span dir="auto" className={cn('font-bold text-foreground', className)}>
      {value}
    </span>
  );
}
