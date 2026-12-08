/**
 * MON-116 — Subscribe page. Reads a plan from Subscriptions.sol, approves the
 * collector if needed, subscribes, shows the next due date, and cancels on
 * chain.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Address, Hex } from 'viem';
import {
  explorerTxUrl, publicClient, SUBSCRIPTIONS_ADDRESS, TUSD8_ADDRESS,
} from '../chain';
import { ERC20_ABI, SUBSCRIPTIONS_ABI } from '../lib/abi';
import { useWalletContext } from '../lib/wallet-context';
import { useTUSD8 } from '../hooks/useTUSD8';
import { formatAmount } from '../lib/intent';
import { readableError } from '../lib/wallet';
import { AddressLink, Amount, Banner, Button, Card, DataList } from '../components/ui';
import { WalletBar } from '../components/WalletBar';

const DEMO_PLAN_ID = (import.meta.env.VITE_DEMO_PLAN_ID || '') as string;
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const STATUS = ['Active', 'Cancelled', 'Lapsed'] as const;
/** How many charges one approval covers. Each pull spends one of them. */
const APPROVE_CHARGES = 12n;

type Plan = {
  id: Hex; merchant: Address; token: Address; amount: bigint; interval: bigint;
  maxFailures: number; feeBps: number; active: boolean;
};
type Sub = {
  id: Hex; planId: Hex; subscriber: Address; createdAt: bigint; nextDue: bigint;
  failures: number; status: number;
};
type Action = 'approve' | 'subscribe' | 'cancel' | 'revoke';

function cadence(seconds: number): string {
  if (seconds < 120) return `every ${seconds} seconds`;
  if (seconds < 3600) return `every ${Math.round(seconds / 60)} minutes`;
  if (seconds < 86_400) return `every ${Math.round(seconds / 3600)} hours`;
  return `every ${Math.round(seconds / 86_400)} days`;
}

/** A route param that is a bytes32 wins; anything else falls back to the demo plan. */
function resolvePlanId(param: string): Hex | null {
  if (BYTES32.test(param)) return param as Hex;
  if (BYTES32.test(DEMO_PLAN_ID)) return DEMO_PLAN_ID as Hex;
  return null;
}

export function Subscribe({ planId: param }: { planId: string }) {
  const wallet = useWalletContext();
  const collector = (SUBSCRIPTIONS_ADDRESS || null) as Address | null;
  const planId = resolvePlanId(param);
  const { data: balances, refresh: refreshBalances } = useTUSD8(wallet.address, collector);

  const [plan, setPlan] = useState<Plan | null>(null);
  const [sub, setSub] = useState<Sub | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<{ action: Action; hash: Hex } | null>(null);

  const load = useCallback(async () => {
    if (!collector || !planId) return;
    try {
      const p = await publicClient.readContract({
        address: collector, abi: SUBSCRIPTIONS_ABI, functionName: 'getPlan', args: [planId],
      }) as unknown as Plan;
      setPlan(p);
      setLoadError(null);

      if (!wallet.address) { setSub(null); return; }
      const ids = await publicClient.readContract({
        address: collector, abi: SUBSCRIPTIONS_ABI, functionName: 'subscriptionsOf', args: [wallet.address],
      }) as readonly Hex[];
      const records = await Promise.all(ids.map((id) => publicClient.readContract({
        address: collector, abi: SUBSCRIPTIONS_ABI, functionName: 'getSubscription', args: [id],
      }) as unknown as Promise<Sub>));
      const mine = records.filter((r) => r.planId.toLowerCase() === planId.toLowerCase());
      setSub(mine.find((r) => r.status === 0) ?? mine[mine.length - 1] ?? null);
    } catch (e) {
      setLoadError(readableError(e));
    }
  }, [collector, planId, wallet.address]);

  useEffect(() => { void load(); }, [load]);

  async function send(action: Action, call: {
    address: Address; abi: typeof ERC20_ABI | typeof SUBSCRIPTIONS_ABI; functionName: string; args: readonly unknown[];
  }) {
    if (!wallet.walletClient || !wallet.address) return false;
    setBusy(action);
    setError(null);
    try {
      // The two ABIs make the generic call untypeable; simulation still checks it at runtime.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { request } = await publicClient.simulateContract({ ...(call as any), account: wallet.address });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hash = await wallet.walletClient.writeContract(request as any);
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTx({ action, hash });
      await Promise.all([load(), refreshBalances()]);
      return true;
    } catch (e) {
      setError(readableError(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function subscribe() {
    if (!collector || !plan || !planId) return;
    if ((balances?.allowance ?? 0n) < plan.amount) {
      const ok = await send('approve', {
        address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'approve',
        args: [collector, plan.amount * APPROVE_CHARGES],
      });
      if (!ok) return;
    }
    await send('subscribe', {
      address: collector, abi: SUBSCRIPTIONS_ABI, functionName: 'subscribe', args: [planId],
    });
  }

  async function cancel() {
    if (!collector || !sub) return;
    const ok = await send('cancel', {
      address: collector, abi: SUBSCRIPTIONS_ABI, functionName: 'cancel', args: [sub.id],
    });
    // Zero the approval too, so nothing can be pulled even in principle.
    if (ok && (balances?.allowance ?? 0n) > 0n) {
      await send('revoke', {
        address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'approve', args: [collector, 0n],
      });
    }
  }

  const header = (
    <div>
      <span className="label">Recurring payment</span>
      <h1 className="display-sm" style={{ marginTop: 'var(--s-1)' }}>Subscribe</h1>
    </div>
  );

  if (!collector) {
    return <div className="stack">{header}<Banner tone="amber">The subscriptions contract is not deployed yet. Set VITE_SUBSCRIPTIONS_ADDRESS.</Banner></div>;
  }
  if (!planId) {
    return <div className="stack">{header}<Banner tone="amber">No plan selected. Open /subscribe/&lt;planId&gt; or set VITE_DEMO_PLAN_ID.</Banner></div>;
  }
  if (loadError) {
    return <div className="stack">{header}<Banner tone="error">Could not load this plan: {loadError}</Banner></div>;
  }
  if (!plan) {
    return <div className="stack">{header}<p className="muted">Loading plan…</p></div>;
  }

  const every = cadence(Number(plan.interval));
  const amount = formatAmount(plan.amount);
  const isActive = sub?.status === 0;
  const short = balances != null && balances.token < plan.amount;
  const done: Record<Action, string> = {
    approve: 'Approved.', subscribe: 'Subscribed.', cancel: 'Cancelled.', revoke: 'Approval set to zero.',
  };

  return (
    <div className="stack">
      {header}
      <Card>
        <div className="stack">
          <div>
            <span className="label">Plan</span>
            <Amount value={amount} rule />
            <p className="muted" style={{ margin: 'var(--s-3) 0 0', fontSize: 'var(--fs-sm)' }}>
              {amount} tUSD8 {every}. The first charge is taken when you subscribe.
            </p>
          </div>

          <DataList
            rows={[
              { label: 'Charged', value: <span>{amount} tUSD8 <span className="clock">{every}</span></span> },
              { label: 'Merchant', value: <AddressLink address={plan.merchant} /> },
              { label: 'Collector', value: <AddressLink address={collector} /> },
              { label: 'Plan', value: plan.active ? 'open' : 'closed to new subscribers' },
              { label: 'On a failed charge', value: `Retried; lapses after ${plan.maxFailures} failures` },
              { label: 'Your balance', value: balances ? `${formatAmount(balances.token)} tUSD8` : '—' },
              { label: 'Approved for collector', value: balances ? `${formatAmount(balances.allowance ?? 0n)} tUSD8` : '—' },
              {
                label: 'Subscription',
                value: sub ? (STATUS[sub.status] ?? 'Unknown') : <span className="subtle">not subscribed</span>,
              },
              {
                label: 'Next charge',
                value: isActive && sub
                  ? <span className="clock">{new Date(Number(sub.nextDue) * 1000).toLocaleString()}</span>
                  : <span className="subtle">—</span>,
              },
            ]}
          />

          <Banner tone="amber">
            Subscribing approves the collector for up to {APPROVE_CHARGES.toString()} charges and takes the first one now.
            It can take at most {amount} tUSD8 per period, and you can cancel at any time.
          </Banner>

          {error && <Banner tone="error">{error}</Banner>}
          {lastTx && (
            <Banner>
              {done[lastTx.action]}{' '}
              <a href={explorerTxUrl(lastTx.hash)} target="_blank" rel="noreferrer">View transaction</a>
            </Banner>
          )}
          {short && !isActive && (
            <Banner tone="amber">Your tUSD8 balance is below one charge. Top up from the faucet first.</Banner>
          )}

          {!wallet.address ? (
            <WalletBar />
          ) : isActive ? (
            <div className="stack-sm">
              <Button variant="danger" onClick={() => void cancel()} loading={busy !== null}>
                Cancel subscription
              </Button>
              <p className="field-hint" style={{ margin: 0 }}>
                Cancelling marks the subscription cancelled on chain and sets the approval to zero.
              </p>
            </div>
          ) : (
            <Button
              className="btn-lg"
              onClick={() => void subscribe()}
              loading={busy !== null}
              disabled={!wallet.isOnAevum || !plan.active || short}
            >
              {busy === 'approve' ? 'Approving tUSD8' : busy === 'subscribe' ? 'Subscribing' : `Subscribe — ${amount} tUSD8 ${every}`}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
