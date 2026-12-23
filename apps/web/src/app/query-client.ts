import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '../api/client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Retry only when there was no answer (network error, timeout): an error the API
      // answered with (4xx, 5xx) would come back the same.
      retry: (failureCount, error) => !(error instanceof ApiError) && failureCount < 2,
    },
    mutations: {
      // Never retried automatically; a booking is retried only by the patient, with the
      // same idempotency key.
      retry: false,
    },
  },
});
