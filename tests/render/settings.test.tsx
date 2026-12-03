import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Alert, Share } from 'react-native';
import { createBackup } from '@/application/backup';
import { EMPTY_RULES } from '@/application/categorization';
import { EMPTY_PAYBACK_RULES } from '@/application/paybacks';
import { AppSettings } from '@/application/settings';
import { EMPTY_TRANSFER_RULES } from '@/application/transfer-rules';
import { SettingsScreen } from '@/presentation/screens/SettingsScreen';
import { renderWith } from './harness';
import { sampleSettings, sampleWorld } from './fixtures';

const PAGES = ['Profile', 'My accounts', 'Banks & wallets', 'Salary & budget', 'Income types', 'Monthly commitments', 'Bills & rent', 'Equb', 'Goals & yearly costs', 'Debts & loans', 'Budget buckets', 'Alerts', 'Appearance & privacy', 'Home layout', 'Widgets', 'Data & sync', 'About & privacy'];

/** Settings as the app holds them: a change on a page is saved and the page draws the new value. */
function World({ initial, onSaved, onRestore }: { initial: AppSettings; onSaved?: (s: AppSettings) => void; onRestore?: jest.Mock }) {
  const w = sampleWorld(initial);
  const [settings, setSettings] = useState(initial);
  return (
    <SettingsScreen
      settings={settings}
      onChange={(s) => { setSettings(s); onSaved?.(s); }}
      isDemo={false}
      transactions={w.transactions}
      messages={w.messages}
      accountSummaries={w.accounts}
      diagnostics={w.diagnostics}
      history={{ count: w.messages.length }}
      monthBudgetBase={3_000_000}
      balance={5_000_000}
      syncing={false}
      onSync={() => {}}
      onSyncRange={async () => ({ found: 0, added: 0 })}
      onDiscover={async () => []}
      onCollectSamples={async () => null}
      onExport={() => {}}
      onClearHistory={() => {}}
      onRefreshWidgets={async () => true}
      onTestAlert={async () => true}
      onBackup={(includeMessages) => createBackup({ settings, bucketRules: EMPTY_RULES, transferRules: EMPTY_TRANSFER_RULES, paybackRules: EMPTY_PAYBACK_RULES, messages: includeMessages ? w.messages : [] })}
      onRestore={onRestore ?? (async () => {})}
    />
  );
}

const open = (title: string, initial = sampleSettings(), extra: { onSaved?: (s: AppSettings) => void; onRestore?: jest.Mock } = {}) => {
  renderWith(<World initial={initial} {...extra} />, initial);
  fireEvent.press(screen.getByText(title));
};

describe('every settings page draws with realistic data', () => {
  it.each(PAGES)('%s', (title) => {
    open(title);
    expect(screen.getAllByText(title).length).toBeGreaterThan(0);
  });

  it('draws every page with amounts hidden and in the dark theme too', () => {
    for (const title of PAGES) {
      const initial = sampleSettings({ hideAmounts: true });
      const { unmount } = renderWith(<World initial={initial} />, initial, 'dark');
      fireEvent.press(screen.getByText(title));
      unmount();
    }
  });
});

describe('goals', () => {
  it('adds a saving goal from the form and keeps it', () => {
    const onSaved = jest.fn();
    open('Goals & yearly costs', sampleSettings({ goals: [], goalDeposits: [] }), { onSaved });
    fireEvent.press(screen.getByText('Add goal'));
    fireEvent.changeText(screen.getByPlaceholderText('e.g. New phone'), 'Laptop');
    fireEvent.changeText(screen.getByPlaceholderText('e.g. 15000'), '15000');
    fireEvent.press(screen.getByText('Save goal'));
    const saved = onSaved.mock.calls[onSaved.mock.calls.length - 1]![0] as AppSettings;
    expect(saved.goals).toEqual([expect.objectContaining({ name: 'Laptop', kind: 'GOAL', target: 1_500_000 })]);
    expect(screen.getAllByText(/Laptop/).length).toBeGreaterThan(0);
  });

  it('puts this month\'s share aside with one tap, then takes it back with Undo', () => {
    const onSaved = jest.fn();
    open('Goals & yearly costs', sampleSettings(), { onSaved });
    fireEvent.press(screen.getAllByRole('button', { name: /^Put aside/ })[0]!);
    expect((onSaved.mock.calls[0]![0] as AppSettings).goalDeposits.length).toBe(2);
    fireEvent.press(screen.getAllByText('Undo')[0]!);
    expect((onSaved.mock.calls[1]![0] as AppSettings).goalDeposits.length).toBe(1);
  });
});

describe('backup and restore', () => {
  it('shares the backup text', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    open('Data & sync');
    await act(async () => { fireEvent.press(screen.getByText('Save a backup')); });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('"app":"birrpulse"') }));
    share.mockRestore();
  });

  it('refuses text that is not a backup, and restores a real one only after a second confirmation', async () => {
    const onRestore = jest.fn(async () => {});
    open('Data & sync', sampleSettings(), { onRestore });
    fireEvent.press(screen.getAllByText('Restore from a backup')[0]!);
    fireEvent.changeText(screen.getByPlaceholderText('Paste the whole backup here'), 'hello there');
    expect(screen.getByText(/not a BirrPulse backup/)).toBeTruthy();
    const good = createBackup({ settings: sampleSettings({ fullName: 'Restored Person' }), bucketRules: EMPTY_RULES, transferRules: EMPTY_TRANSFER_RULES, paybackRules: EMPTY_PAYBACK_RULES });
    fireEvent.changeText(screen.getByPlaceholderText('Paste the whole backup here'), good);
    fireEvent.press(screen.getByText('Restore this backup'));
    expect(onRestore).not.toHaveBeenCalled(); // not yet: it asks first
    await act(async () => { fireEvent.press(screen.getByText('Yes, replace my data')); });
    expect(onRestore).toHaveBeenCalledWith(expect.objectContaining({ settings: expect.objectContaining({ fullName: 'Restored Person' }) }));
  });
});

describe('alerts and appearance', () => {
  it('turns large-payment alerts off and back on', () => {
    const onSaved = jest.fn();
    open('Alerts', sampleSettings(), { onSaved });
    for (const el of screen.getAllByLabelText('Large payments')) fireEvent(el, 'valueChange', false);
    expect((onSaved.mock.calls[onSaved.mock.calls.length - 1]![0] as AppSettings).largePayment).toBe(0);
  });

  it('switches the calendar to Ethiopian', () => {
    const onSaved = jest.fn();
    open('Appearance & privacy', sampleSettings(), { onSaved });
    fireEvent.press(screen.getAllByText('Ethiopian')[0]!);
    expect((onSaved.mock.calls[onSaved.mock.calls.length - 1]![0] as AppSettings).calendar).toBe('ETHIOPIAN');
  });
});

describe('equb, debts and bills', () => {
  it('marks a round of a cash equb as missed', () => {
    const onSaved = jest.fn();
    open('Equb', sampleSettings(), { onSaved });
    fireEvent.press(screen.getAllByText('Market equb')[0]!);
    fireEvent.press(screen.getAllByText('I missed this one')[0]!);
    const saved = onSaved.mock.calls[onSaved.mock.calls.length - 1]![0] as AppSettings;
    expect(saved.equbMissed.some((k) => k.startsWith('eq2:'))).toBe(true);
  });

  it('shows who is owed and when, and settles a debt in cash after a confirmation', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const onSaved = jest.fn();
    open('Debts & loans', sampleSettings(), { onSaved });
    expect(screen.getAllByText(/Kebede Lender/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Due tomorrow/).length).toBeGreaterThan(0);
    fireEvent.press(screen.getAllByText('Settled in cash')[0]!);
    const buttons = alert.mock.calls[0]![2] as Array<{ text: string; onPress?: () => void }>;
    expect(onSaved).not.toHaveBeenCalled();
    act(() => buttons.find((b) => b.onPress && b.text !== 'Cancel')!.onPress!());
    expect((onSaved.mock.calls[0]![0] as AppSettings).debtNotes['OWE:kebede lender']).toMatchObject({ settled: true });
    alert.mockRestore();
  });

  it('shows what a varying bill usually comes to', () => {
    open('Bills & rent');
    expect(screen.getAllByText(/Usually about/).length).toBeGreaterThan(0);
  });

  it('lists the fixed costs and opens the page that manages one', () => {
    open('Monthly commitments');
    expect(screen.getAllByText(/set aside/i).length).toBeGreaterThan(0);
    fireEvent.press(screen.getAllByText(/School fees/)[0]!);
    expect(screen.getAllByText(/Goals & yearly costs/).length).toBeGreaterThan(0);
  });
});
