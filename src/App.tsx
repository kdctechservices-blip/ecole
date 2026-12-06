import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './modules/auth/AuthContext';
import { LoginPage } from './modules/auth/LoginPage';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './modules/dashboard/DashboardPage';
import { OrganizationPage } from './modules/organization/OrganizationPage';
import { StudentsPage } from './modules/students/StudentsPage';
import { GuardiansPage } from './modules/guardians/GuardiansPage';
import { StaffPage } from './modules/staff/StaffPage';
import { GradesPage } from './modules/grades/GradesPage';
import { ReportsPage } from './modules/reports/ReportsPage';
import { TimetablesPage } from './modules/timetables/TimetablesPage';
import { AttendancePage } from './modules/attendance/AttendancePage';
import { FinancePage } from './modules/finance/FinancePage';
import { CampusPage } from './modules/campus/CampusPage';
import { CommunicationPage } from './modules/communication/CommunicationPage';
import { DocumentsPage } from './modules/documents/DocumentsPage';
import { SettingsPage } from './modules/settings/SettingsPage';
import { ParentPortalPage } from './modules/portals/ParentPortalPage';
import { StudentPortalPage } from './modules/portals/StudentPortalPage';
import { hasPermission } from './shared/rbac';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

const HomeRedirect: React.FC = () => {
  const { user } = useAuth();
  if (!user) return null;
  if (user.roles.length === 1 && user.roles[0] === 'parent') {
    return <Navigate to="/parent" replace />;
  }
  if (user.roles.length === 1 && user.roles[0] === 'student') {
    return <Navigate to="/eleve" replace />;
  }
  return <DashboardPage />;
};

const RequirePerm: React.FC<{ perm: Parameters<typeof hasPermission>[1]; children: React.ReactNode }> = ({
  perm,
  children,
}) => {
  const { user } = useAuth();
  if (!user || !hasPermission(user.roles, perm)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const AuthenticatedRoutes: React.FC = () => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Chargement d’EDUGEST…
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/parent" element={<ParentPortalPage />} />
        <Route path="/eleve" element={<StudentPortalPage />} />
        <Route path="/eleves" element={<RequirePerm perm="students.view"><StudentsPage /></RequirePerm>} />
        <Route path="/parents" element={<RequirePerm perm="guardians.manage"><GuardiansPage /></RequirePerm>} />
        <Route path="/organisation" element={<RequirePerm perm="organization.manage"><OrganizationPage /></RequirePerm>} />
        <Route path="/notes" element={<RequirePerm perm="grades.entry"><GradesPage /></RequirePerm>} />
        <Route path="/bulletins" element={<RequirePerm perm="reports.manage"><ReportsPage /></RequirePerm>} />
        <Route path="/emplois-du-temps" element={<RequirePerm perm="timetables.view"><TimetablesPage /></RequirePerm>} />
        <Route path="/absences" element={<RequirePerm perm="attendance.record"><AttendancePage /></RequirePerm>} />
        <Route path="/finances" element={<RequirePerm perm="finance.view"><FinancePage /></RequirePerm>} />
        <Route path="/personnel" element={<RequirePerm perm="staff.view"><StaffPage /></RequirePerm>} />
        <Route path="/campus" element={<CampusPage />} />
        <Route path="/communication" element={<CommunicationPage />} />
        <Route path="/documents" element={<RequirePerm perm="documents.generate"><DocumentsPage /></RequirePerm>} />
        <Route path="/parametres" element={<RequirePerm perm="settings.manage"><SettingsPage /></RequirePerm>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AuthenticatedRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
