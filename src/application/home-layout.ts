/** The sections of Home the user can reorder or hide. Setup help and suggestions always show when there is something to say. */
export type HomeSectionId = 'balance' | 'accounts' | 'plan' | 'coming' | 'bills' | 'equb' | 'goals' | 'buckets' | 'recent';

export const HOME_SECTIONS: ReadonlyArray<{ id: HomeSectionId; label: string; icon: 'wallet' | 'bank' | 'target' | 'tag' | 'activity' | 'calendar' | 'piggy' | 'clock' | 'flag' }> = [
  { id: 'balance', label: 'Balance', icon: 'wallet' },
  { id: 'accounts', label: 'Accounts', icon: 'bank' },
  { id: 'plan', label: 'Daily plan', icon: 'target' },
  // What is due in the next two weeks and where the balance is heading. Draws nothing without a balance.
  { id: 'coming', label: 'Coming up', icon: 'clock' },
  { id: 'bills', label: 'Upcoming bills', icon: 'calendar' },
  // Draws nothing until the user adds an equb. Saved layouts from before it existed get it appended at the end.
  { id: 'equb', label: 'Equb', icon: 'piggy' },
  // Saving goals and yearly costs; draws nothing until the user adds one.
  { id: 'goals', label: 'Goals', icon: 'flag' },
  { id: 'buckets', label: 'Budget buckets', icon: 'tag' },
  { id: 'recent', label: 'Recent activity', icon: 'activity' },
];

export const DEFAULT_HOME_ORDER: readonly HomeSectionId[] = HOME_SECTIONS.map((s) => s.id);

export interface HomeLayout {
  order: HomeSectionId[];
  hidden: HomeSectionId[];
}

const known = new Set<string>(DEFAULT_HOME_ORDER);

/** Makes any saved layout valid: unknown ids dropped, duplicates removed, missing sections added back at the end. */
export function normalizeHomeLayout(order: unknown, hidden: unknown): HomeLayout {
  const clean = (list: unknown): HomeSectionId[] => (Array.isArray(list) ? [...new Set(list.map(String).filter((id) => known.has(id)))] : []) as HomeSectionId[];
  const saved = clean(order);
  return { order: [...saved, ...DEFAULT_HOME_ORDER.filter((id) => !saved.includes(id))], hidden: clean(hidden) };
}

/** The sections to draw, in the user's order. */
export const visibleSections = (layout: HomeLayout): HomeSectionId[] => layout.order.filter((id) => !layout.hidden.includes(id));

/** Moves a section one place up or down, staying inside the list. */
export function moveSection(order: readonly HomeSectionId[], id: HomeSectionId, direction: -1 | 1): HomeSectionId[] {
  const i = order.indexOf(id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const next = [...order];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

export const toggleSection = (hidden: readonly HomeSectionId[], id: HomeSectionId): HomeSectionId[] => (hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id]);
