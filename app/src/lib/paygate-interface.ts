/**
 * The contract surface the frontend expects from PayGate.sol.
 *
 * PayGate.sol is still the MON-104 skeleton; the intent functions land in
 * MON-105..MON-109 (Tanta). Rather than block the UI on that, every screen is
 * built against the interface declared here, and `abiHas()` reports at runtime
 * whether the deployed contract actually provides it.
 *
 * This file is the hand-off between the two halves of the project. If the
 * contract ships different names or argument orders, change the strings here
 * and regenerate (`npm run abi`) — no screen needs editing.
 */
import { PAYGATE_ABI } from './abi';

export const EXPECTED = {
  /** createIntent(merchant, amount, expiresAt, reference) -> bytes32 id */
  createIntent: 'createIntent',
  /** pay(bytes32 id) — payer must have approved, or use payWithPermit */
  pay: 'pay',
  /** payWithPermit(bytes32 id, deadline, v, r, s) — sign-once path (MON-126) */
  payWithPermit: 'payWithPermit',
  /** cancel(bytes32 id) — merchant, before payment */
  cancel: 'cancel',
  /** refund(bytes32 id) — payer, inside the refund window */
  refund: 'refund',
  /** finalize(bytes32 id) — settles the split after the window closes */
  finalize: 'finalize',
  /** getIntent(bytes32 id) -> Intent struct */
  getIntent: 'getIntent',
  /** intentsOf(address) -> bytes32[] */
  intentsOf: 'intentsOf',
} as const;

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
