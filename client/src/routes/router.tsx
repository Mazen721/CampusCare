import { Navigate, Route, Routes } from 'react-router-dom';
import { ActivityLogsPage } from '@/features/activity-logs/ActivityLogsPage';
import { AppShell } from '@/components/shared/AppShell';
import { LoginPage } from '@/features/auth/LoginPage';
import { ProfilePage } from '@/features/auth/ProfilePage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { ChecklistCheckFormPage } from '@/features/checklist/CheckFormPage';
import { ChecklistReportsPage } from '@/features/checklist/ReportsPage';
import {
  ChecklistPrintCheckPage,
  ChecklistPrintDailyPage,
  ChecklistPrintFaultPage,
  ChecklistPrintHandoverPage,
  ChecklistPrintWeeklyPage,
} from '@/features/checklist/PrintPages';
import {
  ChecklistHandoverDetailPage,
  ChecklistHandoverFormPage,
  ChecklistHandoversPage,
} from '@/features/checklist/HandoversPage';
import {
  ChecklistHistoryPage,
  ChecklistSubmissionDetailPage,
} from '@/features/checklist/HistoryPage';
import { ChecklistTodayBoardPage } from '@/features/checklist/TodayBoardPage';
import { ChecklistDeviceHistoryPage } from '@/features/checklist/DeviceHistoryPage';
import { ChecklistDevicesPage } from '@/features/checklist/DevicesPage';
import {
  ChecklistFaultDetailPage,
  ChecklistFaultsPage,
} from '@/features/checklist/FaultsPage';
import { useAuth } from '@/features/auth/AuthContext';
import { CHECKLIST_ROLES, landingPathForRole } from '@/types/auth';
import { LocationsPage } from '@/features/locations/LocationsPage';
import { FeedbackPage } from '@/features/maintenance/feedback/FeedbackPage';
import { CalendarPage } from '@/features/maintenance/calendar/CalendarPage';
import { NewRequestPage } from '@/features/maintenance/requests/NewRequestPage';
import { RequestDetailPage } from '@/features/maintenance/requests/RequestDetailPage';
import { RequestQueuePage } from '@/features/maintenance/requests/RequestQueuePage';
import { RequestsListPage } from '@/features/maintenance/requests/RequestsListPage';
import { TechniciansPage } from '@/features/maintenance/technicians/TechniciansPage';
import { PreventivePlansPage } from '@/features/maintenance/preventive/PreventivePlansPage';
import { WorkOrderDetailPage } from '@/features/maintenance/work-orders/WorkOrderDetailPage';
import { WorkOrdersPage } from '@/features/maintenance/work-orders/WorkOrdersPage';
import { UsersPage } from '@/features/users/UsersPage';
import { ForbiddenPage } from '@/routes/ForbiddenPage';
import { NotFoundPage } from '@/routes/NotFoundPage';
import { ProtectedRoute } from '@/routes/ProtectedRoute';

/** Role-aware index landing: engineers go to the today board (FR-061). */
function IndexRedirect() {
  const { user } = useAuth();
  return <Navigate to={user ? landingPathForRole(user.role) : '/dashboard'} replace />;
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<IndexRedirect />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="forbidden" element={<ForbiddenPage />} />

          <Route element={<ProtectedRoute allowedRoles={['SUPER_ADMIN']} />}>
            <Route path="users" element={<UsersPage />} />
            <Route path="locations" element={<LocationsPage />} />
          </Route>

          {/* Spec 003 FR-048/FR-056: managers read checklist-scoped audit
              entries only (forced server-side); admins read all. */}
          <Route
            element={
              <ProtectedRoute
                allowedRoles={['SUPER_ADMIN', 'MAINTENANCE_MANAGER']}
              />
            }
          >
            <Route path="activity-logs" element={<ActivityLogsPage />} />
          </Route>

          <Route
            element={
              <ProtectedRoute allowedRoles={['MAINTENANCE_MANAGER', 'SUPER_ADMIN']} />
            }
          >
            <Route path="technicians" element={<TechniciansPage />} />
            <Route path="maintenance/feedback" element={<FeedbackPage />} />
            <Route path="maintenance/preventive" element={<PreventivePlansPage />} />
          </Route>

          <Route
            element={
              <ProtectedRoute
                allowedRoles={['MAINTENANCE_MANAGER', 'SUPER_ADMIN', 'TECHNICIAN']}
              />
            }
          >
            <Route path="work-orders" element={<WorkOrdersPage />} />
            <Route path="work-orders/:id" element={<WorkOrderDetailPage />} />
            <Route path="maintenance/calendar" element={<CalendarPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['STUDENT_EMPLOYEE']} />}>
            <Route path="maintenance/requests/new" element={<NewRequestPage />} />
          </Route>

          <Route
            element={
              <ProtectedRoute
                allowedRoles={['STUDENT_EMPLOYEE', 'MAINTENANCE_MANAGER', 'SUPER_ADMIN']}
              />
            }
          >
            <Route path="maintenance/requests" element={<RequestsListPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['MAINTENANCE_MANAGER']} />}>
            <Route path="maintenance/request-queue" element={<RequestQueuePage />} />
          </Route>

          <Route
            element={
              <ProtectedRoute
                allowedRoles={[
                  'STUDENT_EMPLOYEE',
                  'MAINTENANCE_MANAGER',
                  'SUPER_ADMIN',
                  'TECHNICIAN',
                  // Own fault-origin requests only (FR-065, server-enforced).
                  'ENGINEER',
                ]}
              />
            }
          >
            <Route path="maintenance/requests/:id" element={<RequestDetailPage />} />
          </Route>

          {/* Daily checklist (spec 003 FR-001/FR-061): ENGINEER, manager
              and admin only; student/technician hit the forbidden page. */}
          <Route element={<ProtectedRoute allowedRoles={CHECKLIST_ROLES} />}>
            <Route path="checklist" element={<Navigate to="/checklist/today" replace />} />
            <Route path="checklist/today" element={<ChecklistTodayBoardPage />} />
            <Route path="checklist/history" element={<ChecklistHistoryPage />} />
            <Route
              path="checklist/history/:id"
              element={<ChecklistSubmissionDetailPage />}
            />
            <Route
              path="checklist/check/:templateCode"
              element={<ChecklistCheckFormPage />}
            />
            <Route path="checklist/devices" element={<ChecklistDevicesPage />} />
            <Route
              path="checklist/devices/:id"
              element={<ChecklistDeviceHistoryPage />}
            />
            <Route path="checklist/faults" element={<ChecklistFaultsPage />} />
            <Route
              path="checklist/faults/:id"
              element={<ChecklistFaultDetailPage />}
            />
            <Route
              path="checklist/handovers"
              element={<ChecklistHandoversPage />}
            />
            <Route
              path="checklist/handovers/new"
              element={<ChecklistHandoverFormPage />}
            />
            <Route
              path="checklist/handovers/:id"
              element={<ChecklistHandoverDetailPage />}
            />
            <Route
              path="checklist/handovers/:id/edit"
              element={<ChecklistHandoverFormPage />}
            />
            <Route path="checklist/reports" element={<ChecklistReportsPage />} />
            {/* Official Arabic A4 print routes (FR-058); weekly print is
                manager/admin only, matching the weekly report gate. */}
            <Route
              path="checklist/print/check/:id"
              element={<ChecklistPrintCheckPage />}
            />
            <Route
              path="checklist/print/fault/:id"
              element={<ChecklistPrintFaultPage />}
            />
            <Route
              path="checklist/print/handover/:id"
              element={<ChecklistPrintHandoverPage />}
            />
            <Route path="checklist/print/daily" element={<ChecklistPrintDailyPage />} />
            <Route
              element={
                <ProtectedRoute
                  allowedRoles={['MAINTENANCE_MANAGER', 'SUPER_ADMIN']}
                />
              }
            >
              <Route
                path="checklist/print/weekly"
                element={<ChecklistPrintWeeklyPage />}
              />
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
