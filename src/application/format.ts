/** "just now", "5 min ago", "2 h ago", "3 days ago". */
export function timeAgo(then: Date, now: Date = new Date()): string {
  const sec = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
  if (sec < 45) return 'just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** The user's name for an account, else the bank with its visible digits ("CBE ••2266"). */
export function accountLabel(
  tx: { accountId?: string; provider: string; accountHint?: string },
  accounts: readonly { id: string; name: string }[],
  providers: readonly { id: string; label: string }[],
): string {
  const named = accounts.find((a) => a.id === tx.accountId);
  if (named) return named.name;
  const bank = providers.find((p) => p.id === tx.provider)?.label ?? tx.provider;
  const hint = tx.accountHint ?? '';
  const digits = /(\d+)$/.exec(hint)?.[1]?.slice(-4);
  if (digits) return `${bank} ••${digits}`;
  // A named wallet such as "EBirr wallet" has no digits.
  return /[a-z]/i.test(hint) && !/[*x]{2,}/i.test(hint) ? `${bank} (${hint})` : bank;
}

/** How an amount should be read aloud by a screen reader: "1,234 birr and 50 santim". */
export function spokenAmount(santim: number): string {
  const abs = Math.abs(Math.round(santim));
  const birr = Math.floor(abs / 100).toLocaleString('en-US');
  const cents = abs % 100;
  const sign = santim < 0 ? 'minus ' : '';
  return cents === 0 ? `${sign}${birr} birr` : `${sign}${birr} birr and ${cents} santim`;
}

/** A balance is stale when its latest message is older than `days`: it may no longer be what the bank holds. */
export const isStale = (asOf: Date | undefined, now: Date = new Date(), days = 3): boolean =>
  !!asOf && now.getTime() - asOf.getTime() > days * 24 * 60 * 60 * 1000;
