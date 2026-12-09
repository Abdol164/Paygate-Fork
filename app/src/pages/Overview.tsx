/**
 * The landing page.
 *
 * Read top to bottom it should answer, in order: what is this, is it real,
 * how does it work, what can I build, what does it cost me to try. Each
 * answer is its own band separated by a hairline — the page is a sequence,
 * not a pile of cards.
 */
import { parseUnits } from 'viem';
import { aevum, PAYGATE_ADDRESS, SUBSCRIPTIONS_ADDRESS, TUSD8_ADDRESS, TUSD8_DECIMALS } from '../chain';
import { usePayGateConfig } from '../hooks/usePayGate';
import { usePermitSupport } from '../hooks/useTUSD8';
import { INTENT_STATUS, INTENT_STATUS_COPY, type IntentStatus } from '../lib/intent';
import { AddressLink, Card, DataList, LinkButton, StatusChip } from '../components/ui';
import { ContractNotice } from '../components/ContractNotice';
import { GateMark } from '../components/GateMark';
import { PayButton } from '../components/PayButton';

/** Three steps, three inks: the action, the clock, the protocol. */
const STEPS = [
  {
    n: '01',
    title: 'The merchant states the terms',
    body: 'A fixed amount, a named recipient, an optional split across up to five of them. Written on chain before anyone pays.',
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

/**
 * No ink is assigned here. The three inks mean action, time and protocol; a
 * product surface is none of those, so colouring these cards would be
 * decoration wearing the costume of a system.
 */
const FEATURES = [
  {
    title: 'Payment links',
    body: 'Create an intent, send the link. The payer sees the amount, who gets paid and when it expires before they sign anything.',
    href: '#/merchant',
    go: 'Open the merchant desk',
  },
  {
    title: 'A button for your own page',
    body: 'PayButton renders into a shadow root, so your CSS and ours cannot collide. Three lines, no iframe, no redirect.',
    href: '#/example',
    go: 'See it on a page',
  },
  {
    title: 'Subscriptions that stop when they fail',
    body: 'A plan pulls on a schedule. A failed pull is recorded and retried, and past the retry limit the subscription lapses. It cannot quietly drain an account.',
    href: '#/subscribe',
    go: 'Try the demo plan',
  },
  {
    title: 'Budgets for agents',
    body: 'Give an agent a spending cap per period, an expiry and a merchant allowlist, and revoke it in one click. PayGate enforces the cap on chain, not inside the agent.',
    href: '#/agent',
    go: 'Grant an agent a budget',
  },
];

const SNIPPET = `<script src="https://paygate.brimble.app/paygate-embed.js" defer></script>

<div data-paygate
     data-intent="0x…"
     data-amount="100000"          <!-- 0.10 tUSD8, 6 decimals -->
     data-reference="Riso print — A2"></div>`;

const DEMO_INTENT = '0x5f2a9c4d1b8e7a3f6c0d2e9b4a7c1f8d3e6b0a5c2d9f4e7b1a8c3d6f0e2b5a9c';

export function Overview() {
  const { config } = usePayGateConfig();
  const permit = usePermitSupport();

  const feeBps = config?.defaultPlatformFeeBps ?? 300;
  const maxRecipients = config?.maxRecipients ?? 5;

  return (
    <div>
      <section className="lp-hero">
        <div className="lp-hero-copy">
          <h1 className="display-lg">
            Money that arrives <em>exactly</em> as agreed.
          </h1>
          <p className="lede">
            PayGate turns a payment into an intent: a fixed amount, a named recipient, an expiry and a refund
            window, all on chain. Humans pay it from a link. Agents pay it inside a mandate they cannot exceed.
          </p>
          <div className="hero-actions">
            <LinkButton href="#/merchant" variant="primary">Create an intent</LinkButton>
            <LinkButton href="#/example">See it on a page</LinkButton>
          </div>
        </div>
        <div className="lp-hero-art">
          <GateMark size="lg" />
        </div>
      </section>

      <ContractNotice />

      <section className="section">
        <div className="stats">
          <div className="stat">
            <span className="stat-v">{aevum.id}</span>
            <span className="stat-k">QDay Aevum testnet</span>
          </div>
          <div className="stat">
            <span className="stat-v">{(feeBps / 100).toFixed(2)}%</span>
            <span className="stat-k">Platform fee, capped on chain</span>
          </div>
          <div className="stat">
            <span className="stat-v">{maxRecipients}</span>
            <span className="stat-k">Split recipients per intent</span>
          </div>
          <div className="stat">
            <span className="stat-v">Shanghai</span>
            <span className="stat-k">EVM target. Aevum rejects Cancun opcodes.</span>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="label">How it works</span>
          <h2>A payment clears three gates, in order.</h2>
          <p>
            Nothing here is a promise made off chain and honoured later. The terms, the clock and the
            settlement are one object.
          </p>
        </div>
        <div className="steps">
          {STEPS.map((step) => (
            <div className="step" key={step.n}>
              <span className="step-n">{step.n}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="label">What you can build</span>
          <h2>The same intent, four ways in.</h2>
          <p>All four create the same object, so a refund behaves identically no matter which one made it.</p>
        </div>
        <div className="features">
          {FEATURES.map((f) => (
            <article className="feature" key={f.title}>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
              <a className="feature-go" href={f.href}>{f.go} →</a>
            </article>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="label">Embed</span>
          <h2>Three lines on a page you already have.</h2>
          <p>The intent is created server-side; the button only needs its id.</p>
        </div>
        <div className="showcase">
          <div className="codeblock">{SNIPPET}</div>
          <div className="showcase-art">
            <PayButton
              intentId={DEMO_INTENT}
              amount={parseUnits('0.10', TUSD8_DECIMALS)}
              reference="Riso print — A2"
            />
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="label">The detail</span>
          <h2>Every state a payment can be in, and where it lives.</h2>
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
                { label: 'Platform fee', value: `${(feeBps / 100).toFixed(2)}% · cap ${((config?.maxPlatformFeeBps ?? 1000) / 100).toFixed(2)}%` },
                {
                  label: 'EIP-2612 permit',
                  value: permit == null ? <span className="subtle">checking</span> : permit ? 'supported by tUSD8' : 'not supported',
                },
              ]}
            />
          </Card>
        </div>
      </section>

      <section className="section" style={{ borderTop: 0 }}>
        <div className="cta-band">
          <GateMark />
          <h2 className="display">Create an intent and send yourself the link.</h2>
          <p>
            It takes an amount and an address. The link you get back works in any wallet on chain {aevum.id}.
          </p>
          <div className="hero-actions">
            <LinkButton href="#/merchant" variant="primary">Create an intent</LinkButton>
            <LinkButton href="#/system">Read the design system</LinkButton>
          </div>
        </div>
      </section>
    </div>
  );
}
