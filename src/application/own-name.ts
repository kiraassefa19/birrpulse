const tokens = (name: string | undefined): string[] =>
  (name ?? '')
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ')
    .replace(/['-]/g, '')
    .split(/\s+/)
    .filter((t) => t.length > 0);

/**
 * Whether a name in a message is the user. Ethiopian names are given name, father's name, grandfather's name,
 * and relatives share the last two, so matching is deliberately careful:
 *  - the same names in any order match ("KEBEDE SELAM TESFAYE" and "SELAM TESFAYE KEBEDE");
 *  - a shorter or longer form matches only if it starts with the same given name and every other name is shared
 *    ("SELAM TESFAYE" matches "SELAM TESFAYE KEBEDE");
 *  - a single name never matches, and neither does a relative who shares only the father's and grandfather's name.
 */
export function isOwnName(candidate: string | undefined, ownFullName: string | undefined): boolean {
  const mine = tokens(ownFullName);
  const theirs = tokens(candidate);
  if (mine.length < 2 || theirs.length < 2) return false;

  const same = mine.length === theirs.length && mine.every((t) => theirs.includes(t));
  if (same) return true;

  if (mine[0] !== theirs[0]) return false;
  const [shorter, longer] = mine.length <= theirs.length ? [mine, theirs] : [theirs, mine];
  return shorter.every((t) => longer.includes(t));
}

export const cleanFullName = (raw: string): string => raw.trim().replace(/\s+/g, ' ').slice(0, 80);
