import { AccountSummary } from './accounts';
import { AppSettings } from './settings';

export type SetupTarget = 'banks' | 'profile' | 'accounts' | 'salary' | 'unsorted';

export interface SetupStep {
  id: SetupTarget;
  title: string;
  hint: string;
  done: boolean;
}

/**
 * The few things that make the app useful, in the order that helps most, each with whether it's done.
 * Everything is derived from what the user already has, so nothing needs to be tracked separately.
 */
export function setupSteps(input: {
  messageCount: number;
  settings: AppSettings;
  accounts: readonly AccountSummary[];
  unsortedCount: number;
}): SetupStep[] {
  const { messageCount, settings, accounts, unsortedCount } = input;
  const unnamed = accounts.filter((a) => !a.account).length;
  const hasSalary = settings.salarySenders.length > 0 || settings.accounts.some((a) => a.isSalary);

  return [
    {
      id: 'banks',
      title: 'Bank messages found',
      hint: 'No messages yet. Check your bank sender names in Settings, or sync a longer period.',
      done: messageCount > 0,
    },
    {
      id: 'profile',
      title: 'Tell us your full name',
      hint: 'Banks print your name on transfers. Knowing it lets BirrPulse recognise money you move between your own accounts, even at other banks.',
      done: settings.fullName.trim().split(/\s+/).filter(Boolean).length >= 2,
    },
    {
      id: 'accounts',
      title: 'Add your accounts',
      hint: 'Add your account numbers and call one "Salary account" and another "Savings". Hidden digits like ****2266 are matched for you.',
      done: settings.accounts.length > 0 || unnamed <= 1,
    },
    {
      id: 'salary',
      title: 'Mark your salary',
      hint: 'Tell the app who pays you so it can plan your budget from payday.',
      done: hasSalary,
    },
    {
      id: 'unsorted',
      title: 'Sort your spending',
      hint: `${unsortedCount} payment${unsortedCount === 1 ? ' has' : 's have'} no bucket yet. Tap one to choose.`,
      done: unsortedCount === 0,
    },
  ];
}

export const nextStep = (steps: readonly SetupStep[]): SetupStep | undefined => steps.find((s) => !s.done);
export const progress = (steps: readonly SetupStep[]): { done: number; total: number } => ({ done: steps.filter((s) => s.done).length, total: steps.length });
