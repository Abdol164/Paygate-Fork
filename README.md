# PayGate

**Payment intents for tUSD8 on QDay Aevum.** A payment becomes an object on chain — a fixed
amount, a named recipient, an expiry, a refund window and a settlement split. Humans pay it from a
link. Agents pay it inside a mandate they cannot exceed.

Built for Aevum Builder Challenge #1 · chain 44005 · settles in tUSD8.

**Live demo: <https://abdol164.github.io/Paygate-Fork/>**
· [embed example](https://abdol164.github.io/Paygate-Fork/embed.html)
· [repository](https://github.com/Abdol164/Paygate-Fork)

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
agent/
  index.js             the payment agent that spends inside a mandate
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
npm run deploy      # builds and publishes to the gh-pages branch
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
- **Subscription pulls need a caller.** There is no on-chain scheduler; the agent or a cron triggers
  each cycle. A missed trigger delays a pull, it does not lose it.
- **Split recipients are capped at 5** to bound gas on settlement.
- **Aevum is Shanghai, not Cancun.** `TSTORE` and `MCOPY` are invalid opcodes on this chain, so the
  contracts compile with `evmVersion: "shanghai"` and use the plain `ReentrancyGuard`. A default
  solc target would emit `MCOPY` and the deployment would fail.
- **QDay's ERC-4337 setup is not published for this testnet**, so there is no account abstraction and
  no sponsored transactions. A payer needs tQDAY for gas today.
- **The platform fee is owner-settable** up to a hard 10% cap written into the contract. The owner
  has no function that can move or custody user funds — only fee parameters and pausing new intents.
- **Amounts in the demo are small** (0.05–0.10 tUSD8) because the faucet gives 1 tUSD8 a day. The
  contract handles any amount; the demo is poor, not the protocol.

## Contract API

> Deployed addresses and transaction hashes land here after MON-111. Until then the table below is
> the interface the frontend and agent are written against — see
> `app/src/lib/paygate-interface.ts`, which is the single place either side needs to change if a
> signature moves.

### PayGate

| Function | Caller | Effect |
|---|---|---|
| `createIntent(merchant, amount, expiresAt, refundWindow, recipients[], bps[], reference)` | merchant | Creates a `PENDING` intent, returns its `bytes32` id |
| `pay(id)` | payer | Pulls `amount` tUSD8, moves the intent to `PAID`, opens the refund window |
| `payWithPermit(id, deadline, v, r, s)` | payer | As `pay`, taking approval from an EIP-2612 signature — one signature, no approval transaction |
| `refund(id)` | payer | Full refund inside the window → `REFUNDED` |
| `refundPartial(id, amount)` | merchant | Partial refund inside the window |
| `finalize(id)` | anyone | After the window, settles the split and the fee → `FINALIZED` |
| `cancel(id)` | merchant | Cancels an unpaid intent |
| `getIntent(id)` | view | The full intent struct |
| `intentsOf(address)` | view | Every intent id for a merchant |
| `setPlatformFee(recipient, feeBps)` | owner | Fee parameters only — capped at `MAX_PLATFORM_FEE_BPS` |
| `pause()` / `unpause()` | owner | Stops *new* intents. Existing intents stay payable, refundable and finalisable |

**Events:** `IntentCreated(id, merchant, amount, expiresAt)`, `IntentPaid(id, payer, amount)`,
`IntentRefunded(id, to, amount)`, `IntentFinalized(id, netToMerchant, fee)`,
`IntentCancelled(id)`, `PlatformFeeUpdated(recipient, feeBps)`.

**Reverts:** `ZeroAddress()`, `FeeAboveCap(requestedBps, maxBps)`, `IntentNotFound(id)`,
`IntentNotPending(id, status)`, `IntentExpired(id)`, `RefundWindowClosed(id)`,
`RefundWindowOpen(id)`, `NotPayer(caller)`, `NotMerchant(caller)`, `SplitNot100(totalBps)`,
`TooManyRecipients(count, max)`.

**Owner powers, stated plainly:** the owner can change the fee recipient and the fee (up to a 10%
cap written into the contract) and can pause new intents. There is no function — not one — that
lets the owner move, withdraw or redirect a user's funds.

### Subscriptions

| Function | Caller | Effect |
|---|---|---|
| `createPlan(merchant, amount, interval)` | merchant | Defines a recurring charge |
| `subscribe(planId)` | payer | Starts a subscription against a granted mandate |
| `pull(subscriptionId)` | anyone | Collects one due cycle; emits `PullFailed` instead of reverting when it cannot |
| `cancel(subscriptionId)` | payer | Stops all future pulls |

A failed pull never reverts the transaction — it emits `PullFailed(subscriptionId, reason)` and
increments a counter. After `DEFAULT_MAX_FAILURES` (3) the subscription lapses. Reverting would let
one broken subscription block a batch of pulls.

## API examples

Every workflow, as the viem call the app actually makes.

```ts
import { createWalletClient, custom, parseUnits } from 'viem'
import { aevum } from './chain'
import { PAYGATE_ABI } from './lib/abi'

const client = createWalletClient({ chain: aevum, transport: custom(window.ethereum) })

// 1. Merchant creates an intent — 0.10 tUSD8, 1 hour to pay, 60s refund window,
//    settled 70/30 between two recipients.
const id = await client.writeContract({
  address: PAYGATE, abi: PAYGATE_ABI, functionName: 'createIntent',
  args: [
    merchant,
    parseUnits('0.10', 6),
    BigInt(Math.floor(Date.now() / 1000) + 3600),
    60n,
    [artist, studio],
    [7000, 3000],
    'order-1042',
  ],
})

// 2. Payer pays. Needs an allowance first…
await client.writeContract({
  address: TUSD8, abi: ERC20_ABI, functionName: 'approve', args: [PAYGATE, amount],
})
await client.writeContract({ address: PAYGATE, abi: PAYGATE_ABI, functionName: 'pay', args: [id] })

// …or, because tUSD8 implements EIP-2612, with no approval transaction at all:
const signature = await client.signTypedData({ /* Permit */ })
await client.writeContract({
  address: PAYGATE, abi: PAYGATE_ABI, functionName: 'payWithPermit',
  args: [id, deadline, v, r, s],
})

// 3. Payer changes their mind, inside the window.
await client.writeContract({ address: PAYGATE, abi: PAYGATE_ABI, functionName: 'refund', args: [id] })

// 4. Window closes; anyone can settle it.
await client.writeContract({ address: PAYGATE, abi: PAYGATE_ABI, functionName: 'finalize', args: [id] })

// 5. Subscription: grant once, then each cycle is a pull.
await client.writeContract({ address: SUBSCRIPTIONS, abi: SUBS_ABI, functionName: 'subscribe', args: [planId] })
await client.writeContract({ address: SUBSCRIPTIONS, abi: SUBS_ABI, functionName: 'pull', args: [subId] })

// 6. Agent pays inside a mandate it cannot exceed — see agent/index.js.
//    node agent/index.js            dry run, prints every decision
//    node agent/index.js --yes      signs
```

## Environment

| Variable | Purpose | Example |
|---|---|---|
| `AEVUM_RPC_URL` | Chain 44005 JSON-RPC | `https://rpc-test.qday.info` |
| `AEVUM_EXPLORER_URL` | Explorer root, used for tx links | `https://explorer-test.qday.info` |
| `TUSD8_ADDRESS` | Settlement token | `0x4565…3483` |
| `PAYGATE_ADDRESS` | PayGate, after deployment | `0x…` |
| `SUBSCRIPTIONS_ADDRESS` | Subscriptions, after deployment | `0x…` |
| `DEPLOYER_PRIVATE_KEY` | Deploys contracts | `0x…` (testnet only) |
| `MERCHANT_PRIVATE_KEY` | Demo merchant | `0x…` |
| `CUSTOMER_PRIVATE_KEY` | Demo payer | `0x…` |
| `SUBSCRIBER_PRIVATE_KEY` | Demo subscriber | `0x…` |
| `AGENT_PRIVATE_KEY` | The payment agent's own key | `0x…` |
| `PLATFORM_PRIVATE_KEY` | Fee recipient | `0x…` |
| `AGENT_MAX_PER_INTENT` | Mandate: largest single payment | `0.10` |
| `AGENT_MAX_TOTAL` | Mandate: lifetime budget | `0.50` |
| `AGENT_MANDATE_EXPIRES_AT` | Mandate: unix expiry, blank = 24h | `1765200000` |
| `AGENT_ALLOWED_MERCHANTS` | Mandate: comma-separated allow-list, blank = any | `0x6A1c…,0xad43…` |
| `VITE_*` | The same RPC/explorer/address values, exposed to the browser | — |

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
| Agent overspend | Capped per intent and in total, expiring, revocable — enforced on chain and refused locally before signing |

## Roadmap

**Through the challenge.** Deploy to Aevum, land the attack-gallery tests, record the demo.

**Next.** Gasless intents end to end — the payer signs an EIP-712 intent and a relayer submits it, so
a first-time user needs no gas at all. The MON-101 spike proved `ecrecover` behaves normally on
chain 44005, so the mechanism works; what is missing is the relayer.

**Path to mainnet.** An audit is the gate, and nothing moves until one is done. Before that:
replace the compressed demo timings with real ones, move the fee recipient behind a multisig,
add an on-chain allow-list for agent mandates, and run a public testnet period long enough to see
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
- Fonts: [Instrument Serif](https://github.com/Instrument/instrument-serif) (OFL),
  [Inter Tight](https://rsms.me/inter/) (OFL), [JetBrains Mono](https://www.jetbrains.com/lp/mono/) (OFL),
  all bundled locally so the app depends on no third-party CDN at runtime.
**Prior art read, not copied.** The authorise-then-capture split that shapes the intent lifecycle is
older than any of these, but the following were read while deciding what PayGate should be, and are
credited for that: Base's **Commerce Payments Protocol**, Coinbase's **Commerce Onchain Payment
Protocol**, and the **ERC-8191** and **ERC-8214** drafts. No code from any of them is in this
repository; the only third-party Solidity here is OpenZeppelin, listed above.

All application code in this repository was written during the challenge build window.

## Licence

MIT — see [LICENSE](LICENSE).
