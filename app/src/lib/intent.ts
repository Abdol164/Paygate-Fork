/**
 * Payment-intent lifecycle, shared by the dashboard (MON-113), the pay and
 * subscribe pages (MON-116) and <PayButton /> (MON-117).
 *
 * The numeric values mirror the `Status` enum that PayGate.sol gains in
 * MON-105. Until that lands, `intentStatusFromChain` is the single place that
 * needs revisiting — nothing else reads raw enum values.
 */
export const INTENT_STATUS = ['PENDING', 'PAID', 'FINALIZED', 'REFUNDED', 'EXPIRED', 'CANCELLED'] as const;
export type IntentStatus = (typeof INTENT_STATUS)[number];

export function intentStatusFromChain(value: number | bigint): IntentStatus {
  return INTENT_STATUS[Number(value)] ?? 'PENDING';
}

export const INTENT_STATUS_COPY: Record<IntentStatus, string> = {
  PENDING: 'Awaiting payment',
  PAID: 'Paid — inside the refund window',
  FINALIZED: 'Settled and split',
  REFUNDED: 'Refunded to the payer',
  EXPIRED: 'Expired before payment',
  CANCELLED: 'Cancelled by the merchant',
};

/** Format a 6-decimal tUSD8 amount for display without scientific notation. */
export function formatAmount(raw: bigint, decimals = 6, maxFractionDigits = 6): string {
  const negative = raw < 0n;
  const abs = negative ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const fraction = (abs % base).toString().padStart(decimals, '0').slice(0, maxFractionDigits).replace(/0+$/, '');
  const text = fraction ? `${whole}.${fraction}` : whole.toString();
  return negative ? `-${text}` : text;
}

/** Basis points applied to an amount, truncating the way Solidity does. */
export function applyBps(amount: bigint, bps: number | bigint): bigint {
  return (amount * BigInt(bps)) / 10_000n;
}
