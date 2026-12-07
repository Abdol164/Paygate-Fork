/**
 * MON-113 — Merchant dashboard: create an intent, see the list, copy a pay link.
 */
import { useMemo, useState } from 'react';
import { parseUnits, isAddress, type Address } from 'viem';
import { TUSD8_DECIMALS, PAYGATE_ADDRESS } from '../chain';
import { useWalletContext } from '../lib/wallet-context';
import { useIntents } from '../hooks/useIntents';
import { usePayGateConfig, usePayGateWrite } from '../hooks/usePayGate';
import { EXPECTED } from '../lib/paygate-interface';
import { applyBps, formatAmount } from '../lib/intent';
import { absoluteUrl } from '../lib/router';
import { truncateAddress } from '../lib/wallet';
import {
  AddressLink, Amount, Banner, Button, Card, CopyField, DataList, Empty, Field, StatusChip, TxLink,
} from '../components/ui';
import { SplitEditor, splitError, toSplitArgs, type SplitRow } from '../components/SplitEditor';
import { ContractNotice } from '../components/ContractNotice';
import { WalletBar } from '../components/WalletBar';

const EXPIRY_PRESETS = [
  { label: '5 min', minutes: 5 },
  { label: '1 hour', minutes: 60 },
  { label: '24 hours', minutes: 1440 },
];

/** 60s is the demo value, labelled as such in the UI (MON-120). */
const REFUND_PRESETS = [
  { label: '60 s · demo', seconds: 60 },
  { label: '1 hour', seconds: 3600 },
  { label: '7 days', seconds: 604_800 },
];

export function Dashboard() {
  const wallet = useWalletContext();
  const { config } = usePayGateConfig();
  const { intents, loading, refresh, available } = useIntents(wallet.address);
  const write = usePayGateWrite(wallet.walletClient, wallet.address);

  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('0.10');
  const [minutes, setMinutes] = useState(60);
  const [reference, setReference] = useState('');
  const [refundSeconds, setRefundSeconds] = useState(60);
  const [splits, setSplits] = useState<SplitRow[]>([]);
  const [lastLink, setLastLink] = useState<string | null>(null);

  const merchantValue = merchant || wallet.address || '';
  const merchantError = merchantValue && !isAddress(merchantValue) ? 'Not a valid address' : null;

  const parsed = useMemo(() => {
    try {
      const value = parseUnits(amount || '0', TUSD8_DECIMALS);
      return value > 0n ? value : null;
    } catch {
      return null;
    }
  }, [amount]);

  const feeBps = config?.defaultPlatformFeeBps ?? 300;
  const fee = parsed ? applyBps(parsed, feeBps) : 0n;
  const net = parsed ? parsed - fee : 0n;

  const maxRecipients = config?.maxRecipients ?? 5;
  const splitsError = splitError(splits, maxRecipients);

  const canSubmit = Boolean(
    parsed && !merchantError && merchantValue && wallet.isOnAevum && available && !splitsError,
  );

  async function createIntent() {
    if (!parsed || !merchantValue) return;
    const expiresAt = BigInt(Math.floor(Date.now() / 1000) + minutes * 60);
    const { recipients, bps } = toSplitArgs(splits);
    const receipt = await write.write(EXPECTED.createIntent, [
      merchantValue as Address, parsed, expiresAt, BigInt(refundSeconds), recipients, bps, reference,
    ]);
    if (receipt) {
      setLastLink(absoluteUrl(`/pay/${(receipt as { logs?: { topics?: string[] }[] }).logs?.[0]?.topics?.[1] ?? ''}`));
      void refresh();
    }
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1 className="display">Merchant desk</h1>
          <p className="lede" style={{ margin: 'var(--s-2) 0 0' }}>
            Create a payment intent, send the link, watch it settle.
          </p>
        </div>
        <WalletBar />
      </div>

      <ContractNotice />

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title="New intent" hint="The payer sees exactly this amount. The platform fee is taken on settlement.">
          <div className="stack-sm">
            <Field
              label="Paid to"
              placeholder={wallet.address ?? '0x…'}
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              error={merchantError}
              hint={!merchant && wallet.address ? 'Defaults to your connected account' : undefined}
              suffix={
                wallet.address && (
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => setMerchant(wallet.address!)}>
                    use mine
                  </button>
                )
              }
            />
            <Field
              label="Amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              error={amount && !parsed ? 'Enter an amount above zero' : null}
              hint="tUSD8 · 6 decimals"
            />
            <div className="field">
              <span className="label">Expires in</span>
              <div className="row">
                {EXPIRY_PRESETS.map((preset) => (
                  <Button
                    key={preset.minutes}
                    size="sm"
                    variant={minutes === preset.minutes ? 'primary' : 'secondary'}
                    onClick={() => setMinutes(preset.minutes)}
                    type="button"
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="label">Refund window</span>
              <div className="row">
                {REFUND_PRESETS.map((preset) => (
                  <Button
                    key={preset.seconds}
                    size="sm"
                    variant={refundSeconds === preset.seconds ? 'primary' : 'secondary'}
                    onClick={() => setRefundSeconds(preset.seconds)}
                    type="button"
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <span className="field-hint">The payer can pull the payment back until this elapses.</span>
            </div>

            <SplitEditor rows={splits} onChange={setSplits} max={maxRecipients} amount={net} />
            {splitsError && <span className="field-error">{splitsError}</span>}

            <Field
              label="Reference"
              placeholder="order-1042"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              hint="Shown to the payer and stored on chain"
            />

            <hr className="hairline" />

            <DataList
              rows={[
                { label: 'Payer pays', value: `${parsed ? formatAmount(parsed) : '0'} tUSD8` },
                { label: `Platform fee ${(feeBps / 100).toFixed(2)}%`, value: `− ${formatAmount(fee)}` },
                { label: 'Merchant receives', value: `${formatAmount(net)} tUSD8`, total: true },
              ]}
            />

            {write.error && <Banner tone="error">{write.error}</Banner>}
            {write.hash && <Banner>Submitted — <TxLink hash={write.hash} /></Banner>}

            <Button className="btn-lg" onClick={() => void createIntent()} disabled={!canSubmit} loading={write.pending}>
              {write.pending ? 'Creating intent' : 'Create intent'}
            </Button>
            {!wallet.address && <p className="field-hint">Connect a wallet to create intents.</p>}
          </div>
        </Card>

        <div className="stack">
          <Card title="Takings">
            <Amount value={formatAmount(intents.filter((i) => i.status !== 'REFUNDED').reduce((sum, i) => sum + (i.status === 'PAID' || i.status === 'FINALIZED' ? i.amount : 0n), 0n))} rule />
            <div style={{ marginTop: 'var(--s-4)' }}>
              <DataList
                rows={[
                  { label: 'Intents', value: intents.length },
                  { label: 'Awaiting payment', value: intents.filter((i) => i.status === 'PENDING').length },
                  { label: 'Settled', value: intents.filter((i) => i.status === 'FINALIZED').length },
                  { label: 'Contract', value: PAYGATE_ADDRESS ? <AddressLink address={PAYGATE_ADDRESS} /> : <span className="subtle">not deployed</span> },
                ]}
              />
            </div>
          </Card>

          {lastLink && (
            <Card title="Share this">
              <CopyField label="Pay link" value={lastLink} />
            </Card>
          )}
        </div>
      </div>

      <Card
        title="Intents"
        flush
        actions={<Button variant="ghost" size="sm" onClick={() => void refresh()} loading={loading}>Refresh</Button>}
      >
        {intents.length === 0 ? (
          <Empty title="Nothing yet">
            {available ? 'Create an intent and it appears here.' : 'The list reads from the chain once PayGate is deployed.'}
          </Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Status</th>
                <th className="right">Amount</th>
                <th>Payer</th>
                <th>Link</th>
              </tr>
            </thead>
            <tbody>
              {intents.map((intent) => (
                <tr key={intent.id}>
                  <td>
                    <div>{intent.reference || <span className="subtle">no reference</span>}</div>
                    <div className="addr subtle">{truncateAddress(intent.id, 8, 6)}</div>
                  </td>
                  <td><StatusChip status={intent.status} /></td>
                  <td className="right num">{formatAmount(intent.amount)}</td>
                  <td>{intent.payer ? <AddressLink address={intent.payer} /> : <span className="subtle">—</span>}</td>
                  <td>
                    <a className="addr" href={`#/pay/${intent.id}`}>open</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
