/**
 * The PayGate mark, at hero scale.
 *
 * Three bars — the same three inks as the rest of the system — and a payment
 * travelling through them. The animation is the product, not decoration: the
 * token passes the merchant's terms (lime), the clock (orange) and settlement
 * (violet), and each gate lights as it is cleared.
 *
 * Pure CSS, composited transforms and opacity only, so it costs nothing on the
 * main thread during a demo. `prefers-reduced-motion` stops it dead and leaves
 * a legible static mark, which is why the bars have a visible resting state.
 */
export function GateMark({ size = 'md' }: { size?: 'md' | 'lg' } = {}) {
  return (
    <div className={size === 'lg' ? 'gate gate-lg' : 'gate'} role="img" aria-label="PayGate: a payment clearing three gates — terms, time, settlement">
      <span className="gate-bar" />
      <span className="gate-bar" />
      <span className="gate-bar" />
      <span className="gate-token" aria-hidden="true" />
      <span className="gate-trail" aria-hidden="true" />
    </div>
  );
}
