import { ParsedTransaction, RawSms } from '@/domain/transaction';
import { findDate } from '@/infrastructure/parsers/shared';
import { SenderModel } from './learn';
import { moneySlots } from './slots';
import { matchShape, shapeOf } from './skeleton';

const MASKED = /[\dXx*]*[*Xx]{2,}[\dXx*]*/;
const REFERENCE = /\b(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{8,}\b|\b\d{9,}\b/;

/** Reads a message with what was learned about its template. Returns null for messages the sender's model does not cover. */
export function parseWithModel(model: SenderModel, provider: string, sms: RawSms): ParsedTransaction | null {
  const fixed = new Set(model.fixed);
  const shape = shapeOf(sms.body, fixed);
  // Exact template first; otherwise a template with name slots that this message fits (a very common payee).
  const cluster = model.clusters.find((c) => c.key === shape.key) ?? model.clusters.find((c) => c.key.split(' ').includes('w') && matchShape(c.key.split(' '), shape.raw) !== null);
  if (!cluster) return null;

  const slots = moneySlots(sms.body);
  const need = Math.max(cluster.amountSlot, cluster.balanceSlot, ...cluster.feeSlots) + 1;
  if (slots.length < need) return null;

  const amount = slots[cluster.amountSlot]!.value;
  const fee = cluster.feeSlots.reduce((sum, i) => sum + slots[i]!.value, 0);
  if (amount <= 0) return null;

  // The name: the first name slot of the template that follows the learned anchor word.
  let counterparty: string | undefined;
  for (const span of matchShape(cluster.key.split(' '), shape.raw) ?? []) {
    const anchor = span.from > 0 ? shape.tokens[span.from - 1]!.text.toLowerCase() : '';
    if (cluster.nameAnchor === undefined || anchor === cluster.nameAnchor) {
      counterparty = shape.tokens.slice(span.from, span.to + 1).map((t) => t.text).join(' ');
      break;
    }
  }

  const masked = MASKED.exec(sms.body)?.[0];
  return {
    provider,
    direction: cluster.direction,
    kind: 'TRANSFER',
    amount,
    fee: fee > 0 ? fee : undefined,
    balanceAfter: cluster.balanceSlot >= 0 ? slots[cluster.balanceSlot]!.value : undefined,
    counterparty,
    reference: REFERENCE.exec(sms.body)?.[0],
    accountHint: masked && (masked.match(/\d/g)?.length ?? 0) >= 3 ? masked : undefined,
    occurredAt: findDate(sms.body, sms.receivedAt),
    sourceSmsId: sms.id,
  };
}
