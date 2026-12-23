import type {
  AdminAppointmentsQuery,
  AdminAppointmentsResponse,
  DayOffPreviewResponse,
  MarkDayOffRequest,
  MarkDayOffResponse,
} from '@mc/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../api/client';
import { queryKeys } from '../api/query-keys';
import { toSearchString } from '../api/search-string';

/** Every patient's appointments matching the filters, soonest first. */
export function useAdminAppointments(filters: AdminAppointmentsQuery) {
  return useQuery({
    queryKey: queryKeys.adminAppointments(filters),
    queryFn: ({ signal }) =>
      apiFetch<AdminAppointmentsResponse>(`/api/admin/appointments${toSearchString(filters)}`, {
        signal,
      }),
  });
}

/**
 * What marking `date` off for this doctor would cancel. Never served from cache: patients
 * keep booking, and the admin must review the current list before confirming.
 */
export function useDayOffPreview(doctorId: string, date: string | null) {
  return useQuery({
    queryKey: queryKeys.dayOffPreview(doctorId, date),
    queryFn: ({ signal }) =>
      apiFetch<DayOffPreviewResponse>(
        `/api/admin/doctors/${doctorId}/days-off/preview${toSearchString({ date: date ?? undefined })}`,
        { signal },
      ),
    enabled: date !== null,
    staleTime: 0,
  });
}

export function useMarkDayOff(doctorId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: MarkDayOffRequest) =>
      apiFetch<MarkDayOffResponse>(`/api/admin/doctors/${doctorId}/days-off`, {
        method: 'POST',
        body: request,
      }),

    // Appointments were cancelled, and every preview for that day is now out of date.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.allAdminAppointments });
      void queryClient.invalidateQueries({ queryKey: queryKeys.allDayOffPreviews });
    },
  });
}
