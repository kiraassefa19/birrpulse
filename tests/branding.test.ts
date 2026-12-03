import * as fs from 'fs';
import * as path from 'path';
import { BRAND } from '../src/app-info';

const root = path.join(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const config = require('../app.config.js').expo;

describe('branding', () => {
  it('fits the store limits', () => {
    expect(BRAND.storeTitle.length).toBeLessThanOrEqual(30);
    expect(BRAND.shortDescription.length).toBeLessThanOrEqual(80);
  });

  it('keeps the name on the phone the same as the brand name', () => {
    expect(config.name).toBe(BRAND.name);
    expect(BRAND.storeTitle.startsWith(BRAND.name)).toBe(true);
  });

  it('says the same thing in the store listing, the screens and the package description', () => {
    const listing = read('docs/play-store-listing.md');
    expect(listing).toContain(BRAND.storeTitle);
    expect(listing).toContain(BRAND.shortDescription);
    expect(listing).toContain(BRAND.tagline);
    expect(read('package.json')).toContain(BRAND.tagline.toLowerCase());
    expect(read('scripts/make-icons.py')).toContain(BRAND.tagline);
  });

  it('has three first-screen points, each with a title and a line', () => {
    expect(BRAND.points).toHaveLength(3);
    for (const p of BRAND.points) expect(p.title.length > 0 && p.text.length > 0).toBe(true);
  });

  it('never describes itself as a bank or as advice', () => {
    const copy = [BRAND.tagline, BRAND.storeTitle, BRAND.shortDescription, ...BRAND.points.flatMap((p) => [p.title, p.text])].join(' ').toLowerCase();
    expect(copy).not.toMatch(/\b(loan|invest|guarantee|official)\b/);
  });
});
