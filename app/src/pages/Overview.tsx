import { aevum, PAYGATE_ADDRESS, SUBSCRIPTIONS_ADDRESS, TUSD8_ADDRESS } from '../chain';
import { usePayGateConfig } from '../hooks/usePayGate';
import { usePermitSupport } from '../hooks/useTUSD8';
import { INTENT_STATUS, INTENT_STATUS_COPY, type IntentStatus } from '../lib/intent';
import { AddressLink, Card, DataList, StatusChip } from '../components/ui';
import { ContractNotice } from '../components/ContractNotice';
import { WalletBar } from '../components/WalletBar';

export function Overview() {
  const { config } = usePayGateConfig();
  const permit = usePermitSupport();

  return (
    <div className="stack">
      <div className="row-between">
        <div style={{ maxWidth: '34ch' }}>
          <h1 className="display-lg">
            Money that arrives <em style={{ fontStyle: 'italic', color: 'var(--amber-500)' }}>exactly</em> as agreed.
          </h1>
          <p className="lede" style={{ marginTop: 'var(--s-4)' }}>
            PayGate turns a payment into an intent: a fixed amount, a named recipient, an expiry and a refund window,
            all on chain. Humans pay it from a link. Agents pay it inside a mandate they cannot exceed.
          </p>
        </div>
        <WalletBar />
      </div>

      <ContractNotice />

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title="Lifecycle" hint="Every payment moves through these, and only these.">
          <div className="stack-sm">
            {INTENT_STATUS.map((status) => (
              <div key={status} className="row-between" style={{ paddingBottom: 'var(--s-2)' }}>
                <StatusChip status={status as IntentStatus} />
                <span className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
                  {INTENT_STATUS_COPY[status as IntentStatus]}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="On chain">
          <DataList
            rows={[
              { label: 'Network', value: `${aevum.name} · ${aevum.id}` },
              { label: 'tUSD8', value: <AddressLink address={TUSD8_ADDRESS} /> },
              { label: 'PayGate', value: PAYGATE_ADDRESS ? <AddressLink address={PAYGATE_ADDRESS} /> : <span className="subtle">not deployed</span> },
              { label: 'Subscriptions', value: SUBSCRIPTIONS_ADDRESS ? <AddressLink address={SUBSCRIPTIONS_ADDRESS} /> : <span className="subtle">not deployed</span> },
              { label: 'Platform fee', value: config ? `${(config.defaultPlatformFeeBps / 100).toFixed(2)}% · cap ${(config.maxPlatformFeeBps / 100).toFixed(2)}%` : '3.00% · cap 10.00%' },
              {
                label: 'EIP-2612 permit',
                value: permit == null ? <span className="subtle">checking</span> : permit ? 'supported' : 'not supported',
              },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
