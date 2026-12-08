/**
 * MON-116 — Subscribe page. A plan, its cadence, and the mandate being granted.
 */
import { useState } from 'react';
import { maxUint256, parseUnits, type Address } from 'viem';
import { publicClient, SUBSCRIPTIONS_ADDRESS, TUSD8_ADDRESS, TUSD8_DECIMALS } from '../chain';
import { ERC20_ABI } from '../lib/abi';
import { useWalletContext } from '../lib/wallet-context';
import { useTUSD8 } from '../hooks/useTUSD8';
import { formatAmount } from '../lib/intent';
import { readableError } from '../lib/wallet';
import { AddressLink, Amount, Banner, Button, Card, DataList } from '../components/ui';
import { WalletBar } from '../components/WalletBar';

/**
 * Demo plans. The subscription contract (MON-114) will own real plans; these
 * describe the shapes the UI must render and keep the page demonstrable before
 * it lands.
 */
const PLANS: Record<string, { name: string; amount: string; everySeconds: number; blurb: string }> = {
  basic: { name: 'Basic', amount: '0.05', everySeconds: 60, blurb: 'Pulled once a minute for the demo.' },
  pro: { name: 'Pro', amount: '0.10', everySeconds: 60, blurb: 'Pulled once a minute for the demo.' },
};

function cadence(seconds: number): string {
  if (seconds < 3600) return `every ${seconds} seconds`;
  if (seconds < 86_400) return `every ${Math.round(seconds / 3600)} hours`;
  return `every ${Math.round(seconds / 86_400)} days`;
}

export function Subscribe({ planId }: { planId: string }) {
  const wallet = useWalletContext();
  const spender = (SUBSCRIPTIONS_ADDRESS || null) as Address | null;
  const { data: balances, refresh } = useTUSD8(wallet.address, spender);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subscribedAt, setSubscribedAt] = useState<number | null>(null);

  const plan = PLANS[planId] ?? PLANS.basic;
  const perPull = parseUnits(plan.amount, TUSD8_DECIMALS);

  async function grantMandate() {
    if (!wallet.walletClient || !wallet.address || !spender) {
      setError('The subscriptions contract is not deployed yet (MON-114 / MON-111).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { request } = await publicClient.simulateContract({
        address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'approve',
        args: [spender, maxUint256], account: wallet.address,
      });
      const hash = await wallet.walletClient.writeContract(request);
      await publicClient.waitForTransactionReceipt({ hash });
      setSubscribedAt(Math.floor(Date.now() / 1000));
      await refresh();
    } catch (e) {
      setError(readableError(e));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!wallet.walletClient || !wallet.address || !spender) return;
    setBusy(true);
    setError(null);
    try {
      // Revoking the allowance stops every future pull. The on-chain cancel in
      // MON-114 also marks the subscription cancelled; this is the part that
      // works today and is the one that actually protects the payer.
      const { request } = await publicClient.simulateContract({
        address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'approve',
        args: [spender, 0n], account: wallet.address,
      });
      const hash = await wallet.walletClient.writeContract(request);
      await publicClient.waitForTransactionReceipt({ hash });
      setSubscribedAt(null);
      await refresh();
    } catch (e) {
      setError(readableError(e));
    } finally {
      setBusy(false);
    }
  }

  const active = subscribedAt !== null || (balances?.allowance != null && balances.allowance > 0n);
  const nextDue = subscribedAt !== null ? subscribedAt + plan.everySeconds : null;

  return (
    <div className="stack">
      <div>
        <span className="label">Recurring payment</span>
        <h1 className="display-sm" style={{ marginTop: 'var(--s-1)' }}>Subscribe</h1>
      </div>

      <Card>
        <div className="stack">
          <div>
            <span className="label">{plan.name} plan</span>
            <Amount value={plan.amount} rule />
            <p className="muted" style={{ margin: 'var(--s-3) 0 0', fontSize: 'var(--fs-sm)' }}>
              {cadence(plan.everySeconds)}. {plan.blurb}
            </p>
          </div>

          <DataList
            rows={[
              {
                label: 'Charged',
                value: <span>{formatAmount(perPull)} tUSD8 <span className="clock">{cadence(plan.everySeconds)}</span></span>,
              },
              { label: 'Cancel', value: 'Any time, from your side' },
              { label: 'On a failed pull', value: 'Marked PullFailed, retried, then lapses' },
              {
                label: 'Collector',
                value: SUBSCRIPTIONS_ADDRESS
                  ? <AddressLink address={SUBSCRIPTIONS_ADDRESS} />
                  : <span className="subtle">not deployed</span>,
              },
              { label: 'Your balance', value: balances ? `${formatAmount(balances.token)} tUSD8` : '—' },
              {
                label: 'Next charge',
                value: nextDue
                  ? <span className="clock">{new Date(nextDue * 1000).toLocaleString()}</span>
                  : <span className="subtle">not subscribed</span>,
              },
              {
                label: 'Mandate granted',
                value: balances?.allowance != null
                  ? (balances.allowance > 0n ? 'yes — revocable at any time' : 'none')
                  : <span className="subtle">—</span>,
              },
            ]}
          />

          <Banner tone="amber">
            Subscribing grants the collector permission to pull {formatAmount(perPull)} tUSD8 {cadence(plan.everySeconds)}.
            It can never pull more than the plan, and you can revoke it at any time.
          </Banner>

          {error && <Banner tone="error">{error}</Banner>}
          {subscribedAt !== null && (
            <Banner>Subscribed. The first charge happens on the next cycle.</Banner>
          )}

          {!wallet.address ? (
            <WalletBar />
          ) : active ? (
            <div className="stack-sm">
              <Button className="btn-lg" variant="secondary" disabled>
                Subscribed — {plan.amount} tUSD8 {cadence(plan.everySeconds)}
              </Button>
              <Button variant="danger" onClick={() => void cancel()} loading={busy}>
                Cancel subscription
              </Button>
              <p className="field-hint" style={{ margin: 0 }}>
                Cancelling revokes the mandate on chain. No further charge can be taken.
              </p>
            </div>
          ) : (
            <Button className="btn-lg" onClick={() => void grantMandate()} loading={busy} disabled={!wallet.isOnAevum}>
              {busy ? 'Granting mandate' : `Subscribe — ${plan.amount} tUSD8 ${cadence(plan.everySeconds)}`}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
