import { PAYGATE_ADDRESS } from '../chain';
import { INTENTS_AVAILABLE, missingFunctions } from '../lib/paygate-interface';
import { Banner } from './ui';

/**
 * Shown wherever a screen needs PayGate's intent functions that do not exist
 * yet. Says plainly what is missing rather than faking data — the screens are
 * finished, the contract is what they wait on.
 */
export function ContractNotice() {
  if (PAYGATE_ADDRESS && INTENTS_AVAILABLE) return null;

  if (!PAYGATE_ADDRESS) {
    return (
      <Banner tone="amber">
        <div>
          <strong>PayGate is not deployed yet.</strong> Set <code>VITE_PAYGATE_ADDRESS</code> after MON-111 and this
          screen goes live with no code change.
        </div>
      </Banner>
    );
  }

  const missing = missingFunctions();
  return (
    <Banner tone="amber">
      <div>
        <strong>The deployed contract is still the skeleton.</strong> Waiting on{' '}
        <code>{missing.join('(), ')}()</code> from MON-105&ndash;109. Run <code>npm run compile</code> once they land
        to regenerate the ABI.
      </div>
    </Banner>
  );
}
