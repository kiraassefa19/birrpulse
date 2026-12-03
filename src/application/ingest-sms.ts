import { RawSms, Transaction } from '@/domain/transaction';
import { SmsReader, TransactionRepository } from './ports';
import { ParserRegistry } from './parsing/sms-parser';
import { detectInternalTransfers } from './transfers/internal-transfer-detector';

/** Use case: read new SMS, parse, dedupe, flag internal transfers, persist. */
export class IngestSms {
  constructor(
    private readonly reader: SmsReader,
    private readonly parsers: ParserRegistry,
    private readonly repo: TransactionRepository,
  ) {}

  async run(since: Date, now: Date = new Date()): Promise<number> {
    const messages = await this.reader.readSince(since);
    const fresh: Transaction[] = [];

    for (const sms of messages) {
      if (await this.repo.existsBySmsId(sms.id)) continue;
      const parsed = this.parsers.parse(sms);
      if (parsed) fresh.push({ ...parsed, id: toId(sms), isInternal: false });
    }
    if (fresh.length === 0) return 0;

    // Include recent stored history so a late-arriving leg can still pair.
    const windowStart = new Date(Math.min(...fresh.map((t) => t.occurredAt.getTime())) - 60 * 60 * 1000);
    const existing = await this.repo.findBetween(windowStart, now);
    const byId = new Map(existing.map((t) => [t.id, t]));
    for (const t of fresh) byId.set(t.id, t);

    const merged = detectInternalTransfers([...byId.values()]);
    await this.repo.upsertMany(merged);
    return fresh.length;
  }
}

const toId = (sms: RawSms): string => `sms-${sms.id}`;
