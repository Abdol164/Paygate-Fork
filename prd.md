# PayGate PRD: payment intents for tUSD8 on Aevum

As of Dec 7, 2026. Source of truth: the Claude Doc at https://claude.ai/artifact/FCAZPuSHHb8WegQtDxD1nM (this file is a Markdown export of it; the two diagrams in the doc are rewritten here as text).

PayGate is a payment-intent protocol for tUSD8 on Aevum Testnet, built as one deployable kit: a merchant creates an intent first, the customer pays against it, and the contract ties the payment to that intent for good. We ship it with split settlement, refund windows, subscription pulls, spending mandates for payment agents and a four-line React `<PayButton />`, for the QDay Aevum Builder Challenge (submissions close Dec 11, 08:00 UTC).

## Overview

**Problem.** Other submissions will be checkout pages. A checkout page is one app; a protocol is what many apps build on. On a new chain the missing piece is shared payment plumbing, so PayGate is that plumbing.

**Users.** Merchants and developers integrating payments on Aevum (via the contract or `<PayButton />`), customers paying or subscribing with tUSD8, marketplaces that take a platform fee, and agents that pay within a spending mandate.

**Prior art, stated plainly.** Payment intents, scheduled charges and refunds already exist on other chains: Base's [Commerce Payments Protocol](https://docs.base.org/get-started/accept-payments) (authorize, capture, void, refund), the [Coinbase Commerce Onchain Payment Protocol](https://github.com/scionx-io/commerce-onchain-payment-protocol), [ERC-8191](https://ethereum-magicians.org/t/erc-8191-onchain-recurring-payments/27946) for recurring payments and [ERC-8214](https://eips.ethereum.org/EIPS/eip-8214) for installments. These were read from search summaries, not full specs. PayGate's claim is narrower and true: the first such kit on Aevum, with all four flows in one contract set, a drop-in button, and a public attack-test gallery. The README credits these projects.

**Chain facts (from the challenge page, starter guide, QDay wiki and the live RPC).** Aevum Testnet chain id 44005; tUSD8 is an ERC-20 with 6 decimals at `0x456569838f1d43009A91ebA4263147Afd7233483`; the faucet is at faucet.qday.info with an on-chain cooldown per address. The node is cdk-erigon (Polygon CDK): it runs Shanghai but rejects Cancun opcodes (TSTORE, MCOPY). Gas price is 1 gwei and the block gas limit 30M. Source is verified on Blockscout at https://explorer-test.qday.info/api. QDay mainnet launches in February.

## Judging map

QDay scores 100 points across seven criteria; innovation (20) is the largest, and safety, utility, technical quality and UX are 15 each. Every item we build maps to one of them. The criteria reward agentic payments with budget caps, expiry and revocation, so the spending mandate and payment agent are in scope.

| Criterion | Points | What earns it in PayGate |
| --- | --- | --- |
| Innovation and originality | 20 | First payment-intent kit on Aevum; four flows in one contract set; prior art credited so the claim stays honest; an agent pays intents under a spending mandate the payer can cap and revoke |
| User experience and presentation | 15 | Merchant dashboard, pay page, `<PayButton />` in four lines, clear status chips (PENDING, PAID, FINALIZED) |
| Technical quality and platform integration | 15 | Deployed on Aevum Testnet with tUSD8, verified addresses and tx hashes, tests run in CI-style `npm test`, indexed events; mandates give scoped spenders, budgets and expiry |
| Real-world utility | 15 | The flows merchants actually need: invoice, marketplace split, subscription, refund policy, and agents paying on a user's behalf; the README covers distribution and a path to mainnet |
| Safety, trust and controls | 15 | Reentrancy guards, fee cap, no admin access to funds, an attack gallery of tests with a pass table in the README; mandates with a cap per period, an expiry and one-call revoke |
| A clear, well-structured demo | 10 | Five scenes in 3 minutes, each ending on an on-chain transaction |
| Documentation | 10 | README with problem, architecture, workflows, API reference, environment variables, testnet addresses, tech, assumptions, limits, roadmap, and the "do X, see Y" run steps |

## Scope

The build is cut to what two people can finish, test and demo by Dec 10. Core flows ship first; anything conditional or stretch waits until the core is green.

| Bucket | Item |
| --- | --- |
| In | Payment intents: create, pay, cancel, expire, with a metadata hash and an expiry |
| In | Split settlement: up to 5 recipients in basis points, platform fee 3% by default, hard cap on the fee |
| In | Refund window: payer refund inside the window, merchant partial refunds, permissionless finalize after the window |
| In | Subscriptions: plan, subscribe, permissionless pull on schedule, failed pulls emit events instead of reverting, cancel any time |
| In | Spending mandate and payment agent: a payer lets an agent pay intents within a cap per period, until an expiry, revocable at any time; a Node agent pays within it and logs refusals |
| In | Merchant dashboard, pay page, subscribe page, `<PayButton />` |
| In | Hardhat tests including the attack gallery, deploy script, README, 3-minute demo video |
| Conditional | EIP-712 signed intents so merchants create intents without gas. In only if the Day 1 spike shows signature checks work on Aevum; otherwise merchants call `createIntent` directly |
| Cut | Merkle root of metadata (replaced by a plain metadata hash), ERC-1271 contract merchants, multi-token support, upgradeability, dispute arbitration, off-ramp |
| Stretch | Docker image of the demo |

## Demo script

The demo runs 3 minutes in five scenes, and each scene ends on a transaction hash opened in the Aevum explorer. Demo intents use a 60-second refund window and a 60-second subscription interval so every state change happens on camera; the UI labels these as demo values.

| Time | Screen | What happens | Proof shown |
| --- | --- | --- | --- |
| 0:00 to 0:25 | Merchant dashboard | Merchant creates a 0.10 tUSD8 intent with an expiry, a 60 s refund window and a platform split; gets a pay link; intent shows PENDING | `IntentCreated` event |
| 0:25 to 1:00 | Customer pay page | Customer opens the link and pays; intent flips to PAID; after the window anyone calls finalize and 48.5 goes to the merchant, 1.5 to the platform | `IntentPaid`, `IntentFinalized`, two balances |
| 1:00 to 1:35 | Subscription | Customer approves tUSD8 once and subscribes at 0.05 tUSD8 every 60 s; first pull runs; then the allowance is drained and the next pull emits a failure event without reverting | `PullSucceeded`, `PullFailed` |
| 1:35 to 2:15 | Refund and integration | Customer pays a second intent and refunds inside the window; funds return; then the four-line `<PayButton />` snippet is shown working on a plain page | `IntentRefunded`, the snippet |
| 2:15 to 3:00 | Agent under a spending mandate | Payer grants the agent a mandate capped at 0.10 tUSD8 per hour; the agent pays an intent and prints its fulfilment message; the payer revokes; the agent's next payment is refused on-chain and the agent logs the refusal | `MandateGranted`, `MandatePaid`, `MandateRevoked`, the reverted call |

## Architecture

The doc shows this as a diagram: 2 contract modules, 1 token, 3 clients, plus the agent.

```
 Merchant dashboard ─┐                       ┌─> tUSD8 (ERC-20, 6 dec)
 Pay / subscribe page ┼──> PayGate.sol ──────┤      0x4565…3483
 <PayButton />  ──────┘     (intents, split, │
                            refund, mandates)└─> recipients (merchant, platform, splits)
 Payment agent (Node) ──> payWithMandate()
 Anyone ───────────────> finalize() / pull()
                       Subscriptions module ──> tUSD8 pulls from subscriber allowance
 Event watcher (agent) <── reads events only
```

Merchants and customers reach PayGate through the dashboard, the pay page or `<PayButton />`; anyone can call finalize and pull, so no server of ours has to be online. The optional watcher only reads events.

## Contract spec

One `PayGate` contract holds intents and payments; a `Subscriptions` module in the same repo handles plans and pulls. Both use tUSD8's 6 decimals, SafeERC20 transfers and OpenZeppelin's `ReentrancyGuard`. Values marked "proposed" are design decisions to confirm in review, not facts from the challenge.

### Intent

Fields: `id` (bytes32), `merchant`, `token`, `amount`, `metadataHash`, `expiry`, `refundWindow` (seconds; 0 means settle at payment), `payerRefundable` (bool), recipients with basis points (up to 5, summing to 10,000), `payer`, `paidAt`, `refunded`, `status`.

States: `Pending`, `Paid`, `Finalized`, `Refunded`, `Cancelled`, `Expired`. A pending intent becomes `Cancelled` (merchant) or `Expired` (after `expiry`); a paid intent becomes `Refunded` or `Finalized`.

| Rule | Behavior |
| --- | --- |
| Paying | Anyone pays the exact `amount` once, before `expiry`. The contract measures its balance change and reverts if it differs, so fee-on-transfer tokens are rejected. |
| Settlement | `refundWindow` 0: split at payment, status `Finalized`. Otherwise funds stay in the contract until `paidAt + refundWindow`; then anyone calls `finalize`. |
| Payer refund | Only if `payerRefundable`, inside the window, for the remaining amount. |
| Merchant refund | Partial or full, any time before finalize, up to the remaining amount. |
| Rounding | Each recipient after the first gets `floor(net × bps / 10,000)`; the first recipient (the merchant) gets the remainder. |
| Platform fee | Default 300 bps (3%) set by the owner; per-intent override capped at 1,000 bps (proposed). |

### Subscription

A plan holds `merchant`, `token`, `amount`, `interval`, `maxFailures` (default 3, proposed) and the same split rules. A subscriber approves an allowance once and calls `subscribe`, which runs the first pull immediately.

- `pull(subId)` can be called by anyone once `nextDue` has passed. It checks balance and allowance first.
- If either is short, it emits `PullFailed` with a reason, adds 1 to `failures` and does not revert. At `maxFailures` the subscription becomes `Lapsed`.
- On success it splits the payment, resets `failures` and sets `nextDue` to the previous due time plus one interval, or to now if that is already in the past. Missed periods are never charged retroactively.
- The subscriber can `cancel` at any time.

### Spending mandate

A payer grants a mandate to a spender address (an agent): `spender`, `capPerPeriod` in tUSD8, `period`, `expiry` and an optional merchant allowlist. The spender pays intents from the payer's allowance through `payWithMandate(mandateId, intentId)`.

- A payment that would take the period's spending over `capPerPeriod` reverts; spending resets each period.
- A payment after `expiry`, after `revoke`, or to a merchant not on the allowlist reverts.
- The payer calls `revoke(mandateId)` at any time; it takes effect in the same block.
- Events: `MandateGranted`, `MandatePaid`, `MandateRevoked`, each indexing the mandate id, payer and spender, so the audit trail is on-chain.

If Dec 9 runs short, the subscription plan stands in for the mandate (amount per interval is the cap, cancel is revoke) with only an expiry added.

### Events

`IntentCreated`, `IntentPaid`, `IntentRefunded`, `IntentFinalized`, `IntentCancelled`, `IntentExpired`, `PlanCreated`, `Subscribed`, `PullSucceeded`, `PullFailed`, `SubscriptionCancelled`, `SubscriptionLapsed` (plus the three mandate events above). Each indexes the intent or subscription id and the merchant, so a backend can filter without scanning.

### Access control

The owner (two-step transfer) can set the default platform recipient and fee and pause creation of new intents and plans. The owner has no function that moves user funds; tokens move only along the rules above.

## Requirements and attack gallery

A flow counts as done only when its happy path and its attacks pass in Hardhat and its transaction is visible on Aevum Testnet. The attack gallery is also the safety evidence: the README publishes the table below with a pass or fail per row, so a judge can run `npm test` and check it.

### Done means

1. A merchant can create, cancel and let expire an intent, and every state change emits an event.
2. A customer can pay an intent once; payouts equal the amount exactly and the contract holds zero after finalize.
3. A payer can refund inside the window when the intent allows it; a merchant can refund part or all before finalize.
4. A subscriber can subscribe, be pulled on schedule, fail without a revert, lapse after the failure limit, and cancel at any time.
5. A payer can grant an agent a mandate; the agent can pay within the cap and before expiry, and nothing after the payer revokes.
6. The demo runs on the deployed Aevum contract with tUSD8, with addresses and transaction hashes listed in the README.
7. `<PayButton />` works on a plain page with four lines of integration code.

### Attack gallery

| Attack | Expected result |
| --- | --- |
| A malicious token re-enters during pay, refund or finalize | Second call reverts; balances unchanged |
| Pay the same intent twice | Second payment reverts |
| Pay after expiry | Reverts |
| Pay with the wrong amount, or with a fee-on-transfer token | Reverts |
| Payer refunds after the window closes | Reverts |
| Merchant refunds more than the remaining amount | Reverts |
| Payer refunds, then someone calls finalize | Finalize reverts; no second payout |
| Finalize before the window ends, or twice | Reverts both times |
| Splits that do not sum to 10,000 bps, more than 5 recipients, or a fee above the cap | Reverts at creation |
| Odd amounts such as 1 unit and 33.333333 tUSD8 | Payouts sum to the amount exactly; no dust left |
| Pull before due, after cancel, or after missed periods | No charge, no back-charging |
| Pull with too little allowance or balance | `PullFailed` emitted, no revert; lapse at the limit |
| Non-owner changes the fee; owner tries to move user funds | First reverts; the ABI has no function for the second |
| Agent pays more than the mandate's cap for the period | Reverts |
| Agent pays after the mandate expires or after the payer revokes it | Reverts |
| Agent pays a merchant not on the allowlist, or someone other than the spender uses the mandate | Reverts |

## Risks and spikes

The firmest technical constraint is the EVM version: Aevum runs Shanghai and rejects Cancun opcodes, so every contract compiles with evmVersion shanghai. QDay describes itself as post-quantum and EVM-compatible; Ethereum's post-quantum proposals include [making the ecrecover precompile return its failure value](https://arxiv.org/pdf/2611.25663) for new account types, but QDay's docs say ecrecover behaves as on Ethereum and post-quantum precompiles arrive only in Phase 2, so the EIP-712 spike is a quick confirmation.

| Risk | Spike or rule | Fallback | When |
| --- | --- | --- | --- |
| EIP-712 or `ecrecover` behaves differently on chain 44005 | Deploy a 20-line verifier and check a MetaMask-signed message | Drop gasless intents; merchants call `createIntent` | Dec 7 |
| tUSD8 differs from a plain ERC-20 (hooks, approvals, decimals) | Read the token and starter kit; test `approve`, `transferFrom` and balance deltas | Adjust the balance-delta check and tests | Dec 7 |
| Compiler target or OpenZeppelin version uses an opcode Aevum lacks | Deploy a trivial `ReentrancyGuard` contract with the real toolchain | Compile with evmVersion shanghai (RPC test on Dec 7: PUSH0 works, TSTORE and MCOPY are invalid opcodes); use ReentrancyGuard, not ReentrancyGuardTransient | Dec 7 |
| Faucet has an on-chain cooldown per address and no stated amount, so gas may run short | Check the limit on the faucet page; claim from every team address today; budget deploys | Deploy once; reuse the contract for the demo | Dec 7 |
| Four flows do not fit in four days | Gate at end of Dec 9: deployed intent, split and refund | Cut subscriptions to plan, subscribe and pull without lapse | Dec 9 |
| Judges see it as a copy of Base's protocol | Credit prior art in the README; lead with Aevum-first and the attack gallery | None needed if stated plainly | Dec 10 |
| Submission portal slow near the deadline | Submit on Dec 10, not Dec 11 | Edit the entry if the form allows it | Dec 10 |
| Neither the starter guide nor the challenge page states license or credit rules | Ask on the Discord server during office hours (weekdays 02:00 to 10:00 UTC) | Default to MIT and credit all reused code and prior art in the README | Dec 7 |
| Mandate and agent overload the contracts lane on Dec 9 | The Dec 9 gate still covers only intent, split and refund | Subscription plan stands in for the mandate with an expiry added; the agent ships on Dec 10 before the freeze | Dec 9 |

## Build plan

PayGate is the primary build and is submitted on Dec 10; Undertow runs alongside as a side-track with its own gate on Dec 9. Tanta leads the contracts and the spending mandate; Abdol leads the frontend, the payment agent and the Undertow spike.

The doc shows this as a timeline diagram (PayGate lanes, Undertow side-track, 2 gates):

| Day (UTC) | Contracts lane (Tanta) | Frontend / agent lane (Abdol) | Gate |
| --- | --- | --- | --- |
| Dec 7 | Spikes (EIP-712, tUSD8, toolchain), repo scaffold | Register, faucet, ask organisers on Discord | Spikes done |
| Dec 8 | Intent struct, pay(), split settlement | Frontend scaffold, wallet connect | |
| Dec 9 | Refund window, tests, deploy + verify, subscriptions, spending mandate | Merchant dashboard; Undertow checkpoint | Gate: PayGate core deployed |
| Dec 10 | Remaining tests | Pay/subscribe pages, PayButton, payment agent, README, demo video, live deployment | Feature freeze 12:00; submit by 20:00 |
| Dec 11 | Confirm entry, push nothing | | Deadline 08:00 |

Three rules protect PayGate:

- If the Dec 9 gate is missed (deployed intent, split and refund), everyone moves to PayGate and Undertow pauses.
- No new features after 12:00 UTC on Dec 10; the rest of that day is README, video and submission.
- Nothing is pushed after submitting, so the judged version is the one in the README.

## Submission checklist

QDay requires four things: public open-source code with verified contract source, evidence of Aevum integration, a live deployment, and project documentation. Submissions close Dec 11 at 08:00 UTC (09:00 in Nigeria), so the target is to submit on Dec 10 by 20:00 UTC. The top 5 present in a 3 to 5 minute live video call at Demo Day, Dec 15 at 06:00 UTC, where winners are also announced.

- [ ] Dec 7: register on DoraHacks, add Aevum Testnet (chain 44005), claim tQDAY and tUSD8 from the faucet on every team address, download the starter kit
- [ ] Dec 7: the starter guide has no FAQ, so ask the organisers on Discord about the license, crediting reused code and a recorded-video fallback; note the answers here
- [ ] Dec 9: contracts deployed to Aevum Testnet; addresses in the README
- [ ] Dec 9: contract source verified on the Aevum explorer (Blockscout)
- [ ] Dec 10: repository public, with the license the organisers confirm, clean, readable code, and no keys or .env files anywhere in its history
- [ ] Dec 10: README has the problem, architecture, workflows, API reference, technologies, assumptions, limits, roadmap and path to mainnet, prior-art credits and "do X, see Y" run steps
- [ ] Dec 10: live deployment reachable (hosted demo, or a Docker image that runs the app)
- [ ] Dec 10: Aevum evidence listed: contract addresses and the transaction hashes shown in the demo
- [ ] Dec 10: all team members listed and registered on DoraHacks
- [ ] Dec 10: 3-minute demo video recorded on the deployed contract, five scenes including the agent under a spending mandate; the link works without login
- [ ] Dec 10: entry submitted on DoraHacks and confirmed visible
- [ ] Dec 11: deadline 08:00 UTC; nothing new is pushed after the submission
- [ ] Dec 15, 06:00 UTC: Demo Day; be ready for the top-5 live call (3 to 5 minutes) with a script, funded wallets, the app open and the recorded video as a fallback
