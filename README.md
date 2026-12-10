# PayGate

**Payment intents for tUSD8 on QDay Aevum.** A payment becomes an object on chain — a fixed
amount, a named recipient, an expiry, a refund window and a settlement split. Humans pay it from a
link. Agents pay it inside a mandate they cannot exceed.

Built for Aevum Builder Challenge #1 · chain 44005 · settles in tUSD8.

**Live demo: <https://paygate.brimble.app>**
· [embed example](https://paygate.brimble.app/embed.html)
· [repository](https://github.com/tantasui/paygate)

---

## The problem

A token transfer is a fact with no context. It does not say what was being paid for, to whom the
money is owed, when the offer lapses, or what happens if the buyer wants out. Merchants rebuild that
context off chain in a database, and the two drift apart.

Agent payments make this worse. Handing an autonomous agent a wallet means handing it everything in
that wallet. There is no on-chain notion of "you may spend this much, on these, until then."

PayGate puts the agreement on chain with the money.

## How it works

```
merchant                      payer / agent                  chain
────────                      ─────────────                  ─────
createIntent(...)  ─────────▶                          PENDING   amount, recipient, expiry fixed
                              opens pay link
                              pay(id)        ─────────▶ PAID      funds held, refund window open
                                                        ├─ refund(id)   ─▶ REFUNDED
                                                        └─ finalize(id) ─▶ FINALIZED  split paid out
                              (no payment before expiry) ────────▶ EXPIRED
```

Five states, no others. Every screen in the app renders the same five.

### Workflows

| Workflow | What happens |
|---|---|
| **One-off payment** | Merchant creates an intent, shares the link, payer pays. Funds sit in the contract through the refund window, then settle to the split. |
| **Split settlement** | Up to 5 recipients in basis points, plus a platform fee with a hard 10% cap. Rounding dust goes to the first recipient, never lost. |
| **Refund window** | The payer can pull back in full; the merchant can refund part. After the window, `finalize` settles and the intent is immutable. |
| **Subscriptions** | A plan with a cadence. Each cycle pulls one payment. A failed pull emits `PullFailed` and retries rather than reverting, then lapses after repeated failure. |
| **Agent mandate** | A spender capped by amount, expiry and revocability. The agent pays intents within it and can never exceed it. |

## Architecture

```
contracts/
  PayGate.sol          intents, payment, splits, refunds, finalisation
  Subscriptions.sol    plans, mandates, pull cycles, lapse handling
  spikes/              throwaway probes that answered the Day-1 unknowns
scripts/
  balances.js          tQDAY + tUSD8 across every role account
  fund.js              fan funds out from one faucet-eligible address
  gen-abi.js           regenerates app/src/lib/abi.ts from the artifacts
  deploy.js, verify.js deploy to Aevum (Cancun-opcode scan first), verify on Blockscout
  create-plan.js       the demo subscription plan
  keeper.js            pulls due subscription charges
agent/
  index.js             the payment agent: pays via payWithMandate, refuses and explains
  mandate.js           grant / show / revoke the mandate; create demo intents
  chain.js             shared chain + key handling
app/
  src/pages/           Overview · Merchant · Pay · Subscribe · Embed
  src/components/      UI primitives and <PayButton />
  src/hooks/           wallet, contract reads/writes, balances, countdown
  src/styles/tokens.css  the whole visual language, one file
```

The frontend's ABI is **generated from the compiled contracts** (`npm run abi`, chained onto
`npm run compile`), so the UI types follow the contracts instead of drifting from them. The contract
surface the UI expects is declared in one place, `app/src/lib/paygate-interface.ts`.

## What we learned about Aevum

Three spikes were run against the live chain before a line of product code was written. All three
passed, and two results changed the design:

| Finding | Evidence | Consequence |
|---|---|---|
| Aevum runs **Shanghai**, not Cancun — `TSTORE`/`MCOPY` are invalid opcodes | `GuardProbe` deployed, 0 Cancun opcodes in bytecode | `evmVersion: "shanghai"`; plain `ReentrancyGuard`, never the transient variant |
| **tUSD8 supports EIP-2612 permit** | live `DOMAIN_SEPARATOR` `0x7838e6c4…8022` | Paying can be a single signature — no separate approval transaction |
| tUSD8 is a clean 6-decimal ERC-20 | 1000 requested → 1000 received, bool returns, net deployer delta 0 | No fee-on-transfer; the balance-delta check still ships as defence |
| EIP-712 `ecrecover` matches client signing | recovered signer identical from both `ethers` and `viem` | Gasless signed intents are viable |
| Gas costs ~0.003 tQDAY per deploy at 1 gwei | measured on chain | Gas is not the scarce resource; **tUSD8 is**, at 1/day from the faucet |

Deployed probe addresses and the token findings are recorded in [`deployments/aevum.json`](deployments/aevum.json).

## Run it

```bash
git clone https://github.com/tantasui/paygate && cd paygate
npm install
cp .env.example .env          # fill in the role keys
npm run compile               # compiles contracts, regenerates the app ABI
npm test                      # 33 contract + attack-gallery tests
npm run deploy:aevum          # deploy PayGate + Subscriptions to Aevum (needs DEPLOYER_PRIVATE_KEY)
npm run verify:aevum          # verify source on Blockscout
npm run plan:aevum            # create the demo subscription plan
npm --prefix app install
npm run app:dev               # http://localhost:5173
```

### Getting testnet funds

The faucet at [faucet.qday.info](https://faucet.qday.info/en) gives **5 tQDAY** and **1 tUSD8** per
claim with a 24-hour cooldown — but **only to an address that already holds ETH, USDT or USDC on
Ethereum mainnet**. Fresh addresses are refused. Claim to one eligible address, then spread it:

```bash
npm run balances                                   # who holds what
npm run fund -- --gas 0.5 --token 0 --yes          # gas to every role
npm run fund -- --to customer,subscriber,agent --gas 0 --token 0.25 --yes
```

### Deploying the demo

```bash
npm run app:build
brimble deploy paygate --dir app/dist   # the live demo, https://paygate.brimble.app
npm run deploy                          # alternative: publish to a gh-pages branch
```

GitHub Actions is unavailable on this account, so the site is built locally and
pushed as files; Pages serves the branch directly. `vercel.json` is in the repo
for a Vercel deploy instead — the build is host-agnostic because asset paths are
relative and routing is hash-based.

### Network

| | |
|---|---|
| Network | QDay Aevum Testnet |
| Chain ID | 44005 (`0xABE5`) |
| RPC | `https://rpc-test.qday.info` |
| Explorer | `https://explorer-test.qday.info` |
| tUSD8 | `0x456569838f1d43009A91ebA4263147Afd7233483` · 6 decimals |

## Limits, honestly

- **Testnet only.** Nothing here has been audited and it must not hold real money.
- **Demo timings are compressed** — a 60-second refund window and a 60-second subscription cycle, so
  a full lifecycle fits in a three-minute demo. Production values would be days.
- **Subscription pulls need a caller.** There is no on-chain scheduler; `npm run keeper` (or any
  cron) triggers each cycle. A missed trigger delays a pull; missed periods are not back-charged.
- **Split recipients are capped at 5** to bound gas on settlement.
- **Aevum is Shanghai, not Cancun.** `TSTORE` and `MCOPY` are invalid opcodes on this chain, so the
  contracts compile with `evmVersion: "shanghai"` and use the plain `ReentrancyGuard`. A default
  solc target would emit `MCOPY` and the deployment would fail.
- **QDay's ERC-4337 setup is not published for this testnet**, so there is no account abstraction and
  no sponsored transactions. A payer needs tQDAY for gas today.
- **The platform fee is owner-settable** up to a hard 10% cap written into the contract. The owner
  has no function that can move or custody user funds — only fee parameters and pausing new intents.
- **Amounts in the demo are small** (0.01–0.10 tUSD8) because the faucet gives 1 tUSD8 a day. The
  contract handles any amount; the demo is poor, not the protocol.

## Deployments (Aevum testnet, chain 44005)

| Contract | Address | Source | Deploy tx |
|---|---|---|---|
| PayGate | [`0x7B75F0D8BE6080891C75984331EB9D89702C2ecf`](https://explorer-test.qday.info/address/0x7B75F0D8BE6080891C75984331EB9D89702C2ecf) | [verified](https://explorer-test.qday.info/address/0x7B75F0D8BE6080891C75984331EB9D89702C2ecf#code) | [0x599486c5…](https://explorer-test.qday.info/tx/0x599486c56e691b730cc9bc3730242e0ff00541380542c6fa410be05f3d29f60d) |
| Subscriptions | [`0xDb0bCf8559f5F86F116d6039749A9C44ef2758F0`](https://explorer-test.qday.info/address/0xDb0bCf8559f5F86F116d6039749A9C44ef2758F0) | [verified](https://explorer-test.qday.info/address/0xDb0bCf8559f5F86F116d6039749A9C44ef2758F0#code) | [0x87b0dace…](https://explorer-test.qday.info/tx/0x87b0dacef3e003000e2482f0e36671269cfd7c7ae480d659f56a4b340660cbc3) |
| tUSD8 (QDay) | `0x456569838f1d43009A91ebA4263147Afd7233483` | — | — |

Demo plan: `0x76299bb5d2c809b1ccfaba139b76e9de90310d3f81d15aebd6fc1d0d94979cc9` (0.01 tUSD8 every 60 s).

**Live end-to-end run** (`node scripts/e2e-aevum.js --yes`, 2026-12-09):

| Step | Tx |
|---|---|
| createIntent (70/30 split) | [0x94ed954f…](https://explorer-test.qday.info/tx/0x94ed954f6a3d8e899017891fe4c58629f57e9ed09535c354746d9d17193207a7) |
| approve tUSD8 | [0x7715e44f…](https://explorer-test.qday.info/tx/0x7715e44fdd259f5428fbb3167c192b35032e12d7a6cb3da97fc101c17dcb1d09) |
| pay A | [0x07595618…](https://explorer-test.qday.info/tx/0x075956186264abe87860ec06e6cda1f13ade4ba338f54e37fbbf145ac8dcee1d) |
| createIntent | [0x8b992830…](https://explorer-test.qday.info/tx/0x8b99283024ba4be9b0ef7436b7563afde948577ea9af9c14cb93b3669f03859d) |
| pay B | [0xdfca46d6…](https://explorer-test.qday.info/tx/0xdfca46d61c48275814a1bedd557e7a57906479a644776b8bb808fc0ad8177bce) |
| refund B | [0x09c34be6…](https://explorer-test.qday.info/tx/0x09c34be697083fa159fa3f32b8e3faa964725be5f8d9a4343066f352972775b4) |
| finalize A | [0xb2f8b76b…](https://explorer-test.qday.info/tx/0xb2f8b76b370a45e818f1542c6ef270f3887052dac2b7c691ebacb30369d01c84) |

Intent A (0.02 tUSD8, 70/30 split) finalized: merchant received 0.01358, partner 0.00582 — 97% after
the 3% platform fee, split exactly 70/30. Intent B (0.01) was paid and refunded in full.

## Contract API

> Addresses are in the Deployments table above and in [`deployments/aevum.json`](deployments/aevum.json). The ABIs the app uses are generated from these contracts
> (`npm run abi`).

### PayGate — intents, splits, refunds, mandates

| Function | Caller | Effect |
|---|---|---|
| `createIntent(merchant, amount, expiresAt, refundSeconds, recipients[], bps[], reference)` | merchant | Creates a `Pending` intent and returns its `bytes32` id. Empty `recipients` means 100% to the merchant. Up to 5 recipients; `bps` must sum to 10,000 |
| `createIntent(CreateIntentParams)` | merchant | Same, with an explicit id, metadata hash and optional custom fee (≤ 10%) |
| `pay(id)` | payer | Pulls exactly `amount` tUSD8 (balance-delta checked). With a refund window → `Paid`; without → settles at once → `Finalized` |
| `refund(id)` | payer | Full refund inside the window, if the intent allows payer refunds → `Refunded` |
| `merchantRefund(id, amount)` | merchant | Full or partial refund inside the window |
| `finalize(id)` | anyone | After the window, settles fee + split → `Finalized` |
| `cancel(id)` | merchant | Cancels an unpaid intent → `Cancelled` |
| `expire(id)` | anyone | Marks an unpaid intent past its expiry → `Expired` |
| `grantMandate(mandateId, spender, capPerPeriod, period, expiry, allowedMerchants[])` | payer | Lets `spender` (an agent) pay intents from the payer's allowance, capped per period, until `expiry`, optionally only to listed merchants. `mandateId = 0x0` derives one |
| `payWithMandate(mandateId, intentId)` | spender | Pays an intent under the mandate; reverts if over the cap, expired, revoked, wrong spender or merchant not allowed |
| `revoke(mandateId)` | payer | Ends the mandate, effective the same block |
| `getIntent(id)` · `getIntentSplits(id)` · `intentsOf(merchant)` | view | Intent struct, its split, a merchant's intent ids |
| `getMandate(id)` · `isMerchantAllowed(id, merchant)` · `mandatesOfPayer(a)` · `mandatesOfSpender(a)` | view | Mandate incl. `remainingInPeriod` |
| `setPlatformFee(recipient, feeBps)` | owner | Fee parameters only — capped at `MAX_PLATFORM_FEE_BPS` (10%) |
| `pause()` / `unpause()` | owner | Stops *new* intents and mandates. Existing intents stay payable, refundable and finalisable |
| `transferOwnership(a)` → `acceptOwnership()` | owner, then `a` | Two-step handover (Ownable2Step): nothing changes until the new owner accepts |
| `token()` · `platformFeeRecipient()` · `defaultPlatformFeeBps()` · `paused()` · `owner()` · `MAX_PLATFORM_FEE_BPS` · `MAX_RECIPIENTS` · `BPS_DENOMINATOR` | view | The parameters the contract was deployed with, readable by anyone |

**Statuses:** `Pending · Paid · Finalized · Refunded · Expired · Cancelled`.

**Events:** `IntentCreated`, `IntentPaid`, `IntentRefunded`, `IntentFinalized`, `IntentCancelled`,
`IntentExpired`, `MandateGranted`, `MandatePaid`, `MandateRevoked`, `PlatformFeeUpdated`,
`Paused`, `Unpaused`, `OwnershipTransferStarted`, `OwnershipTransferred`.

**Reverts (custom errors).** Creating an intent: `InvalidAmount`, `InvalidExpiry`,
`IntentAlreadyExists`, `InvalidSplitCount`, `InvalidSplitLengthMismatch`, `InvalidSplitBps`,
`InvalidSplitSum`, `FeeAboveCap`, `ZeroAddress`. Moving one through its lifecycle:
`IntentNotFound`, `InvalidIntentStatus`, `IntentIsExpired`, `IntentNotExpired`, `NotMerchant`,
`NotPayer`, `ExactAmountRequired`, `PayerRefundDisabled`, `RefundWindowClosed`,
`RefundWindowActive`, `InvalidRefundAmount`. Mandates: `MandateAlreadyExists`, `MandateNotFound`,
`InvalidPeriod`, `NotMandateSpender`, `NotMandatePayer`, `MandateIsRevoked`, `MandateExpired`,
`MerchantNotAllowed`, `MandateCapExceeded`.

Inherited, and reachable: `EnforcedPause` (while paused), `OwnableUnauthorizedAccount` (an owner-only
call from another address), `ReentrancyGuardReentrantCall`, `SafeERC20FailedOperation` (the token
itself refused the transfer).

**Owner powers, stated plainly:** the owner can change the fee recipient and the fee (up to a 10%
cap written into the contract) and can pause new intents. There is no function — not one — that
lets the owner move, withdraw or redirect a user's funds.

### Subscriptions — plans and pull cycles

| Function | Caller | Effect |
|---|---|---|
| `createSimplePlan(amount, interval, maxFailures, metadataHash)` | merchant | A plan paying 100% to the merchant. `maxFailures = 0` means the default, 3 |
| `createPlan(CreatePlanParams)` | merchant | A plan with a split and optional custom fee |
| `setPlanActive(planId, active)` | merchant | Opens or closes a plan to new subscribers |
| `subscribe(planId)` | payer | Takes the first charge now and schedules the next at `now + interval` |
| `pull(subId)` | anyone | Collects one due charge. Short on balance or allowance → emits `PullFailed` and returns `false` instead of reverting |
| `cancel(subId)` | subscriber | Stops all future pulls → `Cancelled` |
| `getPlan(id)` · `getSubscription(id)` · `plansOf(m)` · `subscriptionsOf(s)` · `subscriptionsOfPlan(id)` | view | |
| `setPlatformFee(recipient, feeBps)` · `pause()` / `unpause()` · `transferOwnership` → `acceptOwnership` | owner | Same powers, same 10% fee cap, same two-step handover as PayGate. Pausing stops new plans and new subscriptions; `pull` and `cancel` keep working |
| `token()` · `platformFeeRecipient()` · `defaultPlatformFeeBps()` · `DEFAULT_MAX_FAILURES` · `MAX_RECIPIENTS` · `BPS_DENOMINATOR` | view | Deployment parameters |

A failed pull never reverts, so one broken subscription cannot block a batch. After `maxFailures`
consecutive failures the subscription becomes `Lapsed`. Missed periods are never back-charged.

**Events:** `PlanCreated`, `PlanStatusUpdated`, `Subscribed`, `PullSucceeded`, `PullFailed`,
`SubscriptionCancelled`, `SubscriptionLapsed`, `PlatformFeeUpdated`, `Paused`, `Unpaused`,
`OwnershipTransferStarted`, `OwnershipTransferred`.

## API examples

Every workflow, as the viem call the app and scripts make.

```ts
import { createPublicClient, createWalletClient, custom, http, parseUnits } from 'viem'
import { aevum } from './chain'
import { PAYGATE_ABI, SUBSCRIPTIONS_ABI, ERC20_ABI } from './lib/abi'

const pub = createPublicClient({ chain: aevum, transport: http() })
const wallet = createWalletClient({ chain: aevum, transport: custom(window.ethereum) })
const [account] = await wallet.getAddresses()

// 1. Merchant creates an intent — 0.10 tUSD8, 1 hour to pay, 60 s refund window,
//    settled 70/30 between two recipients. Simulate first to learn the id.
const { request, result: id } = await pub.simulateContract({
  account, address: PAYGATE, abi: PAYGATE_ABI, functionName: 'createIntent',
  args: [merchant, parseUnits('0.10', 6), BigInt(Math.floor(Date.now() / 1000) + 3600),
         60n, [artist, studio], [7000, 3000], 'order-1042'],
})
await wallet.writeContract(request)

// 2. Payer approves once, then pays.
await wallet.writeContract({ account, address: TUSD8, abi: ERC20_ABI, functionName: 'approve', args: [PAYGATE, amount] })
await wallet.writeContract({ account, address: PAYGATE, abi: PAYGATE_ABI, functionName: 'pay', args: [id] })

// 3. Payer changes their mind, inside the window.
await wallet.writeContract({ account, address: PAYGATE, abi: PAYGATE_ABI, functionName: 'refund', args: [id] })

// 4. Window closes; anyone can settle the split.
await wallet.writeContract({ account, address: PAYGATE, abi: PAYGATE_ABI, functionName: 'finalize', args: [id] })

// 5. Subscription: approve, subscribe (first charge now), then a keeper pulls each period.
await wallet.writeContract({ account, address: SUBSCRIPTIONS, abi: SUBSCRIPTIONS_ABI, functionName: 'subscribe', args: [planId] })
await wallet.writeContract({ account, address: SUBSCRIPTIONS, abi: SUBSCRIPTIONS_ABI, functionName: 'pull', args: [subId] })

// 6. Agent mandate: the owner grants 0.10 tUSD8 per hour for a day, one merchant only…
await wallet.writeContract({
  account, address: PAYGATE, abi: PAYGATE_ABI, functionName: 'grantMandate',
  args: [zeroHash, agentAddress, parseUnits('0.10', 6), 3600n,
         BigInt(Math.floor(Date.now() / 1000) + 86400), [merchant]],
})
// …the agent pays with its own key, and the contract enforces the cap…
await agentWallet.writeContract({ address: PAYGATE, abi: PAYGATE_ABI, functionName: 'payWithMandate', args: [mandateId, id] })
// …and the owner can stop it in one transaction.
await wallet.writeContract({ account, address: PAYGATE, abi: PAYGATE_ABI, functionName: 'revoke', args: [mandateId] })
```

### The agent, from the command line

```bash
npm run agent:mandate -- grant --cap 0.10 --period 3600 --hours 24 --yes   # owner (CUSTOMER) grants
npm run agent:mandate -- intent 0.04 --ref api-1 --yes                     # merchant bills the agent
npm run agent:start                                                        # dry run: every decision, nothing signed
npm run agent:start -- --yes                                               # pays inside the mandate
npm run agent:start -- --intent 0x… --yes --force                          # skip the local check; watch the chain refuse
npm run agent:mandate -- revoke --yes                                      # owner stops it
npm run agent:start -- --watch --yes                                       # stay up, pay new intents as they appear
```

A local run of that sequence: two intents (0.04, 0.05) paid, the third (0.05) refused locally
because only 0.01 was left; with `--force` the chain refused it with
`MandateCapExceeded(…, 50000, 10000)`; after `revoke`, both the agent and the chain
(`MandateIsRevoked`) refused everything.

### Subscriptions, from the command line

```bash
npm run plan:aevum                  # merchant creates the demo plan; prints VITE_DEMO_PLAN_ID
npm run keeper                      # dry run: what is due
npm run keeper -- --yes --loop      # pull due charges every 30 s
```

## Environment

| Variable | Purpose | Example |
|---|---|---|
| `AEVUM_RPC_URL` | Chain 44005 JSON-RPC | `https://rpc-test.qday.info` |
| `AEVUM_EXPLORER_URL` | Explorer root, used for tx links | `https://explorer-test.qday.info` |
| `TUSD8_ADDRESS` | Settlement token | `0x4565…3483` |
| `PAYGATE_ADDRESS` | PayGate; falls back to `deployments/aevum.json` | `0x…` |
| `SUBSCRIPTIONS_ADDRESS` | Subscriptions; falls back to `deployments/aevum.json` | `0x…` |
| `DEPLOYER_PRIVATE_KEY` | Deploys contracts | `0x…` (testnet only) |
| `MERCHANT_PRIVATE_KEY` | Demo merchant; creates intents and the demo plan; keeper default | `0x…` |
| `CUSTOMER_PRIVATE_KEY` | Demo payer; owns the agent's mandate | `0x…` |
| `SUBSCRIBER_PRIVATE_KEY` | Demo subscriber | `0x…` |
| `AGENT_PRIVATE_KEY` | The payment agent's own key — it never holds the owner's key | `0x…` |
| `PLATFORM_PRIVATE_KEY` | Fee recipient | `0x…` |
| `AGENT_MAX_PER_PERIOD` | Default cap when granting a mandate | `0.10` |
| `AGENT_PERIOD_SECONDS` | Default mandate period | `3600` |
| `AGENT_ALLOWED_MERCHANTS` | Comma-separated allow-list; blank = the merchant key's address | `0x6A1c…,0xad43…` |
| `AGENT_MANDATE_ID` | Override the mandate saved in `agent/.mandate.json` | `0x…` |
| `KEEPER_ROLE` | Which role's key signs subscription pulls | `MERCHANT` |
| `VITE_PAYGATE_ADDRESS`, `VITE_SUBSCRIPTIONS_ADDRESS`, `VITE_TUSD8_ADDRESS` | Contract addresses, exposed to the browser | `0x…` |
| `VITE_DEMO_PLAN_ID` | Plan shown at `/subscribe` | `0x…` (from `npm run plan:aevum`) |
| `VITE_AEVUM_RPC_URL`, `VITE_AEVUM_EXPLORER_URL` | Same as above, for the browser | — |

`.env` is gitignored and never committed. `.env.example` carries the shape and no values.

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

## Security notes

| Concern | How it is handled |
|---|---|
| Reentrancy on pay/refund/finalize | OpenZeppelin `ReentrancyGuard` (the plain one — Aevum is Shanghai, `TSTORE` is invalid) |
| Non-standard ERC-20 returns | `SafeERC20` everywhere, plus a balance-delta assertion around every transfer |
| Fee-on-transfer tokens | Balance delta is measured, not assumed. tUSD8 has no fee (verified in MON-102) but the check ships |
| Owner overreach | `Ownable2Step`; owner can set fees under a hard cap and pause new intents, and has no path to user funds |
| Rounding dust in splits | Basis points truncate; the remainder goes to the first recipient so no wei is stranded |
| Replayed permits | EIP-2612 nonces, enforced by the token |
| Agent overspend | On-chain mandate: cap per period, expiry, merchant allow-list, instant revoke. `payWithMandate` enforces it; the agent also refuses locally before signing |

## Roadmap

**Through the challenge.** Deploy to Aevum, land the attack-gallery tests, record the demo.

**Next.** Gasless intents end to end — the payer signs an EIP-712 intent and a relayer submits it, so
a first-time user needs no gas at all. The MON-101 spike proved `ecrecover` behaves normally on
chain 44005, so the mechanism works; what is missing is the relayer.

**Path to mainnet.** An audit is the gate, and nothing moves until one is done. Before that:
replace the compressed demo timings with real ones, move the fee recipient behind a multisig,
add EIP-2612 permit payments (one signature, no approval transaction), and run a public testnet period long enough to see
real refund disputes. QDay's ERC-4337 setup is not yet published for this testnet; when it is,
sponsored payment transactions become the better path for first-time payers than a bespoke relayer.

## Who pays for this

The platform fee — 3.00% by default, capped at 10.00% in the contract — is taken on settlement and
split out automatically. It costs the merchant nothing to integrate and nothing until money moves.

Distribution follows the embed: `<PayButton />` is four lines on a page a merchant already has, and
every payer who uses it sees where it came from. The people who need it first are the ones for whom
a bare transfer is not enough — commissions and pre-orders that need a refund window, collectives
that need the split to happen without a treasurer, and anyone handing a budget to an agent.

## Credits

- [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) 5.0.2 — `Ownable2Step`,
  `Pausable`, `ReentrancyGuard`, `SafeERC20`. MIT.
- [viem](https://viem.sh) for all chain access, [Hardhat](https://hardhat.org) for the toolchain.
- Fonts: [Geist and Geist Mono](https://github.com/vercel/geist-font) (SIL Open Font License 1.1),
  bundled locally via `@fontsource-variable` so the app depends on no third-party CDN at runtime.
- Visual language: the palette, type and shape follow [getdesign.md](https://getdesign.md/); the
  three-ink semantics (lime for action, orange for time, violet for protocol) are ours.
**Prior art read, not copied.** The authorise-then-capture split that shapes the intent lifecycle is
older than any of these, but the following were read while deciding what PayGate should be, and are
credited for that: Base's **Commerce Payments Protocol**, Coinbase's **Commerce Onchain Payment
Protocol**, and the **ERC-8191** and **ERC-8214** drafts. No code from any of them is in this
repository; the only third-party Solidity here is OpenZeppelin, listed above.

All application code in this repository was written during the challenge build window.

## Licence

MIT — see [LICENSE](LICENSE).
