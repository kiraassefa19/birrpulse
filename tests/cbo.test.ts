import { buildTransactions } from '@/application/build-transactions';
import { discoverSenders } from '@/application/discover-senders';
import { cloneDefaults, sanitizeSettings } from '@/application/settings';
import { DEFAULT_PROVIDERS, senderMatches } from '@/domain/providers';
import { buildRegistry } from '@/infrastructure/parsers/registry-factory';
import { sms } from './fixtures';

const credit = 'Dear Customer your Account ****2266 has been Credited with ETB  742.00  Ref: FT2627AB1CD2 msa ON 29 SEP 2026 15:51 BY ABEBE KEBEDE. Your Current Balance is ETB 55490.54. ';
const debit = 'Dear Customer your Account ****2266 has been Debited with ETB18000.00 Service Charge of ETB0 and VAT(15%) of ETB0 a Total amount of   18000.00  Ref: FT2627C1D2E3 Transfer ON 28 SEP 2026 19:24 TO COOPay Deposit. Your Current Balance is ETB 54418.54.';
const settlement = 'Dear Customer your Account ****2266 has been Credited with ETB  110360.80  Ref: FT2626F4G5H6 ON 26 SEP 2026 10:05 BY SUSPENSE SETTLMENT BRIDGE ACCOUNT. Your Current Balance is ETB 110418.54.';

describe('Cooperative Bank of Oromia is a built-in bank', () => {
  it('is listed and enabled by default', () => {
    const cbo = cloneDefaults().providers.find((p) => p.id === 'CBO');
    expect(cbo).toMatchObject({ label: 'Coop Bank of Oromia', enabled: true, builtin: true });
  });

  it.each(['CBO', 'COB', 'COOPBANK', 'Coop Bank', 'OROMIA COOP'])('recognises the sender "%s"', (sender) => {
    expect(senderMatches(sender, DEFAULT_PROVIDERS.find((p) => p.id === 'CBO')!.senders)).toBe(true);
  });

  it('does not steal CBE messages or random senders', () => {
    const cbo = DEFAULT_PROVIDERS.find((p) => p.id === 'CBO')!.senders;
    expect(senderMatches('CBE', cbo)).toBe(false);
    expect(senderMatches('0911223344', cbo)).toBe(false);
  });

  it('reads all three real messages, filed under CBO', () => {
    const registry = buildRegistry(cloneDefaults().providers);
    const [a, b, c] = [credit, debit, settlement].map((body, i) => registry.parse(sms(String(i), 'COB', body)));
    expect(a).toMatchObject({ provider: 'CBO', direction: 'CREDIT', amount: 74_200, counterparty: 'ABEBE KEBEDE', reference: 'FT2627AB1CD2' });
    expect(b).toMatchObject({ provider: 'CBO', direction: 'DEBIT', amount: 1_800_000, counterparty: 'COOPay Deposit' });
    expect(c).toMatchObject({ provider: 'CBO', amount: 11_036_080, counterparty: 'SUSPENSE SETTLMENT BRIDGE ACCOUNT' });
  });

  it('still sends a CBE sender to the CBE parser', () => {
    const t = buildRegistry(cloneDefaults().providers).parse(sms('1', 'CBE', credit));
    expect(t?.provider).toBe('CBE');
  });

  it('falls back to flexible reading for a template it does not know', () => {
    const t = buildRegistry(cloneDefaults().providers).parse(sms('1', 'CBO', 'Birr 500.00 deposited to your a/c 1000**5555 by SELAM. Bal 900.00 Birr'));
    expect(t).toMatchObject({ provider: 'CBO', direction: 'CREDIT', amount: 50_000, counterparty: 'SELAM' });
  });

  it('flows into the app pipeline and keeps working for users with old saved settings', () => {
    const old = sanitizeSettings({ providers: [{ id: 'CBE', label: 'CBE', senders: ['CBE'], enabled: true, builtin: true }] });
    expect(old.providers.map((p) => p.id)).toContain('CBO');
    const txs = buildTransactions([sms('1', 'COB', credit), sms('2', 'COB', debit)], undefined, undefined, old);
    expect(txs).toHaveLength(2);
    expect(txs.every((t) => t.provider === 'CBO')).toBe(true);
  });

  it('is not offered again by Find my banks', () => {
    expect(discoverSenders([sms('1', 'COB', credit)], DEFAULT_PROVIDERS)).toEqual([]);
  });
});
