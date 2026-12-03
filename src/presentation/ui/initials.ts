/** Initials from a full name, at most two letters. Empty names give an empty string. */
export function initials(name: string | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  return (parts[0]![0]! + (parts.length > 1 ? parts[1]![0]! : '')).toUpperCase();
}
