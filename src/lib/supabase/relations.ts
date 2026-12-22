/** Normalize PostgREST relationships, which may be objects or arrays. */
export function asRows<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}
