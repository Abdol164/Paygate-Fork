import { aevum, PAYGATE_ADDRESS, SUBSCRIPTIONS_ADDRESS, TUSD8_ADDRESS } from '../chain';
import { usePayGateConfig } from '../hooks/usePayGate';
import { usePermitSupport } from '../hooks/useTUSD8';
import { INTENT_STATUS, INTENT_STATUS_COPY, type IntentStatus } from '../lib/intent';
import { AddressLink, Card, DataList, LinkButton, StatusChip } from '../components/ui';
import { GateMark } from '../components/GateMark';
import { ContractNotice } from '../components/ContractNotice';

/**
 * Three steps, three inks: the action, the clock, the protocol. The colour
 * coding here is the legend for the rest of the app.
 */
const STEPS = [
  {
    n: '01',
    title: 'The merchant states the terms',
    body: 'A fixed amount, a named recipient, an optional split. Written on chain before anyone pays.',
  },
  {
    n: '02',
    title: 'The clock starts',
    body: 'An expiry and a refund window are part of the intent, not a policy page. Both are enforced by the contract.',
  },
  {
    n: '03',
    title: 'A human or an agent pays it',
    body: 'One signature from a link, or an agent paying inside a mandate it cannot exceed.',
  },
];

export function Overview() {
  const { config } = usePayGateConfig();
  const permit = usePermitSupport();

  return (
    <div className="stack">
      <div className="hero">
        <div className="hero-lead">
          <GateMark />
          <h1 className="display-lg">
            Money that arrives <em>exactly</em> as agreed.
          </h1>
        </div>
        <div className="hero-aside">
          <p className="lede">
            PayGate turns a payment into an intent: a fixed amount, a named recipient, an expiry and a refund
            window, all on chain. Humans pay it from a link. Agents pay it inside a mandate they cannot exceed.
          </p>
          <div className="hero-actions">
            <LinkButton href="#/merchant" variant="primary">Create an intent</LinkButton>
            <LinkButton href="#/example">See it on a page</LinkButton>
          </div>
        </div>
      </div>

      <ContractNotice />

      <div className="steps">
        {STEPS.map((step) => (
          <div className="step" key={step.n}>
            <span className="step-n">{step.n}</span>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </div>
        ))}
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <Card title="Lifecycle" hint="Every payment moves through these, and only these.">
          <div className="stack-sm">
            {INTENT_STATUS.map((status) => (
              <div key={status} className="row-between">
                <StatusChip status={status as IntentStatus} />
                <span className="muted" style={{ fontSize: 'var(--fs-sm)', textAlign: 'right', flex: '1 1 14ch' }}>
                  {INTENT_STATUS_COPY[status as IntentStatus]}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="On chain" hint="Live, read from the RPC on every load.">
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
