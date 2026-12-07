# PayGate: handoff context for the next agent

Written Dec 7, 2026, ~04:40 UTC, when work moved from Claude Code to Antigravity. Read this file first, then `prd.md` (same folder). Together they hold everything decided so far. Nothing has been built yet: this folder contains only `context.md` and `prd.md`.

---

## 1. What we are building and why

**PayGate** is a payment-intent protocol for the stablecoin **tUSD8** on **QDay's Aevum Testnet** (chain 44005). It's our entry to the **QDay Aevum Builder Challenge #1** on DoraHacks (https://dorahacks.io/hackathon/2442/detail).

A merchant creates an intent on-chain; a customer (or an agent) pays exactly that intent; the contract settles it. The protocol covers:

1. **Payment intents:** create, pay, cancel, expire. Metadata is a plain hash.
2. **Split settlement:** up to 5 recipients in basis points; platform fee 300 bps by default, per-intent override capped at 1,000 bps.
3. **Refund window:** held funds, payer refund inside the window, merchant partial refunds, permissionless `finalize`.
4. **Subscriptions:** plan, subscribe (first pull immediately), permissionless `pull`. A failed pull emits `PullFailed` and does **not** revert; the subscription lapses after `maxFailures`, and missed periods are never back-charged.
5. **Spending mandate plus payment agent.** A payer lets an agent address pay intents with a cap per period, an expiry, an optional merchant allowlist, and one-call revoke. A small Node agent pays within the mandate and logs refusals. This was added on Dec 7 because the judging rewards agentic payments, spending caps, session expiry and revocation (see §3).
6. **Frontend:** merchant dashboard, pay page, subscribe page, and a four-line `<PayButton />` React component with a plain-page example.
7. **Hardhat tests with an "attack gallery"**, published as a pass table in the README.

Full spec, tables and attack list: `prd.md`. The live PRD is a Claude Doc: https://claude.ai/artifact/FCAZPuSHHb8WegQtDxD1nM. `prd.md` is an export of it from Dec 7. If they differ, ask the user which one wins.

---

## 2. Deadlines (all UTC)

| When | What |
| --- | --- |
| Dec 7 | Spikes done (EIP-712, tUSD8, toolchain), repo scaffolded |
| Dec 9, end of day | **Gate:** a deployed contract does intent, split and refund. If missed, both people move to PayGate and the "Undertow" side project pauses. |
| Dec 10, 12:00 | **Feature freeze.** After this only README, video, deployment and submission. |
| Dec 10, 20:00 | **Our submission target** on DoraHacks. Submit early; the portal gets slow near the end. |
| Dec 11, 08:00 | Hard deadline (16:00 HKT, 09:00 Nigeria). Late entries are rejected. Push nothing after submitting. |
| Dec 12–14 | Judging |
| Dec 15, 06:00 | Demo Day: the top 5 give a 3–5 minute live video-call presentation; winners announced |

---

## 3. Challenge rules and judging (from the official challenge page and the starter guide)

**Required deliverables**
- A public GitHub repo with clean, readable code. Contract source **verified** on the explorer.
- Evidence of Aevum integration: contract addresses and transaction hashes.
- A live deployment: hosted app, or a Docker image that runs it.
- Documentation: problem, architecture, workflows, technologies.
- A demo video, and a live call if we make the top 5.

**Rules**
- All code written during the build window (from Nov 16).
- Test tokens only.
- No malicious code against the platform or other participants. The mock "malicious token" in our tests is a test-only fixture; keep it under `test/` or `contracts/test/` and label it.
- Teams of 2–4. Every member must be listed and registered.

**Pre-submit checklist (starter guide)**
- Repo opens in a logged-out browser.
- No private keys, `.env` files or API keys anywhere in the repo **or its history**.
- The README lets a stranger run the project.
- Deployed on the official testnet.
- The demo video link works without login.

**Judging (100 points)**

| Criterion | Pts | What the judges look for |
| --- | --- | --- |
| Innovation and originality | 20 | Non-derivative approach; **creative agentic mechanics** (autonomous agents, agentic payment primitives) |
| UX and presentation | 15 | Responsive (desktop and mobile), quick onboarding, clear status feedback, **plain-language errors**, a confident pitch |
| Technical quality and platform integration | 15 | Native tooling: **smart accounts, scoped session keys, spending limits, identity primitives**; tested code handling retries, async confirmations and edge cases |
| Real-world utility and market | 15 | Defined audience, fit with merchant or agent operations, business model, distribution plan, roadmap to mainnet |
| Safety, trust and controls | 15 | Least privilege, **session expiry, spend caps**, guards against compromised keys or prompt injection, review and approval steps, **instant revocation**, on-chain audit trail |
| Demo | 10 | Reproducible core flow, **agent actions, edge cases**, visible tx hashes and **explorer links** |
| Documentation | 10 | README with an architecture flowchart, **env-var spec, testnet addresses**, reproduction steps, integration details, **API examples**, known constraints, roadmap |

**Support:** Discord https://discord.gg/bYPhjmrSfK. Office hours are weekdays 02:00–10:00 UTC. Another community channel is listed: https://t.me/+kv0rv6T6Iiw4YzBl.

---

## 4. Verified technical facts about Aevum (read this before writing any Solidity)

Sources: the QDay wiki (https://wiki.qday.info/Knowledge/technical/developer-guide/getting-started/ and its sibling pages), the starter guide PDF (`~/Downloads/Aevum Builder Challenge #1 Starter Guide - V2.pdf`), and direct RPC queries made on Dec 7.

| Item | Value |
| --- | --- |
| Network name | QDay Aevum (testnet) |
| Chain ID | **44005** (`0xABE5`). Mainnet will be 44002, not live yet. |
| RPC / WS | `https://rpc-test.qday.info` / `wss://rpc-test.qday.info` |
| Explorer | `https://explorer-test.qday.info` (Blockscout). `explorer.qday.info` is **not** the testnet explorer. |
| Verifier API | `https://explorer-test.qday.info/api` (Blockscout) |
| Native gas token | tQDAY, 18 decimals. Ordinary EOA transactions pay gas in tQDAY. |
| tUSD8 | `0x456569838f1d43009A91ebA4263147Afd7233483`, ERC-20, **6 decimals** |
| Other tokens | WABEL `0x4668107253E28C2b569E76Edb14B1E88c3b93de1` (18), WQDAY `0x915E807e7EC1665889172902781FB851202A54dF` (18) |
| Faucet | https://faucet.qday.info/en (a brand-new wallet starts here), and the in-docs faucet at https://wiki.qday.info/guide/start/faucet. **One claim per cooldown per address, enforced on-chain**; the amount isn't stated. |
| Node client | `cdk-erigon/2.0-qday-...-validium` (a **Polygon CDK** chain) |
| Gas price | 1 gwei (`eth_gasPrice` = `0x3b9aca00`); base fee about 7 wei |
| Block gas limit | 30,000,000 |

### Critical: the EVM is Shanghai, not Cancun

Tested on the live RPC with `eth_call` on Dec 7:
- `PUSH0` → OK (Shanghai is supported)
- `TSTORE` → `invalid opcode: TSTORE`
- `MCOPY` → `invalid opcode: MCOPY`

Consequences:
- Set **`evmVersion: "shanghai"`** in the Solidity compiler settings. Solc 0.8.25 and later default to Cancun and may emit `MCOPY`; the contract would deploy and then revert at runtime.
- Use OpenZeppelin's plain **`ReentrancyGuard`**. **Never** use `ReentrancyGuardTransient` or any other OZ utility that uses transient storage or `mcopy`.
- Suggested compiler: solc `0.8.24` with `evmVersion: "shanghai"`, optimizer on (200 runs). OpenZeppelin Contracts v5.x is fine with these settings.

### Signatures and accounts

- The wiki's Precompiled Contracts page says: "Standard Ethereum precompiles (ecrecover, SHA-256, modexp, and the others) behave as on Ethereum." Post-quantum (ML-DSA-65) precompiles come only in "Phase 2" and are not on the testnet.
- Wallets are normal ECDSA EOAs; MetaMask works. So **EIP-712 should work**. Spike MON-101 is a quick confirmation.
- The wiki says ERC-4337 smart accounts, **session keys with spending caps and time locks**, a USD8 paymaster and x402 are "live on the Aevum testnet". However, the testnet **EntryPoint, bundler and paymaster addresses are "to be published"**, and `@qday-io/sdk` / `@qday-io/cli` ship in **Q1 2027** and are **not on npm**. **Don't install any `@qday-io/*` or look-alike packages.** Our spending mandate is a contract-level version of the same idea that works today; say so in the README and list native ERC-4337 session keys as roadmap.
- ERC-8004 (identity registry) is named on the challenge page as an example of QDay infrastructure, and "identity primitives" appear in the Technical criterion. **No ERC-8004 registry address is published in the docs.** Ask on Discord; if there is one, registering the payment agent there would be a cheap win. It isn't in scope until confirmed.

### Reference config snippets

Hardhat (wiki example, extended with our required settings):

```js
// hardhat.config.js (Hardhat 2 + @nomicfoundation/hardhat-toolbox)
require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { evmVersion: "shanghai", optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    aevum: {
      url: process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info",
      chainId: 44005,
      accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
    },
  },
  etherscan: {
    apiKey: { aevum: "empty" }, // Blockscout ignores the key
    customChains: [{
      network: "aevum",
      chainId: 44005,
      urls: { apiURL: "https://explorer-test.qday.info/api", browserURL: "https://explorer-test.qday.info" },
    }],
  },
  sourcify: { enabled: false },
};
```

Foundry verification (from the wiki):

```
forge verify-contract --chain-id 44005 --verifier blockscout \
  --verifier-url https://explorer-test.qday.info/api <ADDRESS> src/X.sol:X
```

viem chain (from the wiki):

```ts
import { defineChain } from 'viem';
export const aevum = defineChain({
  id: 44005,
  name: 'QDay Aevum',
  nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc-test.qday.info'], webSocket: ['wss://rpc-test.qday.info'] } },
  blockExplorers: { default: { name: 'QDay Aevum Explorer', url: 'https://explorer-test.qday.info' } },
  testnet: true,
});
```

Add the network to a wallet (EIP-3085): `chainId: '0xABE5'`, `chainName: 'QDay Aevum'`, the RPC and explorer above, `nativeCurrency { tQDAY, 18 }`.

---

## 5. Team, tools and where things live

| Person | Role | Linear name |
| --- | --- | --- |
| Tanta (the user; their Linear account, which created the issues) | Contracts, tests, deployment, spending mandate, final submission | Tanta |
| Abdol | Frontend, payment agent, README, demo video, live deployment, repo and registration admin, Undertow side-track | Abdol |

- **Linear:** team "Monad Millionaires" (key `MON`). Project **"PayGate: payment intents for tUSD8 on Aevum"** (P-MON-6): https://linear.app/monad-millionaires/project/paygate-payment-intents-for-tusd8-on-aevum-d4cc45d224ba
- **Milestones:** Spikes done (Dec 7), Gate: PayGate core deployed (Dec 9), Feature freeze (Dec 10), Submitted on DoraHacks (Dec 10), Deadline (Dec 11)
- **Labels:** setup, spike, build, test, docs, demo, gate, submission, stretch
- **PRD (live):** https://claude.ai/artifact/FCAZPuSHHb8WegQtDxD1nM; local copy `prd.md`
- **Starter guide:** `~/Downloads/Aevum Builder Challenge #1 Starter Guide - V2.pdf`. It lists an "FAQ" in its contents but has no FAQ section.
- **Project folder:** `/home/secretly/Desktop/paygate`. Not a git repo yet. Node v24.14.0, npm 11.11.0 and git 2.43.0 are installed.

### Linear issues (all in P-MON-6)

| ID | Due | Owner | Pri | Title / key notes |
| --- | --- | --- | --- | --- |
| MON-98 | Dec 7 | Abdol | Urgent | Register on DoraHacks and add Aevum Testnet |
| MON-99 | Dec 7 | Abdol | Urgent | Claim tQDAY and tUSD8 on every address (deployer, merchant, customer, subscriber, agent, platform). On-chain cooldown per address. |
| MON-100 | Dec 7 | Abdol | High | Ask organisers on Discord: license? how to credit reused code? recorded-video fallback at Demo Day? Default: MIT. Also ask about an ERC-8004 registry on Aevum. |
| MON-101 | Dec 7 | Tanta | Urgent | Spike: EIP-712 signature check on 44005 (expected to pass) |
| MON-102 | Dec 7 | Tanta | Urgent | Spike: tUSD8 behaves like a plain ERC-20? (approve, transferFrom, balance deltas, return values, hooks) |
| MON-103 | Dec 7 | Tanta | High | Spike: toolchain with `evmVersion: shanghai` deploys a ReentrancyGuard contract |
| MON-104 | Dec 7 | Tanta | High | Scaffold repo: Hardhat, tests, React + Vite + viem app |
| MON-105 | Dec 8 | Tanta | Urgent | PayGate.sol: Intent struct, createIntent, cancel, expiry, events |
| MON-106 | Dec 8 | Tanta | Urgent | pay(): exact amount, balance-delta check, SafeERC20, ReentrancyGuard |
| MON-107 | Dec 8 | Tanta | Urgent | Split settlement: bps, fee default and cap, rounding (first recipient gets the remainder) |
| MON-108 | Dec 8 | Abdol | High | Frontend scaffold: wallet connect, switch to 44005, typed hooks, status chips |
| MON-109 | Dec 9 | Tanta | Urgent | Refund window: payer refund, merchant partial refund, finalize |
| MON-110 | Dec 9 | Tanta | High | Tests: happy paths and the first attack-gallery rows |
| MON-111 | Dec 9 | Tanta | Urgent | Deploy to Aevum, **verify on Blockscout**, record addresses and tx hashes |
| MON-112 | Dec 9 | Tanta | Urgent | GATE: intent, split and refund deployed. Decide on Undertow. |
| MON-113 | Dec 9 | Abdol | High | Merchant dashboard: create form, intent list, pay link |
| MON-114 | Dec 9 | Tanta | High | Subscriptions module (if behind: cut lapse) |
| MON-128 | Dec 9 | Tanta | High | **Spending mandate**: cap per period, expiry, allowlist, revoke, events. Fallback: the subscription plan acts as the mandate, with expiry added. |
| MON-115 | Dec 10 | Tanta | High | Tests: remaining attack gallery and subscription cases; publish the pass table |
| MON-116 | Dec 10 | Abdol | High | Pay page and subscribe page (responsive, plain-language errors) |
| MON-117 | Dec 10 | Abdol | High | `<PayButton />` and a plain-page example |
| MON-127 | Dec 10 | Abdol | High | **Payment agent** (Node) that pays within the mandate and logs refusals. Blocked by MON-128. Before the freeze. |
| MON-118 | Dec 10 | Tanta | Urgent | FEATURE FREEZE 12:00 UTC |
| MON-119 | Dec 10 | Abdol | Urgent | README (full list in the issue: flowchart, env-var table, addresses, API examples, constraints, roadmap, go-to-market, credits, pass table, run steps) |
| MON-120 | Dec 10 | Abdol | Urgent | Record the 3-minute demo, 5 scenes; show the explorer page at the end of each. Blocked by MON-127 and MON-128. |
| MON-121 | Dec 10 | Abdol | Urgent | Make the repo public; check license and secrets in history |
| MON-122 | Dec 10 | Abdol | Urgent | Live deployment reachable (hosted, or Docker) |
| MON-123 | Dec 10 | Tanta | Urgent | SUBMIT on DoraHacks by 20:00 UTC |
| MON-124 | Dec 11 | Tanta | High | Deadline 08:00 UTC: confirm the entry; push nothing |
| MON-125 | Dec 15 | Tanta | Medium | Demo Day 06:00 UTC: top-5 live presentation prep |
| MON-126 | — | Tanta | Low | Stretch: EIP-712 gasless intents (only if MON-101 passes and the core is green) |

**Known capacity problem:** Tanta's Dec 9 load is about 19 points (MON-109, 110, 111, 112, 114, 128). Use the fallbacks: subscriptions without lapse, and the subscription plan standing in for the mandate.

---

## 6. Decisions already made (don't reopen without asking the user)

1. PayGate is the primary build; Undertow is a side-track, judged at the Dec 9 gate.
2. One `PayGate` contract plus a `Subscriptions` module, both in one repo. Mandate logic can live in PayGate (it pays intents) or in its own module; keep it simple.
3. tUSD8 only. No multi-token, no upgradeability, no disputes, no off-ramp, no Merkle metadata (plain `bytes32 metadataHash`).
4. The pay amount must be exact, checked by measuring the contract's balance change (this rejects fee-on-transfer tokens).
5. Rounding: recipients 2..n get `floor(net * bps / 10000)`; recipient 1 (the merchant) gets the remainder, so no dust is left.
6. The owner can set the fee and its recipient and pause creation of new intents and plans. **The owner can never move user funds.** Ownership transfer is two-step (`Ownable2Step`).
7. A failed subscription pull emits an event and doesn't revert; no back-charging.
8. Demo values are 60 s refund windows and 60 s intervals, labelled in the UI.
9. Frontend stack: React + Vite + viem (wagmi is fine). Explorer links point at `explorer-test.qday.info`.
10. Keys never go in the repo; commit `.env.example` only.
11. License: MIT unless the organisers say otherwise.
12. The README is written for human and AI judges: factual, with no hype.

---

## 7. Proposed repo layout

```
paygate/
├── contracts/
│   ├── PayGate.sol            # intents, split, refund window, mandates
│   ├── Subscriptions.sol      # plans, subscribe, pull, lapse
│   ├── spikes/                # Day-1 spike contracts (EIP712Verifier, GuardProbe)
│   └── test/                  # mocks: MockERC20 (6 dec), FeeOnTransferToken, ReentrantToken (test-only)
├── test/                      # Hardhat tests; attack gallery in its own file
├── scripts/                   # deploy.js, verify, spike scripts, demo seeding
├── agent/                     # Node payment agent (viem), reads AGENT_PRIVATE_KEY from .env
├── app/                       # Vite + React + viem: dashboard, pay, subscribe, PayButton
├── deployments/aevum.json     # addresses, deployer, tx hashes
├── hardhat.config.js
├── .env.example               # AEVUM_RPC_URL, DEPLOYER_PRIVATE_KEY, AGENT_PRIVATE_KEY, PAYGATE_ADDRESS, TUSD8_ADDRESS
├── .gitignore                 # .env, node_modules, artifacts, cache, coverage
├── LICENSE                    # MIT (pending organiser answer)
├── README.md
├── context.md                 # this file
└── prd.md
```

---

## 8. Next steps, in order

1. **`git init`** in `/home/secretly/Desktop/paygate`, with a `.gitignore` covering `.env` **before** anything else is committed. Commit `context.md` and `prd.md`.
2. **Scaffold (MON-104):** Hardhat project with the config in §4, OpenZeppelin v5, dotenv, `.env.example`. Write a `contracts/` skeleton, then the `app/` Vite React-TS skeleton with the viem chain in §4.
3. **Toolchain spike (MON-103):** `contracts/spikes/GuardProbe.sol`, using `ReentrancyGuard` with one `nonReentrant` function that writes storage. Deploy to `aevum`, call it, and record the tx hashes and the working config in the PRD risks table.
4. **tUSD8 spike (MON-102):** a script (and optionally a small contract) that, against the real tUSD8: checks `decimals()`; runs `approve`, then `transferFrom` via a contract, then `transfer`; and compares balance deltas with the amounts sent. Check return values (`bool`) and look for hooks or fees. Requires that the deployer holds tUSD8 from the faucet.
5. **EIP-712 spike (MON-101):** `contracts/spikes/EIP712Verifier.sol`, using OZ `EIP712` + `ECDSA` and a `verify(Intent, signature)` that returns the signer. Sign the typed data with viem `signTypedData` (or MetaMask) for chain 44005 and check the recovered address on-chain. The result decides whether MON-126 (gasless intents) stays in scope.
6. Then follow Linear in due-date order: MON-105 → 106 → 107 on Dec 8; MON-109, 110, 111, 114, 128 on Dec 9.

The spikes need a funded deployer key in `.env`. The user has to provide it; never ask them to paste it into chat or commit it.

---

## 9. Open questions

- License requirement and how to credit reused code: asked via MON-100 on Discord. Default MIT.
- Is a recorded video accepted as a fallback at Demo Day?
- Is there an ERC-8004 identity registry on Aevum (address)? It could cover "identity primitives".
- Faucet amount per claim and the cooldown length.
- tUSD8: any hooks, fees, non-standard returns or `permit` support? Answered by MON-102.
- The Claude Doc PRD has two diagrams (architecture, build-plan timeline) that still show the pre-mandate design. They are rewritten as text in `prd.md`, but the drawings in the doc weren't updated.

---

## 10. Conventions for whoever continues

- Keep Linear in sync: move issues to In Progress or Done as work lands, and record spike results in the issue and in the PRD risks table.
- Don't invite people to Linear or change sharing settings without asking the user.
- Don't commit or push unless the user asks. Never commit secrets. Before the repo goes public, scan the history (e.g. `git log -p | grep -i "private\|0x[a-f0-9]\{64\}"`).
- Every on-chain step in the demo should end on an explorer link at `https://explorer-test.qday.info/tx/<hash>`.
- Errors in the UI must be plain language ("Not enough tUSD8 to pay"), not raw revert strings.
- The frontend must be responsive (desktop and mobile).
