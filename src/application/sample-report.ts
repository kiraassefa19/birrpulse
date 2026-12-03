import { ProviderConfig, senderMatches } from '@/domain/providers';
import { RawSms } from '@/domain/transaction';
import { buildRegistry } from '@/infrastructure/parsers/registry-factory';

/**
 * Hides long digit runs (account numbers, phone numbers, references) while keeping the shape of the
 * message and ordinary amounts like 10000.00 or 1,250.00. Names stay: remove them yourself if you wish.
 */
export function maskSensitive(body: string): string {
  return body.replace(/\d{5,}(?!\.\d)/g, (run) => '#'.repeat(run.length));
}

/**
 * Builds a shareable text of a bank's recent messages marked as understood or not, unreadable ones first,
 * so wording the parser doesn't handle can be added precisely. Returns null when the sender has no messages.
 */
export function buildSampleReport(provider: ProviderConfig, messages: readonly RawSms[], limit = 12): string | null {
  const mine = messages.filter((m) => senderMatches(m.sender, provider.senders));
  if (mine.length === 0) return null;

  const registry = buildRegistry([{ ...provider, enabled: true }]);
  const rows = mine
    .map((m) => ({ m, ok: registry.parse(m) !== null }))
    .sort((a, b) => Number(a.ok) - Number(b.ok) || b.m.receivedAt.getTime() - a.m.receivedAt.getTime())
    .slice(0, limit);

  const unread = rows.filter((r) => !r.ok).length;
  const lines = rows.map((r, i) => `#${i + 1} [${r.ok ? 'read OK' : 'NOT READ'}] sender=${r.m.sender}\n${maskSensitive(r.m.body).replace(/\s+/g, ' ').trim()}`);
  return `BirrPulse samples for ${provider.label}\n${mine.length} messages found, showing ${rows.length} (${unread} not read)\n\n${lines.join('\n\n')}`;
}
