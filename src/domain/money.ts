/** Money is stored as integer santim (1 ETB = 100 santim) to avoid float drift. */
export type Santim = number;

export function parseEtb(text: string): Santim {
  const cleaned = text.replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    throw new Error(`Invalid ETB amount: "${text}"`);
  }
  const [whole = '0', frac = ''] = cleaned.split('.');
  return parseInt(whole, 10) * 100 + parseInt(frac.padEnd(2, '0'), 10);
}

export function formatEtb(amount: Santim): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac} ETB`;
}

/** Birr typed by a person ("9000", "9,000.50", "") to santim, or null when it is not a valid amount. Empty means zero. */
export function parseBirrInput(text: string): Santim | null {
  const clean = text.replace(/,/g, '').trim();
  if (clean === '') return 0;
  return /^\d+(\.\d{0,2})?$/.test(clean) ? Math.round(parseFloat(clean) * 100) : null;
}
