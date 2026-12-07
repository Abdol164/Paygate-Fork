/**
 * The design system, rendered.
 *
 * A written spec drifts from the code within a day. This page *is* the spec:
 * every token and every component on one route, read from the same CSS the app
 * uses. If something here looks wrong, the app looks wrong, and the fix is one
 * file away in styles/tokens.css.
 *
 *   /#/system
 */
import { parseUnits } from 'viem';
import { TUSD8_DECIMALS } from '../chain';
import { INTENT_STATUS, type IntentStatus } from '../lib/intent';
import {
  AddressLink, Amount, Banner, Button, Card, Chip, CopyField, DataList, Empty, Field, StatusChip,
} from '../components/ui';
import { PayButton } from '../components/PayButton';

const INK = ['--ink-900', '--ink-800', '--ink-700', '--ink-600', '--ink-500', '--ink-400'];
const IVORY = ['--ivory-100', '--ivory-300', '--ivory-500', '--ivory-700'];
const AMBER = ['--amber-400', '--amber-500', '--amber-600'];
const SPACE = ['--s-1', '--s-2', '--s-3', '--s-4', '--s-5', '--s-6', '--s-7', '--s-8'];

function Swatches({ names, label, note }: { names: string[]; label: string; note: string }) {
  return (
    <div className="stack-sm" style={{ marginBottom: 'var(--s-5)' }}>
      <div>
        <span className="label">{label}</span>
        <p className="field-hint" style={{ margin: 0 }}>{note}</p>
      </div>
      <div className="swatches">
        {names.map((name) => (
          <div className="swatch-cell" key={name}>
            <div className="swatch-chip" style={{ background: `var(${name})` }} />
            <code className="swatch-name">{name.replace('--', '')}</code>
          </div>
        ))}
      </div>
    </div>
  );
}

function Section({ title, rule, children }: { title: string; rule: string; children: React.ReactNode }) {
  return (
    <section className="sys-section">
      <div className="sys-head">
        <h2 className="display-sm">{title}</h2>
        <p className="sys-rule">{rule}</p>
      </div>
      {children}
    </section>
  );
}

export function System() {
  return (
    <div className="stack">
      <div>
        <h1 className="display">Design system</h1>
        <p className="lede" style={{ margin: 'var(--s-3) 0 0' }}>
          Deep Ink. One dark canvas, warm ivory type, a single amber that is spent only on money and
          the action that moves it. If amber appears anywhere else, it is a bug.
        </p>
      </div>

      <Section title="Colour" rule="Amber is the only saturated hue. Everything else is ink and ivory, so the eye goes where the money is.">
        <Swatches names={INK} label="Ink" note="Canvas, surfaces, borders — six steps, deepest first." />
        <Swatches names={IVORY} label="Ivory" note="Type. Warm, never pure white; pure white on dark vibrates." />
        <Swatches names={AMBER} label="Amber" note="Money and the primary action. Nothing else." />
        <div className="stack-sm">
          <div>
            <span className="label">Status</span>
            <p className="field-hint" style={{ margin: 0 }}>One hue per lifecycle state, never reused.</p>
          </div>
          <div className="row">
            {INTENT_STATUS.map((s) => <StatusChip key={s} status={s as IntentStatus} />)}
          </div>
        </div>
      </Section>

      <Section title="Type" rule="Three families, each with one job. Serif says what a thing is; mono says how much.">
        <div className="stack-sm">
          <div className="type-row">
            <span className="label">Display · Instrument Serif</span>
            <div className="display-lg">Money that arrives exactly as agreed</div>
          </div>
          <div className="type-row">
            <span className="label">Heading · Instrument Serif</span>
            <div className="display-sm">Merchant desk</div>
          </div>
          <div className="type-row">
            <span className="label">Body · Inter Tight</span>
            <p className="lede" style={{ margin: 0 }}>
              A payment becomes an object on chain: a fixed amount, a named recipient, an expiry and a
              refund window.
            </p>
          </div>
          <div className="type-row">
            <span className="label">Micro label · Inter Tight uppercase</span>
            <div className="label">Merchant receives</div>
          </div>
          <div className="type-row">
            <span className="label">Numerals · JetBrains Mono, tabular</span>
            <div className="num" style={{ fontSize: 'var(--fs-lg)', lineHeight: 1.7 }}>
              0.100000<br />0.003000<br />1.250000
            </div>
            <p className="field-hint" style={{ margin: 0 }}>
              Tabular figures: digits share a width, so columns align and a ticking countdown never
              shifts the layout sideways.
            </p>
          </div>
        </div>
      </Section>

      <Section title="Money" rule="The amount is the largest thing on any screen it appears on. It is why the page exists.">
        <div className="grid-2">
          <div><Amount value="0.100000" rule /></div>
          <div><Amount value="1.250000" unit="tUSD8" rule /></div>
        </div>
      </Section>

      <Section title="Space" rule="A 4px base. Eight steps, no in-between values.">
        <div className="space-scale">
          {SPACE.map((s) => (
            <div className="space-row" key={s}>
              <code className="swatch-name">{s.replace('--', '')}</code>
              <div className="space-bar" style={{ width: `var(${s})` }} />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Actions" rule="One primary per screen. Everything else recedes.">
        <div className="stack-sm">
          <div className="row"><Button>Primary</Button><Button variant="secondary">Secondary</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button></div>
          <div className="row"><Button size="sm">Small</Button><Button size="sm" variant="secondary">Small</Button></div>
          <div className="row"><Button loading>Working</Button><Button disabled>Disabled</Button></div>
          <Button className="btn-lg">Full width — the one action on a pay page</Button>
        </div>
      </Section>

      <Section title="Fields" rule="Inputs are monospace: almost everything typed here is an address or an amount.">
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <Field label="Amount" defaultValue="0.10" hint="tUSD8 · 6 decimals" />
          <Field label="Paid to" defaultValue="0x6A1c" error="Not a valid address" />
          <Field label="Reference" placeholder="order-1042" />
          <CopyField label="Pay link" value="https://abdol164.github.io/Paygate-Fork/#/pay/0x5f2a…" />
        </div>
      </Section>

      <Section title="Data" rule="Dashed rules between rows; a solid amber rule above a total. A receipt, not a spreadsheet.">
        <DataList
          rows={[
            { label: 'Payer pays', value: '0.100000' },
            { label: 'Platform fee 3.00%', value: '− 0.003000' },
            { label: 'Merchant receives', value: '0.097000', total: true },
          ]}
        />
      </Section>

      <Section title="Messages" rule="Three weights. Most conditions deserve the quietest.">
        <div className="stack-sm">
          <div className="notice">
            <span className="notice-dot" aria-hidden="true" />
            <span><strong>Quiet.</strong> A condition worth stating once.</span>
          </div>
          <Banner>Neutral — progress, confirmations, links to a transaction.</Banner>
          <Banner tone="amber">Amber — something the reader must decide about.</Banner>
          <Banner tone="error">Not enough tUSD8 to pay. Never a raw revert string.</Banner>
        </div>
      </Section>

      <Section title="Containers" rule="Cards group; they do not decorate. Empty states explain rather than apologise.">
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <Card title="A card" hint="Heading, optional hint, content.">
            <DataList rows={[{ label: 'Network', value: 'Aevum · 44005' }, { label: 'Token', value: <AddressLink address="0x456569838f1d43009A91ebA4263147Afd7233483" /> }]} />
          </Card>
          <Card flush><Empty title="Nothing yet">Create an intent and it appears here.</Empty></Card>
        </div>
      </Section>

      <Section title="PayButton" rule="The only component that must survive on somebody else's page. It carries its own palette.">
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <PayButton intentId="0x5f2a" amount={parseUnits('0.10', TUSD8_DECIMALS)} reference="Riso print — A2" />
          <PayButton intentId="0x5f2a" amount={parseUnits('0.10', TUSD8_DECIMALS)} reference="Riso print — A2" onPaper={false} />
        </div>
      </Section>

      <Section title="Chips" rule="Status chips carry meaning. Neutral chips carry data.">
        <div className="row">
          <Chip>0x6A1c…D3aa</Chip>
          <Chip>block 5 130 731</Chip>
          <StatusChip status="PAID" />
        </div>
      </Section>
    </div>
  );
}
