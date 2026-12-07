/**
 * MON-117 — <PayButton />.
 *
 * The embeddable surface: a merchant drops this on their own page and a payer
 * can settle in tUSD8 without leaving it. Everything it needs is in props, and
 * `.on-paper` scopes the Deep Ink tokens so a host page's own CSS cannot
 * bleed into it and it stays legible on a white background.
 */
import { useState } from 'react';
import { formatAmount } from '../lib/intent';
import { absoluteUrl } from '../lib/router';
import { StatusChip } from './ui';
import type { IntentStatus } from '../lib/intent';

export type PayButtonProps = {
  /** Intent id created by the merchant via createIntent(). */
  intentId: string;
  /** Raw 6-decimal amount, for the label. */
  amount: bigint;
  reference?: string;
  status?: IntentStatus;
  /** Render on a light host page. Default true — most host pages are light. */
  onPaper?: boolean;
  /** Open the hosted pay page instead of handling payment inline. */
  onClick?: () => void;
};

export function PayButton({ intentId, amount, reference, status = 'PENDING', onPaper = true, onClick }: PayButtonProps) {
  const [hover, setHover] = useState(false);
  const href = absoluteUrl(`/pay/${intentId}`);

  return (
    <div className={onPaper ? 'on-paper paybutton' : 'paybutton'}>
      <div className="paybutton-head">
        <span className="label">{reference || 'Payment'}</span>
        <StatusChip status={status} />
      </div>
      <div className="paybutton-amount num">
        {formatAmount(amount)} <span className="paybutton-unit">tUSD8</span>
      </div>
      <a
        className="btn btn-primary btn-lg"
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={onClick}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        {hover ? 'Opens PayGate' : 'Pay with tUSD8'}
      </a>
      <p className="paybutton-foot">
        Settled on QDay Aevum. The merchant never holds your keys.
      </p>
    </div>
  );
}
