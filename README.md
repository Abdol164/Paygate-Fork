# PayGate

Payment-intent protocol for **tUSD8** on **QDay Aevum Testnet** (Chain ID `44005`), built for the QDay Aevum Builder Challenge #1.

## Flows

1. **Payment Intents** — on-chain creation, exact balance-delta payment, cancellation, and expiry.
2. **Split Settlement** — up to 5 basis-point recipients with a capped platform fee (default 300 bps, hard cap 1,000 bps) and dust-free rounding.
3. **Refund Window** — optional held settlement window with payer self-refunds, merchant partial refunds, and permissionless `finalize`.
4. **Subscriptions** — recurring tUSD8 pull plans where insufficient allowance/balance emits `PullFailed` instead of reverting, with automatic lapse and zero retroactive back-charging.
5. **Spending Mandates & Payment Agent** — scoped per-period tUSD8 budgets, expiry, optional merchant allowlist, and single-block revocation (`payWithMandate`).

## Quick Start

```bash
# 1. Configure environment (never commit .env)
cp .env.example .env

# 2. Compile contracts (solc 0.8.24, evmVersion: shanghai) & run all 33 unit + attack-gallery tests
npm test

# 3. Deploy & verify on QDay Aevum Testnet (requires funded DEPLOYER_PRIVATE_KEY in .env)
npm run deploy:aevum
npm run verify:aevum

# 4. Run Day-1 Aevum Testnet spikes
npm run spike:guard
npm run spike:tusd8
npm run spike:eip712

# 5. Start frontend (Vite + React + viem on chain 44005)
npm run app:dev
```

## Attack Gallery Pass Table (`npm test`)

Verified by `test/attack-gallery.test.js` (`hardhat test`):

| # | Attack | Expected Result | Status |
| --- | --- | --- | --- |
| 01 | A malicious token re-enters during `pay`, `refund` or `finalize` | Second call reverts; balances unchanged | PASS |
| 02 | Pay the same intent twice | Second payment reverts | PASS |
| 03 | Pay after expiry | Reverts | PASS |
| 04 | Pay with the wrong amount, or with a fee-on-transfer token | Reverts (`ExactAmountRequired`) | PASS |
| 05 | Payer refunds after the window closes | Reverts (`RefundWindowClosed`) | PASS |
| 06 | Merchant refunds more than the remaining amount | Reverts (`InvalidRefundAmount`) | PASS |
| 07 | Payer refunds, then someone calls `finalize` | `finalize` reverts; no second payout | PASS |
| 08 | Finalize before the window ends, or twice | Reverts both times | PASS |
| 09 | Splits that do not sum to 10,000 bps, more than 5 recipients, or a fee above the cap | Reverts at creation | PASS |
| 10 | Odd amounts such as `1` unit and `33.333333` tUSD8 | Payouts sum to the amount exactly; zero dust left | PASS |
| 11 | Pull before due, after cancel, or after missed periods | No charge, no retroactive back-charging | PASS |
| 12 | Pull with too little allowance or balance | `PullFailed` emitted, no revert; lapses at `maxFailures` | PASS |
| 13 | Non-owner changes the fee; owner tries to move user funds | First reverts; ABI exposes zero admin fund-transfer paths | PASS |
| 14 | Agent pays more than the mandate's cap for the period | Reverts (`MandateCapExceeded`) | PASS |
| 15 | Agent pays after the mandate expires or after the payer revokes it | Reverts (`MandateExpired` / `MandateIsRevoked`) | PASS |
| 16 | Agent pays a merchant not on the allowlist, or someone other than the spender uses the mandate | Reverts (`MerchantNotAllowed` / `NotMandateSpender`) | PASS |

## Network Reference (Aevum Testnet)

| Item | Value |
| --- | --- |
| Chain ID | `44005` (`0xABE5`) |
| RPC | `https://rpc-test.qday.info` |
| Explorer | `https://explorer-test.qday.info` |
| tUSD8 (6 decimals) | `0x456569838f1d43009A91ebA4263147Afd7233483` |
| EVM target | `shanghai` (`solc 0.8.24`, zero Cancun opcodes) |

## Prior Art

PayGate builds on ideas explored on other EVM networks, adapted for Aevum Testnet (`tUSD8`) as a single self-contained kit:
- Base Commerce Payments Protocol & Coinbase Commerce Onchain Payment Protocol
- ERC-8191 (Onchain Recurring Payments) & ERC-8214 (Installments)

## License

MIT (see [LICENSE](./LICENSE)).
