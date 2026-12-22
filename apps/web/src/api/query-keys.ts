import type { AvailableSlotsQuery } from '@mc/shared';

/**
 * Cache keys for server data, in one place so one page can refresh another page's data
 * (booking refreshes "My appointments"; cancelling refreshes the open slots).
 */
export const queryKeys = {
  doctors: ['doctors'] as const,
  /** Prefix of every slot list, whatever its filters. */
  allSlots: ['slots'] as const,
  slots: (filters: AvailableSlotsQuery) => ['slots', filters] as const,
  myAppointments: ['my-appointments'] as const,
};
