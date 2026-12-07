import { PAYGATE_ADDRESS } from '../chain';
import { INTENTS_AVAILABLE, missingFunctions } from '../lib/paygate-interface';
import { isDemo } from '../lib/demo';
import { Banner } from './ui';

/**
 * One quiet line, not an alarm. When the contract is not deployed the app runs
 * on demo data and says so once — a page full of warnings reads as broken, and
 * the app is early, not broken.
 */
export function ContractNotice() {
  if (PAYGATE_ADDRESS && INTENTS_AVAILABLE) return null;

  if (isDemo()) {
    return (
      <div className="notice">
        <span className="notice-dot" aria-hidden="true" />
        <span>
          <strong>Demo data.</strong> PayGate deploys to Aevum on Dec 9 — until then these intents are
          illustrative. Everything else on this page is live: the chain, the token, your wallet.
        </span>
      </div>
    );
  }

  if (!PAYGATE_ADDRESS) {
    return (
      <Banner tone="amber">
        <div>
          <strong>No contract configured.</strong> Set <code>VITE_PAYGATE_ADDRESS</code> and rebuild.
        </div>
      </Banner>
    );
  }

  return (
    <Banner tone="amber">
      <div>
        <strong>The deployed contract is still the skeleton.</strong> Waiting on{' '}
        <code>{missingFunctions().join('(), ')}()</code>.
      </div>
    </Banner>
  );
}
