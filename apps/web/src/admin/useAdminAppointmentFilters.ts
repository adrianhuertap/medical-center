import { AdminAppointmentsQuery } from '@mc/shared';
import type { DoctorsResponse } from '@mc/shared';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useDoctors } from '../patient/slots/queries';

const FILTER_NAMES = ['date', 'doctorId', 'status'] as const;

// The URL can be edited by hand or come from an old link, so each value is checked with the
// same schema the API uses; an invalid one (`status=garbage`) is ignored rather than sent.
function readValidFilters(searchParams: URLSearchParams): AdminAppointmentsQuery {
  const validEntries = FILTER_NAMES.flatMap((name) => {
    const value = searchParams.get(name);
    const isValid = value !== null && AdminAppointmentsQuery.shape[name].safeParse(value).success;

    return isValid ? [[name, value]] : [];
  });

  // Every value passed its own field's schema, so the whole object passes too.
  return AdminAppointmentsQuery.parse(Object.fromEntries(validEntries));
}

// Drops a doctor the clinic doesn't have, so the doctor list never shows a choice that
// isn't really applied.
function withKnownDoctor(
  filters: AdminAppointmentsQuery,
  doctorsResponse: DoctorsResponse | undefined,
): AdminAppointmentsQuery {
  if (!doctorsResponse) return filters;

  const { doctorId, ...rest } = filters;
  const knownDoctor = doctorsResponse.doctors.some((doctor) => doctor.id === doctorId);

  return { ...rest, ...(knownDoctor && { doctorId }) };
}

function toSearchParams(filters: AdminAppointmentsQuery): URLSearchParams {
  const searchParams = new URLSearchParams();

  for (const name of FILTER_NAMES) {
    const value = filters[name];
    if (value) searchParams.set(name, value);
  }

  return searchParams;
}

/**
 * The admin appointment filters, kept in the URL (`?date=…&doctorId=…&status=…`) so a
 * refresh, a shared link and the back button all show the same list.
 */
export function useAdminAppointmentFilters(): [
  AdminAppointmentsQuery,
  (next: AdminAppointmentsQuery) => void,
] {
  const [searchParams, setSearchParams] = useSearchParams();
  const doctorsResponse = useDoctors().data;

  const filters = useMemo(
    () => withKnownDoctor(readValidFilters(searchParams), doctorsResponse),
    [searchParams, doctorsResponse],
  );

  const setFilters = useCallback(
    (next: AdminAppointmentsQuery) => {
      setSearchParams(toSearchParams(withKnownDoctor(next, doctorsResponse)));
    },
    [doctorsResponse, setSearchParams],
  );

  return [filters, setFilters];
}
