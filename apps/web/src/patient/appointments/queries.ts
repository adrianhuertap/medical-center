import type { MyAppointmentsResponse } from '@mc/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client';
import { queryKeys } from '../../api/query-keys';

/** The logged-in patient's appointments, all statuses, soonest first. */
export function useMyAppointments() {
  return useQuery({
    queryKey: queryKeys.myAppointments,
    queryFn: ({ signal }) => apiFetch<MyAppointmentsResponse>('/api/me/appointments', { signal }),
  });
}
