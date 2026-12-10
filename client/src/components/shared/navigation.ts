import {
  OctagonAlert,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  History,
  Inbox,
  LayoutDashboard,
  MapPin,
  Menu,
  MonitorCog,
  PlusCircle,
  Repeat2,
  ScrollText,
  Server,
  Star,
  Users,
  UserRound,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@/types/auth';

export interface NavigationItem {
  labelKey: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  /** Extra path prefixes that light this item (detail routes). */
  activePrefixes?: string[];
}

export interface NavigationGroup {
  titleKey: string;
  items: NavigationItem[];
}

export interface BottomTab {
  labelKey: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  activePrefixes?: string[];
  /** Raised centre primary action (student report). */
  centre?: boolean;
  /** Opens the drawer instead of navigating. */
  more?: boolean;
}

const STUDENT_NAVIGATION: NavigationGroup[] = [
  {
    titleKey: 'nav.groupOverview',
    items: [{ labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    titleKey: 'nav.maintenance',
    items: [
      { labelKey: 'nav.reportIssue', to: '/maintenance/requests/new', icon: PlusCircle },
      {
        labelKey: 'nav.myRequests',
        to: '/maintenance/requests',
        icon: ClipboardList,
        end: true,
        activePrefixes: ['/maintenance/requests/'],
      },
    ],
  },
];

const TECHNICIAN_NAVIGATION: NavigationGroup[] = [
  {
    titleKey: 'nav.groupOverview',
    items: [{ labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    titleKey: 'nav.groupFieldOperations',
    items: [
      {
        labelKey: 'nav.myWorkOrders',
        to: '/work-orders',
        icon: Wrench,
        activePrefixes: ['/work-orders/'],
      },
      { labelKey: 'nav.mySchedule', to: '/maintenance/calendar', icon: CalendarDays },
    ],
  },
];

/** Engineer checklist entries (spec 003 FR-061 contracts labels). */
const CHECKLIST_ITEMS: NavigationItem[] = [
  { labelKey: 'nav.checklistToday', to: '/checklist/today', icon: ClipboardCheck, end: true },
  { labelKey: 'nav.checklistHistory', to: '/checklist/history', icon: History },
  { labelKey: 'nav.checklistDevices', to: '/checklist/devices', icon: Server },
  { labelKey: 'nav.checklistFaults', to: '/checklist/faults', icon: OctagonAlert },
  { labelKey: 'nav.checklistHandovers', to: '/checklist/handovers', icon: FileCheck2 },
];

const ENGINEER_NAVIGATION: NavigationGroup[] = [
  {
    titleKey: 'nav.groupDailyChecklists',
    items: CHECKLIST_ITEMS,
  },
];

/**
 * Manager/Admin get ONE grouped checklist entry (FR-061); the section tabs
 * inside the checklist pages carry Today/History/Devices/Faults/Handovers/
 * Reports so the hamburger stays bounded.
 */
const GROUPED_CHECKLIST_ITEM: NavigationItem = {
  labelKey: 'nav.dailyChecklists',
  to: '/checklist/today',
  icon: MonitorCog,
  activePrefixes: ['/checklist/'],
};

const MANAGER_NAVIGATION: NavigationGroup[] = [
  {
    titleKey: 'nav.groupOverview',
    items: [{ labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    titleKey: 'nav.groupTriageDispatch',
    items: [
      { labelKey: 'nav.requestQueue', to: '/maintenance/request-queue', icon: Inbox },
      {
        labelKey: 'nav.requests',
        to: '/maintenance/requests',
        icon: ClipboardList,
        end: true,
        activePrefixes: ['/maintenance/requests/'],
      },
      {
        labelKey: 'nav.workOrders',
        to: '/work-orders',
        icon: ClipboardCheck,
        activePrefixes: ['/work-orders/'],
      },
      { labelKey: 'nav.technicians', to: '/technicians', icon: UsersRound },
    ],
  },
  {
    titleKey: 'nav.groupPlanningQuality',
    items: [
      { labelKey: 'nav.calendar', to: '/maintenance/calendar', icon: CalendarDays },
      { labelKey: 'nav.preventive', to: '/maintenance/preventive', icon: Repeat2 },
      { labelKey: 'nav.feedback', to: '/maintenance/feedback', icon: Star },
      GROUPED_CHECKLIST_ITEM,
      // Spec 003 FR-048/FR-056: manager audit read is checklist-scoped
      // server-side; the page shows only those entries for this role.
      { labelKey: 'nav.activityLogs', to: '/activity-logs', icon: ScrollText },
    ],
  },
];

const ADMIN_NAVIGATION: NavigationGroup[] = [
  {
    titleKey: 'nav.groupOverview',
    items: [{ labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true }],
  },
  {
    titleKey: 'nav.groupGovernanceDirectory',
    items: [
      { labelKey: 'nav.users', to: '/users', icon: Users },
      { labelKey: 'nav.locations', to: '/locations', icon: MapPin },
      { labelKey: 'nav.activityLogs', to: '/activity-logs', icon: ScrollText },
    ],
  },
  {
    titleKey: 'nav.groupCampusOversight',
    items: [
      {
        labelKey: 'nav.maintenanceView',
        to: '/maintenance/requests',
        icon: ClipboardList,
        end: true,
        activePrefixes: ['/maintenance/requests/'],
      },
      {
        labelKey: 'nav.workOrders',
        to: '/work-orders',
        icon: ClipboardCheck,
        activePrefixes: ['/work-orders/'],
      },
      { labelKey: 'nav.technicians', to: '/technicians', icon: UsersRound },
      { labelKey: 'nav.calendar', to: '/maintenance/calendar', icon: CalendarDays },
      { labelKey: 'nav.preventive', to: '/maintenance/preventive', icon: Repeat2 },
      { labelKey: 'nav.feedback', to: '/maintenance/feedback', icon: Star },
      GROUPED_CHECKLIST_ITEM,
    ],
  },
];

const NAVIGATION: Record<Role, NavigationGroup[]> = {
  STUDENT_EMPLOYEE: STUDENT_NAVIGATION,
  TECHNICIAN: TECHNICIAN_NAVIGATION,
  ENGINEER: ENGINEER_NAVIGATION,
  MAINTENANCE_MANAGER: MANAGER_NAVIGATION,
  SUPER_ADMIN: ADMIN_NAVIGATION,
};

export function getNavigation(role: Role): NavigationGroup[] {
  return NAVIGATION[role];
}

/** Desktop top-navbar links (capped; the drawer carries the full menu). */
const TOP_LINKS: Record<Role, NavigationItem[]> = {
  STUDENT_EMPLOYEE: [
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
    {
      labelKey: 'nav.myRequests',
      to: '/maintenance/requests',
      icon: ClipboardList,
      end: true,
      activePrefixes: ['/maintenance/requests/'],
    },
    { labelKey: 'nav.reportIssue', to: '/maintenance/requests/new', icon: PlusCircle },
  ],
  TECHNICIAN: [
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
    {
      labelKey: 'nav.myWorkOrders',
      to: '/work-orders',
      icon: Wrench,
      activePrefixes: ['/work-orders/'],
    },
    { labelKey: 'nav.mySchedule', to: '/maintenance/calendar', icon: CalendarDays },
  ],
  ENGINEER: [
    { labelKey: 'nav.checklistToday', to: '/checklist/today', icon: ClipboardCheck, end: true },
    { labelKey: 'nav.checklistHistory', to: '/checklist/history', icon: History },
    { labelKey: 'nav.checklistDevices', to: '/checklist/devices', icon: Server },
    { labelKey: 'nav.checklistFaults', to: '/checklist/faults', icon: OctagonAlert },
    { labelKey: 'nav.checklistHandovers', to: '/checklist/handovers', icon: FileCheck2 },
  ],
  MAINTENANCE_MANAGER: [
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
    { labelKey: 'nav.requestQueue', to: '/maintenance/request-queue', icon: Inbox },
    {
      labelKey: 'nav.workOrders',
      to: '/work-orders',
      icon: ClipboardCheck,
      activePrefixes: ['/work-orders/'],
    },
    { labelKey: 'nav.technicians', to: '/technicians', icon: UsersRound },
    { labelKey: 'nav.calendar', to: '/maintenance/calendar', icon: CalendarDays },
  ],
  SUPER_ADMIN: [
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
    { labelKey: 'nav.users', to: '/users', icon: Users },
    { labelKey: 'nav.locations', to: '/locations', icon: MapPin },
    {
      labelKey: 'nav.maintenanceView',
      to: '/maintenance/requests',
      icon: ClipboardList,
      end: true,
      activePrefixes: ['/maintenance/requests/'],
    },
    { labelKey: 'nav.activityLogs', to: '/activity-logs', icon: ScrollText },
  ],
};

export function getTopLinks(role: Role): NavigationItem[] {
  return TOP_LINKS[role];
}

const BOTTOM_TABS: Record<Role, BottomTab[]> = {
  STUDENT_EMPLOYEE: [
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
    {
      labelKey: 'nav.myRequests',
      to: '/maintenance/requests',
      icon: ClipboardList,
      end: true,
      activePrefixes: ['/maintenance/requests/'],
    },
    { labelKey: 'nav.reportIssue', to: '/maintenance/requests/new', icon: PlusCircle, centre: true },
    { labelKey: 'nav.profile', to: '/profile', icon: UserRound },
    { labelKey: 'nav.more', to: '#more', icon: Menu, more: true },
  ],
  TECHNICIAN: [
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
    { labelKey: 'nav.mySchedule', to: '/maintenance/calendar', icon: CalendarDays },
    {
      labelKey: 'nav.myJobs',
      to: '/work-orders',
      icon: Wrench,
      activePrefixes: ['/work-orders/'],
      centre: true,
    },
    { labelKey: 'nav.profile', to: '/profile', icon: UserRound },
    { labelKey: 'nav.more', to: '#more', icon: Menu, more: true },
  ],
  ENGINEER: [
    { labelKey: 'nav.checklistToday', to: '/checklist/today', icon: ClipboardCheck, end: true },
    { labelKey: 'nav.checklistHistory', to: '/checklist/history', icon: History },
    {
      labelKey: 'nav.checklistDevices',
      to: '/checklist/devices',
      icon: Server,
      centre: true,
    },
    { labelKey: 'nav.checklistFaultsShort', to: '/checklist/faults', icon: OctagonAlert },
    { labelKey: 'nav.more', to: '#more', icon: Menu, more: true },
  ],
  MAINTENANCE_MANAGER: [
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
    {
      labelKey: 'nav.workOrders',
      to: '/work-orders',
      icon: ClipboardCheck,
      activePrefixes: ['/work-orders/'],
    },
    { labelKey: 'nav.requestQueue', to: '/maintenance/request-queue', icon: Inbox, centre: true },
    { labelKey: 'nav.technicians', to: '/technicians', icon: UsersRound },
    { labelKey: 'nav.more', to: '#more', icon: Menu, more: true },
  ],
  SUPER_ADMIN: [
    { labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard, end: true },
    { labelKey: 'nav.locations', to: '/locations', icon: MapPin },
    { labelKey: 'nav.users', to: '/users', icon: Users, centre: true },
    {
      labelKey: 'nav.maintenanceView',
      to: '/maintenance/requests',
      icon: ClipboardList,
      end: true,
      activePrefixes: ['/maintenance/requests/'],
    },
    { labelKey: 'nav.more', to: '#more', icon: Menu, more: true },
  ],
};

export function getBottomTabs(role: Role): BottomTab[] {
  return BOTTOM_TABS[role];
}

export function isNavItemActive(
  item: { to: string; end?: boolean; activePrefixes?: string[] },
  pathname: string,
): boolean {
  if (item.activePrefixes?.some((prefix) => pathname.startsWith(prefix))) return true;
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}
