/**
 * Split recipients in basis points. The contract caps recipients at 5
 * (MAX_RECIPIENTS) and the total must come to 10 000 bps exactly, so the
 * editor enforces both here rather than letting the transaction revert.
 */
import type { Address } from 'viem';
import { isAddress } from 'viem';
import { applyBps, formatAmount } from '../lib/intent';
import { Button } from './ui';

export type SplitRow = { address: string; bps: string };

export const BPS_TOTAL = 10_000;

export function splitTotal(rows: SplitRow[]): number {
  return rows.reduce((sum, row) => sum + (Number(row.bps) || 0), 0);
}

export function splitError(rows: SplitRow[], max: number): string | null {
  if (rows.length === 0) return null;
  if (rows.length > max) return `At most ${max} recipients`;
  if (rows.some((r) => r.address && !isAddress(r.address))) return 'One recipient is not a valid address';
  if (rows.some((r) => !r.address)) return 'Every recipient needs an address';
  const total = splitTotal(rows);
  if (total !== BPS_TOTAL) return `Shares total ${(total / 100).toFixed(2)}% — must be exactly 100%`;
  return null;
}

export function toSplitArgs(rows: SplitRow[]): { recipients: Address[]; bps: number[] } {
  return {
    recipients: rows.map((r) => r.address as Address),
    bps: rows.map((r) => Number(r.bps) || 0),
  };
}

export function SplitEditor({ rows, onChange, max, amount }: {
  rows: SplitRow[];
  onChange: (rows: SplitRow[]) => void;
  max: number;
  amount: bigint;
}) {
  const total = splitTotal(rows);
  const remaining = BPS_TOTAL - total;

  const update = (i: number, patch: Partial<SplitRow>) =>
    onChange(rows.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));

  return (
    <div className="field">
      <span className="label">
        <span>Split settlement</span>
        <span className={rows.length === 0 || remaining === 0 ? 'muted' : 'field-error'}>
          {rows.length === 0 ? 'all to the merchant' : `${(total / 100).toFixed(2)}% allocated`}
        </span>
      </span>

      {rows.map((row, i) => (
        <div className="row" key={i} style={{ flexWrap: 'nowrap', gap: 'var(--s-2)' }}>
          <input
            className="input"
            placeholder="0x…"
            value={row.address}
            onChange={(e) => update(i, { address: e.target.value })}
            aria-label={`Recipient ${i + 1} address`}
            aria-invalid={row.address && !isAddress(row.address) ? 'true' : undefined}
          />
          <input
            className="input"
            style={{ width: 92, flex: 'none' }}
            inputMode="numeric"
            placeholder="bps"
            value={row.bps}
            onChange={(e) => update(i, { bps: e.target.value.replace(/[^0-9]/g, '') })}
            aria-label={`Recipient ${i + 1} basis points`}
          />
          <span className="addr subtle" style={{ width: 86, flex: 'none', textAlign: 'right' }}>
            {formatAmount(applyBps(amount, Number(row.bps) || 0))}
          </span>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
            aria-label={`Remove recipient ${i + 1}`}
          >
            ×
          </Button>
        </div>
      ))}

      <div className="row">
        <Button
          variant="secondary"
          size="sm"
          type="button"
          disabled={rows.length >= max}
          onClick={() => onChange([...rows, { address: '', bps: String(Math.max(remaining, 0)) }])}
        >
          Add recipient
        </Button>
        {rows.length > 0 && remaining !== 0 && (
          <span className="field-hint">{remaining > 0 ? `${(remaining / 100).toFixed(2)}% unallocated` : 'over 100%'}</span>
        )}
      </div>
    </div>
  );
}
