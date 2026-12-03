export type SettingsPageId = 'profile' | 'accounts' | 'banks' | 'salary' | 'income' | 'bills' | 'equb' | 'goals' | 'commitments' | 'debts' | 'buckets' | 'alerts' | 'appearance' | 'home' | 'widgets' | 'data' | 'about';

/** What each settings page covers, in the words people use, so a search finds the right page. */
export const SETTINGS_INDEX: ReadonlyArray<{ page: SettingsPageId; title: string; keywords: readonly string[] }> = [
  { page: 'profile', title: 'Profile', keywords: ['name', 'full name', 'identity', 'who am i', 'own name'] },
  { page: 'accounts', title: 'My accounts', keywords: ['account', 'number', 'digits', 'savings account', 'salary account', 'wallet', 'merge', 'duplicate', 'rename'] },
  { page: 'banks', title: 'Banks & wallets', keywords: ['bank', 'sender', 'sms', 'messages', 'telebirr', 'cbe', 'awash', 'dashen', 'coop', 'cbo', 'abyssinia', 'boa', 'scan', 'add bank', 'not reading', 'accuracy'] },
  { page: 'salary', title: 'Salary & budget', keywords: ['salary', 'payer', 'employer', 'payday', 'pay day', 'income', 'budget period', 'budget base', 'late salary', 'range', 'savings from salary'] },
  { page: 'income', title: 'Income types', keywords: ['income', 'income type', 'gift', 'gifts', 'side income', 'freelance', 'family', 'family support', 'remittance', 'refund', 'borrowed', 'loan', 'money received', 'received', 'category'] },
  { page: 'bills', title: 'Bills & rent', keywords: ['bill', 'rent', 'recurring', 'due', 'due date', 'electricity', 'water', 'subscription', 'reminder', 'landlord'] },
  { page: 'commitments', title: 'Monthly commitments', keywords: ['commitment', 'fixed', 'monthly', 'rent', 'bills', 'fixed costs', 'set aside', 'what i owe', 'due'] },
  { page: 'debts', title: 'Debts & loans', keywords: ['debt', 'debts', 'loan', 'loans', 'borrowed', 'lent', 'owe', 'owed', 'repay', 'pay back', 'due date', 'lender', 'settled'] },
  { page: 'goals', title: 'Goals & yearly costs', keywords: ['goal', 'goals', 'saving', 'save for', 'yearly', 'annual', 'school fees', 'insurance', 'eid', 'holiday', 'emergency fund', 'target', 'sinking fund'] },
  { page: 'equb', title: 'Equb', keywords: ['equb', 'ekub', 'iqub', 'ዕቁብ', 'እቁብ', 'savings group', 'rotating', 'contribution', 'payout', 'pot', 'collector', 'round'] },
  { page: 'buckets', title: 'Budget buckets', keywords: ['bucket', 'budget', 'percent', 'percentage', 'limit', 'needs', 'wants', 'savings', 'category', 'money'] },
  { page: 'alerts', title: 'Alerts', keywords: ['alert', 'notification', 'notify', 'limit warning', 'bill reminder', 'sound', 'new payment'] },
  { page: 'appearance', title: 'Appearance & privacy', keywords: ['theme', 'dark', 'dark mode', 'light mode', 'night', 'light', 'colour', 'color', 'accent', 'density', 'compact', 'privacy', 'hide amounts', 'mask', 'lock', 'app lock', 'fingerprint', 'biometric', 'pin', 'screenshot', 'lock screen', 'notification privacy'] },
  { page: 'home', title: 'Home layout', keywords: ['home', 'layout', 'sections', 'reorder', 'hide', 'dashboard'] },
  { page: 'widgets', title: 'Widgets', keywords: ['widget', 'home screen', 'balance widget', 'total', 'today', 'safe to spend', 'buckets', 'bills', 'hide', 'show', 'accounts', 'banks', 'logo'] },
  { page: 'data', title: 'Data & sync', keywords: ['sync', 'export', 'csv', 'history', 'delete', 'clear', 'scan days', 'backup', 'storage', 'self check'] },
  { page: 'about', title: 'About & privacy', keywords: ['about', 'version', 'privacy policy', 'advice', 'disclaimer', 'data stays'] },
];

/**
 * Settings pages that match what was typed, best first: a title that starts with it, then one that contains it, then a
 * keyword. Every word typed must match something, so "bank sms" finds Banks & wallets.
 */
export function searchSettings(query: string): SettingsPageId[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: { page: SettingsPageId; score: number; order: number }[] = [];
  SETTINGS_INDEX.forEach((entry, order) => {
    const title = entry.title.toLowerCase();
    let total = 0;
    for (const w of words) {
      const s = title.startsWith(w) ? 4 : title.split(/[\s&]+/).some((t) => t.startsWith(w)) ? 3 : title.includes(w) ? 2 : entry.keywords.some((k) => k.startsWith(w) || k.split(' ').some((p) => p.startsWith(w))) ? 1.5 : entry.keywords.some((k) => k.includes(w)) ? 1 : 0;
      if (s === 0) return;
      total += s;
    }
    scored.push({ page: entry.page, score: total, order });
  });
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.page);
}
