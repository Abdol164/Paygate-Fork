/**
 * The contract surface the frontend expects from PayGate.sol.
 *
 * This file is the hand-off between the two halves of the project. The
 * lifecycle landed in 098b887, so these names are now checked against a real
 * ABI rather than a skeleton; `abiHas()` still reports at runtime whether the
 * *deployed* contract provides them, which is what keeps the UI honest between
 * a contract change and a redeploy.
 *
 * If the contract ships different names or argument orders, change the strings
 * here and regenerate (`npm run abi`) — no screen needs editing.
 */
import { PAYGATE_ABI } from './abi';

export const EXPECTED = {
  /** createIntent(merchant, amount, expiresAt, reference) -> bytes32 id */
  createIntent: 'createIntent',
  /** pay(bytes32 id) — payer must have approved first. */
  pay: 'pay',
  /** payWithMandate(bytes32 mandateId, bytes32 intentId) — the agent path. */
  payWithMandate: 'payWithMandate',
  /** cancel(bytes32 id) — merchant, before payment */
  cancel: 'cancel',
  /** refund(bytes32 id) — payer, inside the refund window */
  refund: 'refund',
  /** merchantRefund(bytes32 id, uint256 amount) — merchant-initiated, partial allowed */
  merchantRefund: 'merchantRefund',
  /** expire(bytes32 id) — anyone, once the expiry has passed */
  expire: 'expire',
  /** finalize(bytes32 id) — settles the split after the window closes */
  finalize: 'finalize',
  /** getIntent(bytes32 id) -> IntentView struct */
  getIntent: 'getIntent',
  /** getIntentSplits(bytes32 id) -> Split[] */
  getIntentSplits: 'getIntentSplits',
  /** intentsOf(address) -> bytes32[] */
  intentsOf: 'intentsOf',
} as const;

/**
 * NOT in the contract, deliberately. `payWithPermit` was in this list until
 * 5880c70; tUSD8 does support EIP-2612, but the sign-once path is on the
 * roadmap rather than in the deployed surface, so the UI must not call it.
 */
export const NOT_IMPLEMENTED = ['payWithPermit', 'refundPartial'] as const;

const NAMES = new Set(
  (PAYGATE_ABI as readonly { type: string; name?: string }[])
    .filter((entry) => entry.type === 'function' && entry.name)
    .map((entry) => entry.name as string),
);

export function abiHas(fn: string): boolean {
  return NAMES.has(fn);
}

/** True once the deployed ABI carries the intent lifecycle, not just the skeleton. */
export const INTENTS_AVAILABLE =
  abiHas(EXPECTED.createIntent) && abiHas(EXPECTED.pay) && abiHas(EXPECTED.getIntent);

/** Functions the UI calls that the current ABI does not yet provide. */
export function missingFunctions(): string[] {
  return Object.values(EXPECTED).filter((fn) => !abiHas(fn));
}
