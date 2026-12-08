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
import { GateMark } from '../components/GateMark';

const SURFACES = ['--bg-sunken', '--bg', '--panel', '--panel-2', '--panel-3', '--border', '--border-strong'];
const TEXT = ['--text', '--text-heading', '--text-body', '--text-soft', '--text-eyebrow', '--text-faint'];
const ACCENT = ['--accent', '--accent-hover', '--orange', '--orange-strong', '--violet', '--violet-strong'];

const INKS = [
  {
    name: 'Lime — action',
    varName: '--accent',
    note: 'The control that moves money, and nothing else. One per screen. Always lime on near-black, never the reverse.',
  },
  {
    name: 'Orange — time',
    varName: '--orange',
    note: 'Expiry, countdowns, refund windows, cadence, anything PENDING. If it ticks or lapses, it is orange.',
  },
  {
    name: 'Violet — protocol',
    varName: '--violet',
    note: 'Addresses, code, mandates, the machine-readable layer. Also the focus ring on an input, because what you type there is protocol.',
  },
];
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
      <div className="pagehead">
        <h1 className="display">Design system</h1>
        <p className="lede">
          A near-black canvas, panels one step lighter, cool grey type, and three inks that each mean
          something: lime for the action, orange for time, violet for the protocol. Colour is never
          decoration here — if an ink appears outside its job, that is a bug.
        </p>
      </div>

      <Section title="The mark" rule="Three bars, three inks, and a payment clearing each gate in turn. The animation states the lifecycle rather than decorating it, and prefers-reduced-motion leaves a legible static mark.">
        <GateMark />
      </Section>

      <Section title="Colour" rule="Three saturated inks in a greyscale room. Each has one job, so a colour is always a signal and never a flourish.">
        <div className="inks" style={{ marginBottom: 'var(--s-6)' }}>
          {INKS.map((ink) => (
            <div className="ink" key={ink.varName}>
              <div className="ink-bar" style={{ background: `var(${ink.varName})` }} />
              <h4>{ink.name}</h4>
              <p>{ink.note}</p>
              <code className="swatch-name">{ink.varName.replace('--', '')}</code>
            </div>
          ))}
        </div>
        <Swatches names={SURFACES} label="Surfaces" note="Canvas, panels, borders — seven steps, deepest first." />
        <Swatches names={TEXT} label="Text" note="Cool greys. Headings brightest, eyebrows quietest." />
        <Swatches names={ACCENT} label="Inks" note="Each ink and its pressed variant, used on hover and in light surfaces." />
        <div className="stack-sm">
          <div>
            <span className="label">Status</span>
            <p className="field-hint" style={{ margin: 0 }}>One hue per lifecycle state, never reused.</p>
          </div>
          <div className="row">
            {INTENT_STATUS.map((s) => <StatusChip key={s} status={s as IntentStatus} />)}
          </div>
          <p className="field-hint" style={{ margin: 0 }}>
            PENDING borrows the time ink and REFUNDED the protocol ink, so the lifecycle reads in the
            same language as the rest of the app.
          </p>
        </div>
      </Section>

      <Section title="Type" rule="Geist for everything, Geist Mono for anything numeric. Weight and size carry the hierarchy, not a second typeface.">
        <div className="stack-sm">
          <div className="type-row">
            <span className="label">Display · Geist 500</span>
            <div className="display-lg">Money that arrives exactly as agreed</div>
          </div>
          <div className="type-row">
            <span className="label">Heading · Geist 500</span>
            <div className="display-sm">Merchant desk</div>
          </div>
          <div className="type-row">
            <span className="label">Body · Geist 400</span>
            <p className="lede" style={{ margin: 0 }}>
              A payment becomes an object on chain: a fixed amount, a named recipient, an expiry and a
              refund window.
            </p>
          </div>
          <div className="type-row">
            <span className="label">Eyebrow · Geist 500 uppercase</span>
            <div className="label">Merchant receives</div>
          </div>
          <div className="type-row">
            <span className="label">Numerals · Geist Mono, tabular</span>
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

      <Section title="Layout" rule="One 1120px rail. The masthead and footer bleed to the window edges; their inner rails share that measure, so every column edge lines up down the page.">
        <div className="grid-2">
          <Card title="Two up" hint="An explicit two-column grid — not auto-fit, which silently packed four columns into it.">
            <DataList rows={[{ label: 'Shell', value: '1120px' }, { label: 'Gutter', value: '24px' }, { label: 'Collapses at', value: '720px' }]} />
          </Card>
          <Card title="Split" hint="A form and its summary: 1.45fr to 1fr, collapsing to one column at 900px.">
            <DataList rows={[{ label: 'Form', value: '1.45fr' }, { label: 'Summary', value: '1fr' }, { label: 'Collapses at', value: '900px' }]} />
          </Card>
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

      <Section title="Data" rule="A hairline between rows, a stronger one above the total. Numbers right-aligned and monospaced so they stack.">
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
          <Banner tone="amber">Orange — something time-bound, or a decision the reader must make.</Banner>
          <Banner tone="violet">Violet — a protocol fact: what the contract or the token does.</Banner>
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
