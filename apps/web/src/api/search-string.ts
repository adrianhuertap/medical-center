/** `?name=value&…` for the filters that are set, or an empty string when none are. */
export function toSearchString(filters: Record<string, string | undefined>): string {
  const searchParams = new URLSearchParams();

  for (const [name, value] of Object.entries(filters)) {
    if (value) searchParams.set(name, value);
  }

  const search = searchParams.toString();

  return search ? `?${search}` : '';
}
