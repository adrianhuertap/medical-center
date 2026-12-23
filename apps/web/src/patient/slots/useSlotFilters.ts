import { AvailableSlotsQuery } from '@mc/shared';
import type { DoctorsResponse } from '@mc/shared';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useDoctors } from './queries';

const FILTER_NAMES = ['specialty', 'doctorId', 'date'] as const;

// The URL can be edited by hand or come from an old link, so each value is checked with the
// same schema the API uses; an invalid one (`date=garbage`) is ignored rather than sent.
function readValidFilters(searchParams: URLSearchParams): AvailableSlotsQuery {
  const filters: AvailableSlotsQuery = {};

  for (const name of FILTER_NAMES) {
    const value = searchParams.get(name);

    if (value !== null && AvailableSlotsQuery.shape[name].safeParse(value).success) {
      filters[name] = value;
    }
  }

  return filters;
}

// Drops a specialty the clinic doesn't have, and a doctor outside the chosen specialty
// (switching specialty must not leave a doctor selected who can never match).
function withKnownChoices(
  filters: AvailableSlotsQuery,
  doctorsResponse: DoctorsResponse | undefined,
): AvailableSlotsQuery {
  if (!doctorsResponse) return filters;

  const { specialty, doctorId, ...rest } = filters;
  const knownSpecialty = !!specialty && doctorsResponse.specialties.includes(specialty);
  const doctor = doctorsResponse.doctors.find((candidate) => candidate.id === doctorId);
  const doctorFitsSpecialty = !!doctor && (!knownSpecialty || doctor.specialty === specialty);

  return {
    ...rest,
    ...(knownSpecialty && { specialty }),
    ...(doctorFitsSpecialty && { doctorId }),
  };
}

function toSearchParams(filters: AvailableSlotsQuery): URLSearchParams {
  const searchParams = new URLSearchParams();

  for (const name of FILTER_NAMES) {
    const value = filters[name];
    if (value) searchParams.set(name, value);
  }

  return searchParams;
}

/**
 * The slot filters, kept in the URL (`?specialty=…&doctorId=…&date=…`) so a refresh, a shared
 * link and the back button all show the same results.
 */
export function useSlotFilters(): [AvailableSlotsQuery, (next: AvailableSlotsQuery) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const doctorsResponse = useDoctors().data;

  const filters = useMemo(
    () => withKnownChoices(readValidFilters(searchParams), doctorsResponse),
    [searchParams, doctorsResponse],
  );

  const setFilters = useCallback(
    (next: AvailableSlotsQuery) => {
      setSearchParams(toSearchParams(withKnownChoices(next, doctorsResponse)));
    },
    [doctorsResponse, setSearchParams],
  );

  return [filters, setFilters];
}
