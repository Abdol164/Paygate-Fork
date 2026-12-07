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

# 2. Compile contracts (solc 0.8.24, evmVersion: shanghai) & run tests
npm test

# 3. Run Day-1 Aevum Testnet spikes (requires funded DEPLOYER_PRIVATE_KEY in .env)
npm run spike:guard
npm run spike:tusd8
npm run spike:eip712

# 4. Start frontend (Vite + React + viem on chain 44005)
npm run app:dev
```

## Network Reference (Aevum Testnet)

| Item | Value |
| --- | --- |
| Chain ID | `44005` (`0xABE5`) |
| RPC | `https://rpc-test.qday.info` |
| Explorer | `https://explorer-test.qday.info` |
| tUSD8 (6 decimals) | `0x456569838f1d43009A91ebA4263147Afd7233483` |
| EVM target | `shanghai` (`solc 0.8.24`) |

## License

MIT (see [LICENSE](./LICENSE)).
