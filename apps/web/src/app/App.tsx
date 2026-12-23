import { QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '../auth/AuthProvider';
import { LoginPage } from '../auth/LoginPage';
import { RequireRole } from '../auth/RequireRole';
import { AnnouncerProvider } from '../components/Announcer';
import { Layout } from '../components/Layout';
import { Spinner } from '../components/Spinner';
import { MyAppointmentsPage } from '../patient/appointments/MyAppointmentsPage';
import { SlotsPage } from '../patient/slots/SlotsPage';
import { NotFound } from './NotFound';
import { queryClient } from './query-client';
import { RoleHome } from './RoleHome';

// A separate chunk, requested only when the admin guard below lets the user through.
const AdminRoutes = lazy(() => import('../admin/AdminRoutes'));

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* No transitions: the slot filters are form inputs backed by the URL, and a deferred
          URL update would briefly show the old value (and the old results) after each change. */}
      <BrowserRouter basename={import.meta.env.BASE_URL} useTransitions={false}>
        <AuthProvider>
          <AnnouncerProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<RoleHome />} />

              <Route
                element={
                  <RequireRole role="patient">
                    <Layout />
                  </RequireRole>
                }
              >
                <Route path="/slots" element={<SlotsPage />} />
                <Route path="/appointments" element={<MyAppointmentsPage />} />
              </Route>

              <Route
                element={
                  <RequireRole role="admin">
                    <Layout />
                  </RequireRole>
                }
              >
                <Route
                  path="/admin/*"
                  element={
                    <Suspense fallback={<Spinner />}>
                      <AdminRoutes />
                    </Suspense>
                  }
                />
              </Route>

              <Route path="*" element={<NotFound />} />
            </Routes>
          </AnnouncerProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
