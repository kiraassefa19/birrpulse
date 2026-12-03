// Letters of Latin (with accents) and Ethiopic script, so the same logic works for Amharic and Afan Oromo text.
const LETTER = 'A-Za-z\\u00C0-\\u024F\\u1200-\\u137F';
const TOKEN = new RegExp(`([${LETTER}]+(?:['’][${LETTER}]+)?)|(\\d[\\d,.]*)|([^\\s])`, 'g');
const BLOB = /\b(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{6,}\b/g;

export interface Token {
  text: string;
  kind: 'word' | 'num' | 'punct';
  start: number;
  end: number;
}

export function tokenize(body: string): Token[] {
  // References such as FT2627AB1CD2 become one number-like token instead of a rare word plus digits.
  const flat = body.replace(BLOB, (m) => '0'.repeat(m.length));
  const out: Token[] = [];
  for (const m of flat.matchAll(TOKEN)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    out.push({ text: body.slice(start, end), kind: m[1] ? 'word' : m[2] ? 'num' : 'punct', start, end });
  }
  return out;
}

/** Words that appear in a good share of a sender's messages are its fixed wording; the rest are names and merchants. */
export function fixedWords(bodies: readonly string[]): Set<string> {
  const need = Math.max(3, Math.ceil(bodies.length * 0.25));
  const seen = new Map<string, number>();
  for (const body of bodies) {
    const unique = new Set(tokenize(body).filter((t) => t.kind === 'word').map((t) => t.text.toLowerCase()));
    for (const w of unique) seen.set(w, (seen.get(w) ?? 0) + 1);
  }
  return new Set([...seen].filter(([, n]) => n >= need).map(([w]) => w));
}

export interface Shape {
  /** Identifies the message's template: fixed words and punctuation kept, numbers as #, names as w. */
  key: string;
  tokens: Token[];
  /** True for words that are not part of the fixed wording. */
  rare: boolean[];
  /** One entry per token, like `key` but without merging a name's words into one w. */
  raw: string[];
}

export function shapeOf(body: string, fixed: ReadonlySet<string>): Shape {
  const tokens = tokenize(body);
  const rare = tokens.map((t) => t.kind === 'word' && !fixed.has(t.text.toLowerCase()));
  const raw = tokens.map((t, i) => (t.kind === 'num' ? '#' : t.kind === 'word' ? (rare[i] ? 'w' : t.text.toLowerCase()) : t.text));
  const parts: string[] = [];
  for (const part of raw) {
    if (part === 'w' && parts[parts.length - 1] === 'w') continue; // a name of several words is one slot
    parts.push(part);
  }
  return { key: parts.join(' '), tokens, rare, raw };
}

/** Runs of consecutive rare words, as token index ranges: the names and merchants in a message. */
export function rareRuns(shape: Shape): Array<{ from: number; to: number }> {
  const runs: Array<{ from: number; to: number }> = [];
  for (let i = 0; i < shape.tokens.length; i++) {
    if (!shape.rare[i]) continue;
    let j = i;
    while (j + 1 < shape.tokens.length && shape.rare[j + 1]) j++;
    runs.push({ from: i, to: j });
    i = j;
  }
  return runs;
}

const WORDLIKE = /^[a-z\u00C0-\u024F\u1200-\u137F'’]+$/i;
const MAX_NAME_WORDS = 4;

/**
 * Does a message fit a template that has name slots (w)? Each w stands for one to four consecutive words, whether
 * those words are rare or, because the name is very common, part of the fixed wording. Returns the token range each
 * w covers, or null when the message does not fit.
 */
export function matchShape(pattern: readonly string[], raw: readonly string[]): Array<{ from: number; to: number }> | null {
  const spans: Array<{ from: number; to: number }> = [];
  const go = (p: number, r: number): boolean => {
    if (p === pattern.length) return r === raw.length;
    if (pattern[p] !== 'w') return raw[r] === pattern[p] && go(p + 1, r + 1);
    for (let len = 1; len <= MAX_NAME_WORDS && r + len <= raw.length; len++) {
      if (!WORDLIKE.test(raw[r + len - 1]!) && raw[r + len - 1] !== 'w') break;
      spans.push({ from: r, to: r + len - 1 });
      if (go(p + 1, r + len)) return true;
      spans.pop();
    }
    return false;
  };
  return go(0, 0) ? spans : null;
}
