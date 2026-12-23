import { Navigate, Route, Routes } from 'react-router';
import { AdminAppointmentsPage } from './AdminAppointmentsPage';
import { DoctorsPage } from './DoctorsPage';

/**
 * Everything under /admin. Loaded lazily from App.tsx inside the admin role guard, so this
 * module and everything it imports is downloaded only by an admin's browser.
 */
export default function AdminRoutes() {
  return (
    <Routes>
      <Route index element={<Navigate to="appointments" replace />} />
      <Route path="appointments" element={<AdminAppointmentsPage />} />
      <Route path="doctors" element={<DoctorsPage />} />
    </Routes>
  );
}
