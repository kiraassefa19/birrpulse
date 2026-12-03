import { formatEtb } from '@/domain/money';
import { SAVINGS_BUCKET_ID } from '@/domain/budget';
import { PeriodSummary } from './analytics/analytics-service';
import { NotificationLedgerStore, Notifier } from './ports';

export interface BucketAlert {
  /** Unique per cycle, bucket and level so each warning is sent once. */
  id: string;
  level: 80 | 100;
  title: string;
  body: string;
}

/**
 * Warnings for buckets that have used 80% or 100% of their limit this cycle. Only the highest new level per bucket
 * is returned, savings never warns, monthly fixed buckets only warn once over, and buckets without a limit are skipped.
 */
export function bucketAlerts(summary: PeriodSummary, cycleKey: string): BucketAlert[] {
  const alerts: BucketAlert[] = [];
  for (const b of summary.buckets) {
    if (b.id === SAVINGS_BUCKET_ID || b.allocated <= 0) continue;
    const ratio = b.spent / b.allocated;
    if (ratio >= 1) {
      alerts.push({ id: `alert:${cycleKey}:${b.id}:100`, level: 100, title: `${b.label} is over budget`, body: `You've spent ${formatEtb(b.spent)} of ${formatEtb(b.allocated)}.` });
    } else if (ratio >= 0.8 && !b.fixed) {
      // No "80% used" for rent and utilities: paying the bill in full is the plan working.
      alerts.push({ id: `alert:${cycleKey}:${b.id}:80`, level: 80, title: `${b.label}: 80% used`, body: `${formatEtb(b.allocated - b.spent)} left of ${formatEtb(b.allocated)}.` });
    }
  }
  return alerts;
}

/**
 * Sends alerts not sent before. Stays silent until the ledger has been initialised, so a first run never floods.
 * With `silent`, alerts that already apply are recorded without notifying (used on the very first run).
 */
export async function notifyBucketAlerts(
  summary: PeriodSummary,
  cycleKey: string,
  ledger: NotificationLedgerStore,
  notifier: Notifier,
  options: { silent?: boolean } = {},
): Promise<BucketAlert[]> {
  const state = await ledger.load();
  if (!state.initialized) return [];
  const known = new Set(state.ids);
  const fresh = bucketAlerts(summary, cycleKey).filter((a) => !known.has(a.id));
  if (fresh.length === 0) return [];

  if (!options.silent) for (const a of fresh) await notifier.notify({ title: a.title, body: a.body });
  // Remember the lower level too, so crossing 100% later doesn't re-announce 80%.
  const lower = fresh.filter((a) => a.level === 100).map((a) => a.id.replace(/:100$/, ':80'));
  await ledger.save({ ...state, ids: [...state.ids, ...fresh.map((a) => a.id), ...lower].slice(-1000) });
  return options.silent ? [] : fresh;
}
