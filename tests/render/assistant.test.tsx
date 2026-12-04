import { fireEvent, screen } from '@testing-library/react-native';
import { computeInsights, monthRange } from '@/application/analytics/insights';
import { planCycle } from '@/application/pay-cycle';
import { AssistantSheet } from '@/presentation/components/AssistantSheet';
import { PlanExplainSheet } from '@/presentation/components/PlanExplainSheet';
import { renderWith } from './harness';
import { sampleSettings, sampleWorld } from './fixtures';

const noop = () => {};
function world(hide = false) {
  const settings = sampleSettings({ hideAmounts: hide });
  const w = sampleWorld();
  const now = new Date();
  const plan = planCycle(w.transactions, { buckets: settings.buckets, base: settings.budgetBase, period: settings.budgetPeriod, balance: 5_000_000, bills: settings.bills, equbs: settings.equbs, goals: settings.goals, goalDeposits: settings.goalDeposits });
  const insights = computeInsights(w.transactions, monthRange(now), settings.buckets, now, settings.budgetBase, settings.savingsFromSalaryOnly);
  return { settings, plan, insights };
}

describe('Ask BirrPulse', () => {
  it('lists questions, reveals more, opens an answer and goes back', () => {
    const { settings, plan, insights } = world();
    renderWith(<AssistantSheet visible onClose={noop} plan={plan} insights={insights} balance={5_000_000} />, settings);
    expect(screen.getByText('Ask BirrPulse')).toBeTruthy();
    fireEvent.press(screen.getByText('More questions'));
    expect(screen.getByText('Fewer questions')).toBeTruthy();
    fireEvent.press(screen.getByText('Where did my money go?'));
    expect(screen.getByText('All questions')).toBeTruthy();
    expect(screen.getByText(/not professional financial advice/i)).toBeTruthy();
    fireEvent.press(screen.getByText('All questions'));
    expect(screen.getByText('Fewer questions')).toBeTruthy();
  });

  it('can open straight on an answer', () => {
    const { settings, plan, insights } = world();
    renderWith(<AssistantSheet visible onClose={noop} plan={plan} insights={insights} initialQuestion="safe_today" />, settings, 'dark');
    expect(screen.getByText('All questions')).toBeTruthy();
  });
});

describe('How safe to spend is worked out', () => {
  it('shows the sum with amounts', () => {
    const { settings, plan } = world();
    renderWith(<PlanExplainSheet visible onClose={noop} plan={plan} />, settings);
    expect(screen.getByText('Your plan for this period')).toBeTruthy();
    expect(screen.getAllByText(/ETB/).length).toBeGreaterThan(0);
  });

  it('masks amounts when they are hidden', () => {
    const { settings, plan } = world(true);
    renderWith(<PlanExplainSheet visible onClose={noop} plan={plan} />, settings);
    expect(screen.getAllByLabelText('Amount hidden').length).toBeGreaterThan(0);
  });
});
