import { fireEvent, screen } from '@testing-library/react-native';
import { TransactionSheet } from '@/presentation/components/TransactionSheet';
import { renderWith } from './harness';
import { day, sampleSettings, sampleWorld, tx } from './fixtures';

const noop = () => {};

describe('Explain this on the transaction sheet', () => {
  const draw = (t: ReturnType<typeof tx>, hideAmounts = false) => {
    const w = sampleWorld();
    return renderWith(
      <TransactionSheet tx={t} onClose={noop} onEdit={noop} transactions={w.transactions} messages={w.messages} onLinkPaybacks={noop} onCreateBucket={() => 'NEW'} onToggleSalarySender={noop} onToggleMonthly={noop} />,
      hideAmounts ? sampleSettings({ hideAmounts: true }) : w.settings,
    );
  };
  const merged = () => tx({ provider: 'DASHEN', via: 'Dashen Bank', duplicateCount: 2, balanceAfter: 5_000_000, bucket: 'FOOD', counterparty: 'Tomoca Coffee' });

  it('is collapsed until opened, then explains a merged payment', () => {
    draw(merged());
    expect(screen.getByText('Explain this')).toBeTruthy();
    expect(screen.getByText('How BirrPulse read this message')).toBeTruthy();
    expect(screen.queryByText(/counted once/)).toBeNull();
    fireEvent.press(screen.getByText('Explain this'));
    expect(screen.getByText(/counted once/)).toBeTruthy();
    expect(screen.getByText(/from Dashen Bank/)).toBeTruthy();
  });

  it('says an equb contribution is saving, not spending', () => {
    draw(tx({ equb: 'eq1', counterparty: 'Selam Equb', occurredAt: day(2) }));
    fireEvent.press(screen.getByText('Explain this'));
    expect(screen.getByText(/saving, not spending/)).toBeTruthy();
  });

  it('keeps amounts out of the explanation while they are hidden', () => {
    draw(merged(), true);
    fireEvent.press(screen.getByText('Explain this'));
    expect(screen.getByText('Amounts are hidden. Turn off hiding to see the explanation.')).toBeTruthy();
    expect(screen.queryByText(/counted once/)).toBeNull();
  });
});
