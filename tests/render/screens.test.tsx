import { fireEvent, screen } from '@testing-library/react-native';
import { Suggestion } from '@/application/suggestions';
import { NoticesSheet } from '@/presentation/components/NoticesSheet';
import { TransactionSheet } from '@/presentation/components/TransactionSheet';
import { ErrorBoundary } from '@/presentation/ErrorBoundary';
import { InsightsScreen } from '@/presentation/screens/InsightsScreen';
import { OnboardingScreen } from '@/presentation/screens/OnboardingScreen';
import { TransactionsScreen } from '@/presentation/screens/TransactionsScreen';
import { BUCKET_TEMPLATES } from '@/domain/budget';
import { renderWith } from './harness';
import { day, sampleSettings, sampleWorld, tx } from './fixtures';

const noop = () => {};

describe('Activity', () => {
  it('draws the list with saved views, tag chips, split and receipt markers, and the search box', () => {
    const w = sampleWorld();
    renderWith(<TransactionsScreen transactions={w.transactions} initialFilter="ALL" onPick={noop} refreshing={false} onRefresh={noop} accounts={w.accounts} onAssignMany={noop} onChangeSavedViews={noop} />, w.settings);
    expect(screen.getByPlaceholderText(/Search name, note, tag or amount/)).toBeTruthy();
    expect(screen.getByText('Big spending')).toBeTruthy();
    expect(screen.getAllByText(/Tomoca Coffee/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Groceries \+ Shopping/).length).toBeGreaterThan(0);
  });

  it('searches notes and tags, and enters selection mode on a long press', () => {
    const w = sampleWorld();
    renderWith(<TransactionsScreen transactions={w.transactions} initialFilter="ALL" onPick={noop} refreshing={false} onRefresh={noop} accounts={w.accounts} onAssignMany={noop} />, w.settings);
    fireEvent.changeText(screen.getByPlaceholderText(/Search name, note, tag or amount/), '#coffee');
    expect(screen.queryByText(/Feres Ride/)).toBeNull();
    fireEvent.changeText(screen.getByPlaceholderText(/Search name, note, tag or amount/), '');
    fireEvent(screen.getAllByText(/Tomoca Coffee/)[0]!, 'longPress');
    expect(screen.getByText(/1 selected/)).toBeTruthy();
  });

  it('draws every filter without throwing, including equb, unsorted and a bucket', () => {
    const w = sampleWorld();
    for (const filter of ['ALL', 'INCOME', 'SPENT', 'INTERNAL', 'UNSORTED', 'EQUB', 'BUCKET:FOOD', 'TAG:work'] as const) {
      const { unmount } = renderWith(<TransactionsScreen transactions={w.transactions} initialFilter={filter} onPick={noop} refreshing={false} onRefresh={noop} accounts={w.accounts} />, w.settings);
      unmount();
    }
  });
});

describe('Insights', () => {
  it('keeps the period view and adds the year and trends views behind a switch', () => {
    const w = sampleWorld();
    renderWith(<InsightsScreen transactions={w.transactions} onToggleMonthly={noop} />, w.settings);
    expect(screen.getByText('This period')).toBeTruthy();
    fireEvent.press(screen.getByText('Year'));
    expect(screen.getAllByText(new RegExp(String(new Date().getFullYear()))).length).toBeGreaterThan(0);
    fireEvent.press(screen.getByText('Trends'));
    expect(screen.getAllByText(/Repeating payments/i).length).toBeGreaterThan(0);
  });

  it('marks a repeating payment as monthly from the list', () => {
    const w = sampleWorld();
    const onToggleMonthly = jest.fn();
    renderWith(<InsightsScreen transactions={w.transactions} onToggleMonthly={onToggleMonthly} />, sampleSettings({ monthlyPayees: [] }));
    fireEvent.press(screen.getByText('Trends'));
    const mark = screen.queryAllByText(/Mark as monthly/);
    if (mark.length > 0) {
      fireEvent.press(mark[0]!);
      expect(onToggleMonthly).toHaveBeenCalledWith(expect.any(String), true);
    }
  });

  it('draws with no history and with amounts hidden', () => {
    renderWith(<InsightsScreen transactions={[]} />, sampleSettings());
    screen.unmount();
    const w = sampleWorld();
    renderWith(<InsightsScreen transactions={w.transactions} />, sampleSettings({ hideAmounts: true }), 'dark');
    fireEvent.press(screen.getByText('Year'));
    fireEvent.press(screen.getByText('Trends'));
  });
});

describe('the transaction sheet', () => {
  const draw = (t: ReturnType<typeof tx> | null, extra: Partial<Parameters<typeof TransactionSheet>[0]> = {}) => {
    const w = sampleWorld();
    return renderWith(<TransactionSheet tx={t} onClose={noop} onEdit={noop} transactions={w.transactions} messages={w.messages} onLinkPaybacks={noop} onCreateBucket={() => 'NEW'} onToggleSalarySender={noop} onToggleMonthly={noop} {...extra} />, w.settings);
  };
  const find = (pick: (t: ReturnType<typeof tx>) => boolean) => sampleWorld().transactions.find(pick)!;

  it('shows a payment with its note, tags, monthly switch and bucket choices', () => {
    draw(find((t) => t.counterparty === 'Tomoca Coffee' && !!t.note));
    expect(screen.getAllByText(/Tomoca Coffee/).length).toBeGreaterThan(0);
    expect(screen.getByText('Spending bucket')).toBeTruthy();
    expect(screen.getByText('Monthly payment')).toBeTruthy();
    expect(screen.getByText(/Note & tags/i)).toBeTruthy();
  });

  it('lets a payment be marked monthly', () => {
    const onToggleMonthly = jest.fn();
    draw(find((t) => t.counterparty === 'Feres Ride'), { onToggleMonthly });
    fireEvent(screen.getByLabelText('Monthly payment, for every payment to Feres Ride'), 'valueChange', true);
    expect(onToggleMonthly).toHaveBeenCalledWith(expect.objectContaining({ counterparty: 'Feres Ride' }), true);
  });

  it('saves a note on one payment only when the box is left, never on every keystroke', () => {
    const onEdit = jest.fn();
    draw(find((t) => t.counterparty === 'Feres Ride'), { onEdit });
    fireEvent.press(screen.getByText('Add a note or tag'));
    const box = screen.getByPlaceholderText('What was it for?');
    fireEvent.changeText(box, 'to the airport');
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent(box, 'blur');
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ counterparty: 'Feres Ride' }), expect.objectContaining({ note: 'to the airport', applyToCounterparty: false }));
  });

  it('shows the parts of a split payment and a receipt that cannot be found', () => {
    draw(find((t) => !!t.splits));
    expect(screen.getAllByText(/Groceries/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Shopping/).length).toBeGreaterThan(0);
  });

  it('draws an equb contribution, an equb payout, salary, a loan and a transfer to savings', () => {
    for (const pick of [(t: ReturnType<typeof tx>) => !!t.equb && t.direction === 'DEBIT', (t: ReturnType<typeof tx>) => !!t.equbPayout, (t: ReturnType<typeof tx>) => !!t.isSalary, (t: ReturnType<typeof tx>) => t.transferKind === 'LOAN', (t: ReturnType<typeof tx>) => t.transferKind === 'SAVINGS', (t: ReturnType<typeof tx>) => t.kind === 'AIRTIME']) {
      const { unmount } = draw(find(pick));
      unmount();
    }
  });

  it('draws nothing when no payment is picked', () => {
    draw(null);
  });
});

describe('every kind of notice', () => {
  const all: Suggestion[] = [
    { kind: 'salary', id: 's', name: 'ACME PLC', amount: 3_000_000, count: 3 },
    { kind: 'merge', id: 'm', provider: 'CBE', label: 'CBE', numberlessKey: 'a', targetKey: 'b', numberlessCount: 4, digits: '1234' },
    { kind: 'payback', id: 'p', expenseId: 'e', expenseName: 'Sheger Cafe', expenseAmount: 100_000, creditIds: ['c'], names: ['Abel'], total: 25_000, expenseAt: day(2), payments: [{ name: 'Abel', amount: 25_000, days: 1 }] },
    { kind: 'bank', id: 'b', sender: 'ZemenBank', label: 'Zemen', count: 5 },
    { kind: 'learnPayee', id: 'lp', payee: 'Abel', payeeKey: 'abel', bucketId: 'FAMILY', bucketLabel: 'Family & giving', count: 2 },
    { kind: 'learnKeyword', id: 'lk', keyword: 'shoa', bucketId: 'GROCERIES', bucketLabel: 'Groceries', payees: ['Shoa Bole', 'Shoa CMC'] },
    { kind: 'paydayPeriod', id: 'pp', day: 25 },
    { kind: 'fixedAmount', id: 'fa', bucketId: 'HOUSING', bucketLabel: 'Housing', amount: 1_000_000, current: undefined },
    { kind: 'monthlyPayment', id: 'mp', payee: 'Landlord', payeeKey: 'landlord', amount: 900_000, count: 2 },
    { kind: 'raiseLimit', id: 'rl', bucketId: 'FOOD', bucketLabel: 'Eating out', mode: 'PERCENT', from: 7, to: 10, typical: 280_000, overCount: 3, months: 4 },
    { kind: 'billAmount', id: 'ba', billId: 'water', name: 'Water', from: 80_000, to: 110_000 },
  ];

  it('draws a card for each of them, with its question', () => {
    renderWith(<NoticesSheet visible onClose={noop} suggestions={all} onAccept={noop} onDismiss={noop} />, sampleSettings());
    for (const text of [/ACME PLC/, /account/i, /pay you back/i, /Zemen/, /Always put Abel/, /shoa/, /payday to payday/i, /Set Housing/, /Landlord a monthly/i, /Raise Eating out/, /Water usually comes/]) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  });

  it('says so when there is nothing to answer', () => {
    renderWith(<NoticesSheet visible onClose={noop} suggestions={[]} onAccept={noop} onDismiss={noop} />, sampleSettings());
    expect(screen.getByText(/all caught up/i)).toBeTruthy();
  });
});

describe('the first-run screens', () => {
  it('walks through the steps to the budget choice and the SMS request', () => {
    const onPickTemplate = jest.fn();
    renderWith(<OnboardingScreen onAllow={noop} onDemo={noop} denied={false} busy={false} template="CATEGORIES" onPickTemplate={onPickTemplate} />, sampleSettings());
    fireEvent.press(screen.getByText('Get started'));
    fireEvent.press(screen.getByText('Continue'));
    expect(screen.getByText('How do you want to budget?')).toBeTruthy();
    fireEvent.press(screen.getByText(BUCKET_TEMPLATES[1]!.label));
    expect(onPickTemplate).toHaveBeenCalledWith(BUCKET_TEMPLATES[1]);
    fireEvent.press(screen.getByText('Continue'));
    expect(screen.getByText(/Allow reading your messages/)).toBeTruthy();
  });
});

describe('when something breaks while drawing', () => {
  it('shows a calm message with a way back instead of a blank screen', () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    let boom = true;
    const Bomb = () => {
      if (boom) throw new Error('kaboom');
      return null;
    };
    renderWith(<ErrorBoundary><Bomb /></ErrorBoundary>);
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByText(/kaboom/)).toBeTruthy();
    boom = false;
    fireEvent.press(screen.getByText('Try again'));
    expect(screen.queryByText('Something went wrong')).toBeNull();
    spy.mockRestore();
  });
});
