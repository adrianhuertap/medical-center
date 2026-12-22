import type { AppointmentDto, MyAppointmentsResponse } from '@mc/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../api/client';
import { queryKeys } from '../../api/query-keys';

/** The logged-in patient's appointments, all statuses, soonest first. */
export function useMyAppointments() {
  return useQuery({
    queryKey: queryKeys.myAppointments,
    queryFn: ({ signal }) => apiFetch<MyAppointmentsResponse>('/api/me/appointments', { signal }),
  });
}

export function useCancelAppointment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (appointmentId: string) =>
      apiFetch<AppointmentDto>(`/api/appointments/${appointmentId}/cancel`, { method: 'POST' }),

    // Whatever the answer, this list may have changed, and a freed slot is open again.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myAppointments });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allSlots });
    },
  });
}
