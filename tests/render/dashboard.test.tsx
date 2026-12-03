import { fireEvent, screen } from '@testing-library/react-native';
import { cloneDefaults } from '@/application/settings';
import { setupSteps } from '@/application/setup-steps';
import { DashboardScreen } from '@/presentation/screens/DashboardScreen';
import { renderWith } from './harness';
import { sampleSettings, sampleWorld } from './fixtures';

const noop = () => {};
const props = (over: Partial<Parameters<typeof DashboardScreen>[0]> = {}) => {
  const w = sampleWorld();
  return {
    transactions: w.transactions, isDemo: false, onSeeAll: noop, onPick: noop, onReviewUnsorted: noop, onOpenBucket: noop, onAttention: noop,
    refreshing: false, onRefresh: noop, onToggleHide: noop, accounts: w.accounts, balance: 5_000_000, setup: [], onOpenSetup: noop, onDismissSetup: noop,
    onSaveName: noop, suggestions: [], onAcceptSuggestion: noop, onDismissSuggestion: noop, onOpenEqub: noop, onOpenGoals: noop, onOpenCommitments: noop,
    onMoveMoney: noop, onUndoMove: noop, ...over,
  };
};

describe('Home', () => {
  it('draws the plan, coming up, equb, goals and buckets from realistic data', () => {
    renderWith(<DashboardScreen {...props()} />, sampleSettings());
    expect(screen.getByText(/Safe to spend today/)).toBeTruthy();
    expect(screen.getByText('Coming up')).toBeTruthy();
    expect(screen.getByText('Equb')).toBeTruthy();
    expect(screen.getByText('Goals')).toBeTruthy();
    expect(screen.getByText('Budget buckets')).toBeTruthy();
    expect(screen.getAllByText(/School fees/).length).toBeGreaterThan(0);
  });

  it('switches the plan between today and this week, and opens "Can I afford…?"', () => {
    renderWith(<DashboardScreen {...props()} />, sampleSettings());
    fireEvent.press(screen.getByText('This week'));
    expect(screen.getByText(/Safe to spend this week/)).toBeTruthy();
    fireEvent.press(screen.getAllByText('Today')[0]!); // the switch comes first; "Today" also labels rows further down
    expect(screen.getByText(/Safe to spend today/)).toBeTruthy();
    fireEvent.press(screen.getAllByText(/Can I afford/)[0]!);
    fireEvent.changeText(screen.getByPlaceholderText('0.00'), '100');
    expect(screen.getByText(/Yes, you can|Tight|Not now/)).toBeTruthy();
  });

  it('opens the fixed costs list from the plan card, and the goals and equb pages from their cards', () => {
    const onOpenCommitments = jest.fn();
    const onOpenGoals = jest.fn();
    const onOpenEqub = jest.fn();
    renderWith(<DashboardScreen {...props({ onOpenCommitments, onOpenGoals, onOpenEqub })} />, sampleSettings());
    fireEvent.press(screen.getByLabelText(/fixed costs/i));
    expect(onOpenCommitments).toHaveBeenCalled();
    // Depending on the date the fee also shows under "Coming up"; the one inside the goals card opens Goals.
    for (const el of screen.getAllByText(/School fees/)) fireEvent.press(el);
    expect(onOpenGoals).toHaveBeenCalled();
  });

  it('draws with amounts hidden, in the dark theme, and with no data at all', () => {
    renderWith(<DashboardScreen {...props()} />, sampleSettings({ hideAmounts: true }), 'dark');
    expect(screen.getAllByText(/••••/).length).toBeGreaterThan(0);
    screen.unmount();
    renderWith(<DashboardScreen {...props({ transactions: [], accounts: [], balance: undefined, setup: setupSteps({ messageCount: 0, settings: cloneDefaults(), accounts: [], unsortedCount: 0 }) })} />, cloneDefaults());
    expect(screen.getByText(/Turn on a bank|Waiting for your first/)).toBeTruthy();
  });

  it('shows a late bill and an overspent bucket without crashing', () => {
    const w = sampleWorld();
    renderWith(<DashboardScreen {...props({ transactions: [...w.transactions] })} />, sampleSettings({ bills: [{ id: 'late', name: 'Old bill', amount: 50_000, dayFrom: 1, dayTo: 2, payee: 'NOBODY' }] }));
    expect(screen.getByText('Budget buckets')).toBeTruthy();
  });
});
