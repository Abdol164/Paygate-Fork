/**
 * MON-127 — Agent budgets. The payer grants an agent a spending mandate on
 * PayGate, watches what is left update as the agent pays, and revokes it.
 * The agent itself runs elsewhere (agent/index.js) with its own key.
 */
import { useCallback, useEffect, useState } from 'react';
import { isAddress, parseUnits, zeroHash, type Address, type Hex } from 'viem';
import { PAYGATE_ADDRESS, publicClient, TUSD8_ADDRESS, TUSD8_DECIMALS, explorerTxUrl } from '../chain';
import { ERC20_ABI, PAYGATE_ABI } from '../lib/abi';
import { useWalletContext } from '../lib/wallet-context';
import { formatAmount } from '../lib/intent';
import { readableError } from '../lib/wallet';
import { AddressLink, Amount, Banner, Button, Card, DataList, Empty, Field } from '../components/ui';
import { WalletBar } from '../components/WalletBar';

const DEFAULT_AGENT = (import.meta.env.VITE_AGENT_ADDRESS || '') as string;
const DEFAULT_MERCHANT = (import.meta.env.VITE_DEMO_MERCHANT_ADDRESS || '') as string;

const PERIODS = [
  { label: '1 hour', seconds: 3600 },
  { label: '1 day', seconds: 86_400 },
];
const LIFETIMES = [
  { label: '1 day', hours: 24 },
  { label: '7 days', hours: 168 },
];

type Mandate = {
  id: Hex; payer: Address; spender: Address; capPerPeriod: bigint; period: bigint;
  createdAt: bigint; expiry: bigint; spentInPeriod: bigint; remainingInPeriod: bigint;
  hasAllowlist: boolean; revoked: boolean; allowedMerchants: readonly Address[];
};
type Payment = { intentId: Hex; merchant: Address; amount: bigint; hash: Hex; mandateId: Hex };

function periodText(seconds: bigint) {
  const s = Number(seconds);
  return s % 86_400 === 0 ? `${s / 86_400} day${s === 86_400 ? '' : 's'}` : s % 3600 === 0 ? `${s / 3600} hour${s === 3600 ? '' : 's'}` : `${s} s`;
}

export function Agent() {
  const wallet = useWalletContext();
  const paygate = (PAYGATE_ADDRESS || null) as Address | null;

  const [agent, setAgent] = useState(DEFAULT_AGENT);
  const [cap, setCap] = useState('0.02');
  const [period, setPeriod] = useState(3600);
  const [hours, setHours] = useState(24);
  const [merchant, setMerchant] = useState(DEFAULT_MERCHANT);

  const [mandates, setMandates] = useState<Mandate[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<{ label: string; hash: Hex } | null>(null);

  const load = useCallback(async () => {
    if (!paygate || !wallet.address) { setMandates([]); return; }
    try {
      const ids = await publicClient.readContract({
        address: paygate, abi: PAYGATE_ABI, functionName: 'mandatesOfPayer', args: [wallet.address],
      }) as readonly Hex[];
      const list = await Promise.all(ids.map((id) => publicClient.readContract({
        address: paygate, abi: PAYGATE_ABI, functionName: 'getMandate', args: [id],
      }) as unknown as Promise<Mandate>));
      setMandates([...list].reverse());

      // Recent payments made under this payer's mandates.
      const head = await publicClient.getBlockNumber();
      const logs = await publicClient.getContractEvents({
        address: paygate, abi: PAYGATE_ABI, eventName: 'MandatePaid',
        args: { payer: wallet.address }, fromBlock: head > 20_000n ? head - 20_000n : 0n,
      });
      setPayments(logs.reverse().slice(0, 8).map((l) => {
        const a = l.args as { mandateId: Hex; intentId: Hex; merchant: Address; amount: bigint };
        return { mandateId: a.mandateId, intentId: a.intentId, merchant: a.merchant, amount: a.amount, hash: l.transactionHash as Hex };
      }));
    } catch (e) {
      setError(readableError(e));
    }
  }, [paygate, wallet.address]);

  // Poll, so the remaining budget visibly drops while the agent pays.
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [load]);

  async function send(label: string, call: { address: Address; abi: unknown; functionName: string; args: readonly unknown[] }) {
    if (!wallet.walletClient || !wallet.address) return false;
    setBusy(label);
    setError(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { request } = await publicClient.simulateContract({ ...(call as any), account: wallet.address });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const hash = await wallet.walletClient.writeContract(request as any);
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTx({ label, hash });
      await load();
      return true;
    } catch (e) {
      setError(readableError(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  let capRaw: bigint | null = null;
  try { capRaw = cap ? parseUnits(cap, TUSD8_DECIMALS) : null; } catch { capRaw = null; }
  const valid = paygate && isAddress(agent) && capRaw && capRaw > 0n && (!merchant || isAddress(merchant));

  async function grant() {
    if (!valid || !paygate || !capRaw || !wallet.address) return;
    const allowance = await publicClient.readContract({
      address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'allowance', args: [wallet.address, paygate],
    }) as bigint;
    if (allowance < capRaw) {
      const ok = await send('Approved', {
        address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'approve', args: [paygate, capRaw],
      });
      if (!ok) return;
    }
    const expiry = BigInt(Math.floor(Date.now() / 1000) + hours * 3600);
    await send('Budget granted', {
      address: paygate, abi: PAYGATE_ABI, functionName: 'grantMandate',
      args: [zeroHash, agent as Address, capRaw, BigInt(period), expiry, merchant ? [merchant as Address] : []],
    });
  }

  async function revoke(id: Hex) {
    if (!paygate) return;
    await send('Revoked', { address: paygate, abi: PAYGATE_ABI, functionName: 'revoke', args: [id] });
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  const live = mandates.filter((m) => !m.revoked && m.expiry > now);
  const ended = mandates.filter((m) => m.revoked || m.expiry <= now);

  return (
    <div className="stack">
      <div className="pagehead">
        <h1 className="display">Agent budgets</h1>
        <p className="lede">
          Give an agent its own key and a budget it cannot exceed. PayGate checks every payment against the cap,
          the expiry and the merchant list, and stops the agent the moment you revoke.
        </p>
      </div>

      {!paygate && <Banner tone="amber">PayGate is not deployed. Set VITE_PAYGATE_ADDRESS.</Banner>}
      {error && <Banner tone="error">{error}</Banner>}
      {lastTx && (
        <Banner>
          {lastTx.label}. <a href={explorerTxUrl(lastTx.hash)} target="_blank" rel="noreferrer">View transaction</a>
        </Banner>
      )}

      <div className="grid-2">
        <Card title="Grant a budget" hint="Signed by you, the owner of the money. The agent never sees your key.">
          <div className="stack">
            <Field label="Agent address" placeholder="0x…" value={agent} onChange={(e) => setAgent(e.target.value.trim())}
              error={agent && !isAddress(agent) ? 'Not an address' : null} hint="The agent's own key signs its payments" />
            <Field label="Cap per period" inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)}
              error={cap && !capRaw ? 'Enter an amount above zero' : null} hint="tUSD8 · resets every period" />
            <div className="field">
              <span className="label">Period</span>
              <div className="presets">
                {PERIODS.map((p) => (
                  <Button key={p.seconds} type="button" size="sm" variant={period === p.seconds ? 'primary' : 'secondary'}
                    onClick={() => setPeriod(p.seconds)}>{p.label}</Button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="label">Expires after</span>
              <div className="presets">
                {LIFETIMES.map((l) => (
                  <Button key={l.hours} type="button" size="sm" variant={hours === l.hours ? 'primary' : 'secondary'}
                    onClick={() => setHours(l.hours)}>{l.label}</Button>
                ))}
              </div>
            </div>
            <Field label="Only pay this merchant" placeholder="0x… (blank = any merchant)" value={merchant}
              onChange={(e) => setMerchant(e.target.value.trim())}
              error={merchant && !isAddress(merchant) ? 'Not an address' : null} />

            {!wallet.address ? <WalletBar /> : (
              <Button className="btn-lg" onClick={() => void grant()} disabled={!valid || !wallet.isOnAevum} loading={busy !== null}>
                {busy === 'Approved' ? 'Approving tUSD8' : busy === 'Budget granted' ? 'Granting' : `Grant ${cap || '0'} tUSD8 per ${periodText(BigInt(period))}`}
              </Button>
            )}
          </div>
        </Card>

        <div className="stack">
          {live.length === 0 && (
            <Card title="Active budgets">
              <Empty title="None yet">{wallet.address ? 'Grant one and it appears here.' : 'Connect the wallet that owns the money.'}</Empty>
            </Card>
          )}
          {live.map((m) => (
            <Card key={m.id} title="Active budget">
              <div className="stack">
                <div>
                  <span className="label">Left this period</span>
                  <Amount value={formatAmount(m.remainingInPeriod)} rule />
                </div>
                <DataList rows={[
                  { label: 'Agent', value: <AddressLink address={m.spender} /> },
                  { label: 'Cap', value: `${formatAmount(m.capPerPeriod)} tUSD8 per ${periodText(m.period)}` },
                  { label: 'Spent this period', value: `${formatAmount(m.spentInPeriod)} tUSD8` },
                  { label: 'Expires', value: <span className="clock">{new Date(Number(m.expiry) * 1000).toLocaleString()}</span> },
                  { label: 'Merchants', value: m.hasAllowlist ? m.allowedMerchants.map((a) => <AddressLink key={a} address={a} />) : 'any' },
                ]} />
                <Button variant="danger" onClick={() => void revoke(m.id)} loading={busy === 'Revoked'}>Revoke now</Button>
              </div>
            </Card>
          ))}
          {payments.length > 0 && (
            <Card title="Paid by the agent">
              <DataList rows={payments.map((p) => ({
                label: <a href={`#/pay/${p.intentId}`}>{p.intentId.slice(0, 10)}…</a>,
                value: <a href={explorerTxUrl(p.hash)} target="_blank" rel="noreferrer">{formatAmount(p.amount)} tUSD8</a>,
              }))} />
            </Card>
          )}
          {ended.length > 0 && (
            <p className="field-hint" style={{ margin: 0 }}>
              {ended.length} revoked or expired budget{ended.length === 1 ? '' : 's'}. The agent can no longer use {ended.length === 1 ? 'it' : 'them'}.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
