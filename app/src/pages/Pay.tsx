/**
 * MON-116 — Pay page. One intent, one decision, one button.
 */
import { maxUint256, type Address } from 'viem';
import { PAYGATE_ADDRESS, TUSD8_ADDRESS } from '../chain';
import { ERC20_ABI } from '../lib/abi';
import { useWalletContext } from '../lib/wallet-context';
import { useIntent } from '../hooks/useIntents';
import { usePayGateConfig, usePayGateWrite } from '../hooks/usePayGate';
import { useTUSD8, usePermitSupport } from '../hooks/useTUSD8';
import { useCountdown } from '../hooks/useCountdown';
import { EXPECTED } from '../lib/paygate-interface';
import { applyBps, formatAmount, INTENT_STATUS_COPY } from '../lib/intent';
import { readableError } from '../lib/wallet';
import { publicClient } from '../chain';
import { useState } from 'react';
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
  const permitSupported = usePermitSupport();
  const write = usePayGateWrite(wallet.walletClient, wallet.address);
  const countdown = useCountdown(intent?.expiresAt ?? null);

  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);

  const feeBps = config?.defaultPlatformFeeBps ?? 300;
  const amount = intent?.amount ?? 0n;
  const fee = applyBps(amount, feeBps);

  const needsApproval =
    Boolean(intent) && balances?.allowance != null && balances.allowance < amount && permitSupported !== true;
  const insufficient = Boolean(intent) && balances != null && balances.token < amount;

  async function approve() {
    if (!wallet.walletClient || !wallet.address || !spender) return;
    setApproving(true);
    setApproveError(null);
    try {
      const { request } = await publicClient.simulateContract({
        address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'approve',
        args: [spender, maxUint256], account: wallet.address,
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

  const payable = Boolean(
    intent && intent.status === 'PENDING' && !countdown.expired && wallet.isOnAevum && !insufficient && available,
  );

  return (
    <div className="stack">
      <div>
        <span className="label">Payment request</span>
        <h1 className="display-sm" style={{ marginTop: 'var(--s-1)' }}>Confirm and pay</h1>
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
              <StatusChip status={intent.status} />
            </div>

            <p className="muted" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>
              {INTENT_STATUS_COPY[intent.status]}
            </p>

            <DataList
              rows={[
                { label: 'Paid to', value: <AddressLink address={intent.merchant} chars={[10, 8]} /> },
                { label: `Platform fee ${(feeBps / 100).toFixed(2)}%`, value: formatAmount(fee) },
                { label: 'Merchant receives', value: formatAmount(intent.amount - fee) },
                {
                  label: intent.status === 'PENDING' ? 'Expires in' : 'Expiry',
                  value: (
                    <span
                      className="clock"
                      style={countdown.seconds > 0 && countdown.seconds < 60 ? { color: 'var(--danger)' } : undefined}
                    >
                      {countdown.text}
                    </span>
                  ),
                },
                { label: 'Your balance', value: balances ? `${formatAmount(balances.token)} tUSD8` : '—' },
                { label: 'Total', value: `${formatAmount(intent.amount)} tUSD8`, total: true },
              ]}
            />

            {insufficient && <Banner tone="error">Not enough tUSD8 in this account.</Banner>}
            {approveError && <Banner tone="error">{approveError}</Banner>}
            {write.error && <Banner tone="error">{write.error}</Banner>}
            {write.hash && <Banner>Submitted — <TxLink hash={write.hash} /></Banner>}

            {permitSupported && (
              <Banner tone="violet">
                <span>
                  tUSD8 supports <code>EIP-2612</code>, so paying is a single signature — no separate approval
                  transaction.
                </span>
              </Banner>
            )}

            {!wallet.address ? (
              <WalletBar />
            ) : needsApproval ? (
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
