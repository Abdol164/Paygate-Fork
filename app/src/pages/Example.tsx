/**
 * MON-117 — the plain-page example. Shows <PayButton /> doing its job on a
 * merchant's own white page, next to the three lines that put it there.
 */
import { parseUnits } from 'viem';
import { TUSD8_DECIMALS } from '../chain';
import { PayButton } from '../components/PayButton';
import { Card } from '../components/ui';

const DEMO_INTENT = '0x5f2a9c4d1b8e7a3f6c0d2e9b4a7c1f8d3e6b0a5c2d9f4e7b1a8c3d6f0e2b5a9c';

const SNIPPET = `<script src="https://paygate.brimble.app/paygate-embed.js" defer></script>

<div data-paygate
     data-intent="0x…"
     data-amount="100000"          <!-- 0.10 tUSD8, 6 decimals -->
     data-reference="Riso print — A2"></div>`;

export function Example() {
  return (
    <div className="stack">
      <div className="pagehead">
        <h1 className="display">Drop it on any page</h1>
        <p className="lede">
          One component. The merchant keeps their own design; the payer never leaves the page to decide.
        </p>
      </div>

      <div className="hostpage">
        <div className="product">
          <div>
            <h3>Riso print — A2</h3>
            <p>
              Two-colour risograph on 120gsm recycled stock. Edition of 40, signed and numbered.
              Ships rolled within three working days.
            </p>
            <p style={{ fontWeight: 600, color: '#1b1a17' }}>0.10 tUSD8</p>
          </div>
          <div className="swatch" aria-hidden="true" />
        </div>
        <div style={{ marginTop: 'var(--s-5)' }}>
          <PayButton
            intentId={DEMO_INTENT}
            amount={parseUnits('0.10', TUSD8_DECIMALS)}
            reference="Riso print — A2"
          />
        </div>
      </div>

      <Card title="What the merchant writes" hint="The intent is created server-side; the button only needs its id.">
        <div className="codeblock">{SNIPPET}</div>
      </Card>

      <Card title="On a dark page">
        <PayButton
          intentId={DEMO_INTENT}
          amount={parseUnits('0.10', TUSD8_DECIMALS)}
          reference="Riso print — A2"
          onPaper={false}
        />
      </Card>
    </div>
  );
}
