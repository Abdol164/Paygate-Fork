/**
 * MON-116 — Pay page. One intent, one decision, one button.
 */
import type { Address } from 'viem';
import { PAYGATE_ADDRESS, TUSD8_ADDRESS } from '../chain';
import { ERC20_ABI } from '../lib/abi';
import { useWalletContext } from '../lib/wallet-context';
import { useIntent } from '../hooks/useIntents';
import { usePayGateConfig, usePayGateWrite } from '../hooks/usePayGate';
import { useTUSD8 } from '../hooks/useTUSD8';
import { useCountdown } from '../hooks/useCountdown';
import { EXPECTED } from '../lib/paygate-interface';
import { applyBps, formatAmount, INTENT_STATUS_COPY } from '../lib/intent';
import { readableError } from '../lib/wallet';
import { publicClient } from '../chain';
import { useEffect, useState } from 'react';
import { PAYGATE_ABI } from '../lib/abi';
import {
  AddressLink, Amount, Banner, Button, Card, DataList, StatusChip, TxLink,
} from '../components/ui';
import { ContractNotice } from '../components/ContractNotice';
import { WalletBar } from '../components/WalletBar';

export function Pay({ id }: { id: string }) {
  const wallet = useWalletContext();
  const { config } = usePayGateConfig();
  const { intent, loading, refresh, available } = useIntent(id);
  const spender = (PAYGATE_ADDRESS || null) as Address | null;
  const { data: balances, refresh: refreshBalances } = useTUSD8(wallet.address, spender);
  const write = usePayGateWrite(wallet.walletClient, wallet.address);
  const countdown = useCountdown(intent?.expiresAt ?? null);

  const [splits, setSplits] = useState<{ recipient: Address; bps: number }[]>([]);
  useEffect(() => {
    if (!PAYGATE_ADDRESS || !/^0x[0-9a-fA-F]{64}$/.test(id)) return;
    publicClient.readContract({
      address: PAYGATE_ADDRESS as Address, abi: PAYGATE_ABI, functionName: 'getIntentSplits', args: [id as `0x${string}`],
    }).then((rows) => setSplits((rows as readonly { recipient: Address; bps: number }[]).map((r) => ({ recipient: r.recipient, bps: Number(r.bps) }))))
      .catch(() => setSplits([]));
  }, [id]);

  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);

  const feeBps = config?.defaultPlatformFeeBps ?? 300;
  const amount = intent?.amount ?? 0n;
  const fee = applyBps(amount, feeBps);

  // PayGate pulls with transferFrom, so the payer approves first. Exactly this
  // amount: the approval cannot be reused for anything larger.
  const needsApproval = Boolean(intent) && balances?.allowance != null && balances.allowance < amount;
  // The chain only marks an intent EXPIRED when someone calls expire(); the
  // payer should see it as expired the moment the clock runs out.
  const status = intent && intent.status === 'PENDING' && countdown.expired ? 'EXPIRED' : intent?.status;
  const insufficient = Boolean(intent) && balances != null && balances.token < amount;

  async function approve() {
    if (!wallet.walletClient || !wallet.address || !spender) return;
    setApproving(true);
    setApproveError(null);
    try {
      const { request } = await publicClient.simulateContract({
        address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'approve',
        args: [spender, amount], account: wallet.address,
      });
      const hash = await wallet.walletClient.writeContract(request);
      await publicClient.waitForTransactionReceipt({ hash });
      await refreshBalances();
    } catch (e) {
      setApproveError(readableError(e));
    } finally {
      setApproving(false);
    }
  }

  async function pay() {
    const receipt = await write.write(EXPECTED.pay, [id as `0x${string}`]);
    if (receipt) { void refresh(); void refreshBalances(); }
  }

  async function refund() {
    const receipt = await write.write(EXPECTED.refund, [id as `0x${string}`]);
    if (receipt) { void refresh(); void refreshBalances(); }
  }

  async function settle() {
    const receipt = await write.write(EXPECTED.finalize, [id as `0x${string}`]);
    if (receipt) { void refresh(); void refreshBalances(); }
  }

  // After payment the clock that matters is the refund window, not the expiry.
  const windowEnd = intent && intent.status === 'PAID' ? intent.paidAt + intent.refundWindow : null;
  const windowClock = useCountdown(windowEnd);
  const isPayer = Boolean(wallet.address && intent?.payer && wallet.address.toLowerCase() === intent.payer.toLowerCase());
  const canRefund = intent?.status === 'PAID' && intent.payerRefundable && isPayer && !windowClock.expired;
  const canSettle = intent?.status === 'PAID' && windowClock.expired;

  const payable = Boolean(
    intent && intent.status === 'PENDING' && !countdown.expired && wallet.isOnAevum && !insufficient && available,
  );

  return (
    <div className="stack">
      <div className="pagehead">
        <span className="label">Payment request</span>
        <h1 className="display-sm">Confirm and pay</h1>
      </div>

      <ContractNotice />

      <Card>
        {loading && !intent && <p className="muted">Reading the intent…</p>}

        {!loading && !intent && (
          <div className="stack-sm">
            <h2 className="display-sm">Intent not found</h2>
            <p className="muted" style={{ margin: 0 }}>
              {available
                ? 'No intent with this id exists on chain.'
                : 'Nothing can be read until PayGate is deployed.'}
            </p>
            <p className="addr subtle" style={{ margin: 0, wordBreak: 'break-all' }}>{id}</p>
          </div>
        )}

        {intent && (
          <div className="stack">
            <div className="row-between">
              <div>
                <span className="label">{intent.reference || 'Payment'}</span>
                <Amount value={formatAmount(intent.amount)} rule />
              </div>
              <StatusChip status={status!} />
            </div>

            <p className="muted" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>
              {INTENT_STATUS_COPY[status!]}
            </p>

            <DataList
              rows={[
                { label: 'Paid to', value: <AddressLink address={intent.merchant} chars={[10, 8]} /> },
                { label: `Platform fee ${(feeBps / 100).toFixed(2)}%`, value: formatAmount(fee) },
                ...(splits.length > 1
                  ? splits.map((sp) => ({
                    label: <span>Split {(sp.bps / 100).toFixed(0)}% · <AddressLink address={sp.recipient} /></span>,
                    value: formatAmount(((intent.amount - fee) * BigInt(sp.bps)) / 10_000n),
                  }))
                  : [{ label: 'Merchant receives', value: formatAmount(intent.amount - fee) }]),
                ...(windowEnd ? [{
                  label: 'Refund window',
                  value: <span className="clock">{windowClock.expired ? 'closed — ready to settle' : `${windowClock.text} left`}</span>,
                }] : []),
                ...(intent.payer ? [{ label: 'Paid by', value: <AddressLink address={intent.payer} chars={[10, 8]} /> }] : []),
                ...(intent.status === 'PENDING' ? [{
                  label: intent.status === 'PENDING' ? 'Expires in' : 'Expiry',
                  value: (
                    <span
                      className="clock"
                      style={countdown.seconds > 0 && countdown.seconds < 60 ? { color: 'var(--danger)' } : undefined}
                    >
                      {countdown.text}
                    </span>
                  ),
                }] : []),
                { label: 'Your balance', value: balances ? `${formatAmount(balances.token)} tUSD8` : '—' },
                { label: 'Total', value: `${formatAmount(intent.amount)} tUSD8`, total: true },
              ]}
            />

            {insufficient && <Banner tone="error">Not enough tUSD8 in this account.</Banner>}
            {approveError && <Banner tone="error">{approveError}</Banner>}
            {write.error && <Banner tone="error">{write.error}</Banner>}
            {write.hash && <Banner>Submitted — <TxLink hash={write.hash} /></Banner>}

            {needsApproval && wallet.address && status === 'PENDING' && (
              <Banner tone="violet">
                Two steps: approve exactly {formatAmount(intent.amount)} tUSD8 for PayGate, then pay. The approval
                covers this payment and nothing more.
              </Banner>
            )}

            {canRefund && (
              <div className="stack-sm">
                <Button className="btn-lg" variant="secondary" onClick={() => void refund()} loading={write.pending}>
                  {write.pending ? 'Refunding' : `Refund ${formatAmount(intent.amount)} tUSD8`}
                </Button>
                <p className="field-hint" style={{ margin: 0 }}>
                  Changed your mind? The full amount comes back to you until the window closes.
                </p>
              </div>
            )}
            {canSettle && wallet.address && (
              <Button className="btn-lg" onClick={() => void settle()} loading={write.pending}>
                {write.pending ? 'Settling' : 'Settle — pay out the split'}
              </Button>
            )}

            {status !== 'PENDING' && status !== 'PAID' ? null : !wallet.address ? (
              <WalletBar />
            ) : status === 'PAID' ? null : needsApproval && status === 'PENDING' ? (
              <Button className="btn-lg" onClick={() => void approve()} loading={approving}>
                {approving ? 'Approving' : 'Approve tUSD8'}
              </Button>
            ) : (
              <Button className="btn-lg" onClick={() => void pay()} disabled={!payable} loading={write.pending}>
                {write.pending ? 'Paying' : `Pay ${formatAmount(intent.amount)} tUSD8`}
              </Button>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
