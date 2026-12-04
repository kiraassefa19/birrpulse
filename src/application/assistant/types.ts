/** One plain-language line the helper shows. `tone` only picks the colour: good, a warning, or neutral. */
export interface Point {
  tone: 'info' | 'good' | 'warn';
  text: string;
}

export interface Explanation {
  title: string;
  points: Point[];
}

/** An "I did this sum" step: a label, an amount, and whether it adds to or takes from what is left. */
export interface Step {
  label: string;
  amount: number;
  kind: 'in' | 'out' | 'result';
  note?: string;
}

export const GENERAL_ADVICE_NOTE = 'General guidance from your own app data, not professional financial advice.';
