import { Santim } from '@/domain/money';
import type { EqubStatus } from './equb';

/**
 * What an equb has cost and returned: paid in so far, still to pay to finish, what came back, and what the collector
 * keeps. Over a whole equb a member pays in about what they take out; the difference is the fee, and the money is only
 * ever "ahead" or "behind" the group in between.
 */
export interface EqubSummary {
  contributed: Santim;
  /** Still to pay to finish: every round not yet paid, at the contribution. */
  toPay: Santim;
  /** The pot received, if it has been; the amount that arrived when it was seen, else the pot the member expects. */
  received: Santim;
  /** What the collector keeps: all the contributions over a full equb, less the pot. Zero when there is no fee. */
  fee: Santim;
  /** Received less paid in so far. Negative before the turn, positive after it until the rest is paid. */
  position: Santim;
  /** Rounds paid, as a share of all rounds, 0 to 1. */
  paidShare: number;
}

export function equbSummary(s: EqubStatus): EqubSummary {
  const { equb } = s;
  const received = s.payout.state === 'RECEIVED' ? (s.payout.tx?.amount ?? s.pot) : 0;
  const toPay = s.rounds.filter((r) => r.state !== 'PAID').length * equb.amount;
  return {
    contributed: s.contributed,
    toPay,
    received,
    fee: Math.max(0, equb.amount * equb.members - s.pot),
    position: received - s.contributed,
    paidShare: equb.members > 0 ? s.paidCount / equb.members : 0,
  };
}
