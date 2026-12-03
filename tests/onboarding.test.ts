import { sampleTransaction, SAMPLE_MESSAGE } from '@/application/onboarding';

describe('onboarding example', () => {
  it('shows what the app really reads out of the sample message', () => {
    const t = sampleTransaction();
    expect(t).toMatchObject({ direction: 'DEBIT', amount: 15_000, counterparty: 'Sheger Cafe', balanceAfter: 230_000, provider: 'TELEBIRR' });
    expect(SAMPLE_MESSAGE.body).toContain('150.00');
  });
});
