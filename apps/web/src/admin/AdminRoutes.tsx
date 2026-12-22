import { Navigate, Route, Routes } from 'react-router';

/**
 * Everything under /admin. Loaded lazily from App.tsx inside the admin role guard, so this
 * module and everything it imports is downloaded only by an admin's browser.
 * The pages are filled in later in the build.
 */
export default function AdminRoutes() {
  return (
    <Routes>
      <Route index element={<Navigate to="appointments" replace />} />
      <Route path="appointments" element={<h1>Appointments</h1>} />
      <Route path="doctors" element={<h1>Doctors</h1>} />
    </Routes>
  );
}
