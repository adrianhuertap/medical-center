import type {
  AppointmentDto,
  AvailableSlotsQuery,
  AvailableSlotsResponse,
  DoctorsResponse,
} from '@mc/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../api/client';
import { queryKeys } from '../../api/query-keys';

const BOOKING_TIMEOUT_MS = 10_000;

function toSearchString(filters: AvailableSlotsQuery): string {
  const searchParams = new URLSearchParams();

  for (const [name, value] of Object.entries(filters)) {
    if (value) searchParams.set(name, value);
  }

  const search = searchParams.toString();

  return search ? `?${search}` : '';
}

/** Doctors and specialties, for the filters. */
export function useDoctors() {
  return useQuery({
    queryKey: queryKeys.doctors,
    queryFn: ({ signal }) => apiFetch<DoctorsResponse>('/api/doctors', { signal }),
    // The list of doctors rarely changes.
    staleTime: 5 * 60_000,
  });
}

/**
 * Open slots matching the filters. Other patients book all the time, so the list is
 * refreshed every 30 seconds while the page is visible and whenever the window regains focus.
 */
export function useAvailableSlots(filters: AvailableSlotsQuery) {
  return useQuery({
    queryKey: queryKeys.slots(filters),
    queryFn: ({ signal }) =>
      apiFetch<AvailableSlotsResponse>(`/api/slots/available${toSearchString(filters)}`, {
        signal,
      }),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

export interface BookSlotVariables {
  slotId: string;
  /** The same key on every retry of one booking, so the server books it at most once. */
  idempotencyKey: string;
}

export function useBookSlot() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ slotId, idempotencyKey }: BookSlotVariables) =>
      apiFetch<AppointmentDto>('/api/appointments', {
        method: 'POST',
        body: { slotId },
        headers: { 'Idempotency-Key': idempotencyKey },
        timeoutMs: BOOKING_TIMEOUT_MS,
      }),

    // Booked, taken by someone else, or unknown: in every case the lists may have changed.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.allSlots });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myAppointments });
    },
  });
}
