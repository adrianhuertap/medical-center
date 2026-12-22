import { NetworkError, TimeoutError } from './client';

/** What to tell the person when a list could not be loaded, by what went wrong. */
export function loadErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) {
    return "The server can't be reached. Check your connection, then try again.";
  }

  if (error instanceof TimeoutError) return 'The server took too long to answer. Try again.';

  return 'The server had a problem answering. Try again in a moment.';
}
