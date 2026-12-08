/**
 * MON-127 — the payment agent.
 *
 * Pays PayGate intents on its owner's behalf, inside a spending mandate it
 * cannot exceed. The mandate is enforced in two places on purpose:
 *
 *   1. On chain, by the mandate contract (MON-128) — the binding one.
 *   2. Here, before anything is signed — so the agent refuses locally and
 *      never burns gas learning it was over budget.
 *
 * Nothing is signed without --yes. A dry run prints exactly what would happen.
 *
 *   node agent/index.js                 # dry run against the current chain
 *   node agent/index.js --yes           # actually pay
 *   node agent/index.js --intent 0x…    # one specific intent
 *   node agent/index.js --watch --yes   # stay up, react to IntentCreated
 */
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const {
  defineChain, createPublicClient, createWalletClient, http,
  formatUnits, parseUnits, isAddress,
} = require('viem');
const { privateKeyToAccount } = require('viem/accounts');

const RPC_URL = process.env.AEVUM_RPC_URL || 'https://rpc-test.qday.info';
const EXPLORER = process.env.AEVUM_EXPLORER_URL || 'https://explorer-test.qday.info';
const TUSD8 = process.env.TUSD8_ADDRESS || '0x456569838f1d43009A91ebA4263147Afd7233483';
const PAYGATE = process.env.PAYGATE_ADDRESS || '';
const DECIMALS = 6;

const LEDGER = path.join(__dirname, '.agent-spend.json');

const aevum = defineChain({
  id: 44005,
  name: 'QDay Aevum',
  nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: 'QDay Aevum Explorer', url: EXPLORER } },
  testnet: true,
});

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const EXECUTE = process.argv.includes('--yes');
const WATCH = process.argv.includes('--watch');

/* ---- The mandate ------------------------------------------------------- */

function loadMandate() {
  const mandate = {
    maxTotal: parseUnits(process.env.AGENT_MAX_TOTAL || '0.50', DECIMALS),
    maxPerIntent: parseUnits(process.env.AGENT_MAX_PER_INTENT || '0.10', DECIMALS),
    expiresAt: Number(process.env.AGENT_MANDATE_EXPIRES_AT || 0) ||
      Math.floor(Date.now() / 1000) + 86_400,
    allowedMerchants: (process.env.AGENT_ALLOWED_MERCHANTS || '')
      .split(',').map((s) => s.trim()).filter(Boolean),
  };
  for (const m of mandate.allowedMerchants) {
    if (!isAddress(m)) throw new Error(`AGENT_ALLOWED_MERCHANTS holds a non-address: ${m}`);
  }
  return mandate;
}

function readSpent() {
  try {
    return BigInt(JSON.parse(fs.readFileSync(LEDGER, 'utf8')).spent || '0');
  } catch {
    return 0n;
  }
}

function recordSpend(amount) {
  const spent = readSpent() + amount;
  fs.writeFileSync(LEDGER, JSON.stringify({ spent: spent.toString(), updatedAt: new Date().toISOString() }, null, 2));
  return spent;
}

/**
 * The whole point of the agent: a decision it can explain and refuse.
 * Returns { ok } or { ok: false, reason }.
 */
function checkMandate(intent, mandate, spent) {
  const now = Math.floor(Date.now() / 1000);

  if (now >= mandate.expiresAt) return { ok: false, reason: 'mandate has expired' };
  if (intent.amount > mandate.maxPerIntent) {
    return { ok: false, reason: `amount ${fmt(intent.amount)} exceeds per-intent cap ${fmt(mandate.maxPerIntent)}` };
  }
  if (spent + intent.amount > mandate.maxTotal) {
    return { ok: false, reason: `would spend ${fmt(spent + intent.amount)} of a ${fmt(mandate.maxTotal)} budget` };
  }
  if (mandate.allowedMerchants.length > 0) {
    const allowed = mandate.allowedMerchants.some((m) => m.toLowerCase() === intent.merchant.toLowerCase());
    if (!allowed) return { ok: false, reason: `merchant ${intent.merchant} is not on the allow-list` };
  }
  if (intent.status !== 0) return { ok: false, reason: 'intent is not PENDING' };
  if (intent.expiresAt && now >= Number(intent.expiresAt)) return { ok: false, reason: 'intent has expired' };
  return { ok: true };
}

const fmt = (v) => `${formatUnits(v, DECIMALS)} tUSD8`;

/**
 * What a merchant's server would receive. Printed rather than posted: the
 * demo has no server to post to, and a fabricated endpoint would be worse
 * than an honest log line.
 */
function fulfilment(intent, id, hash) {
  return JSON.stringify({
    event: 'intent.paid',
    intentId: id,
    reference: intent.reference || null,
    merchant: intent.merchant,
    payer: 'agent',
    amount: formatUnits(intent.amount, DECIMALS),
    currency: 'tUSD8',
    chainId: 44005,
    txHash: hash,
    explorer: `${EXPLORER}/tx/${hash}`,
    paidAt: new Date().toISOString(),
  }, null, 2);
}


/* ---- Chain access ------------------------------------------------------ */

function loadPayGateAbi() {
  const file = path.join(__dirname, '../artifacts/contracts/PayGate.sol/PayGate.json');
  if (!fs.existsSync(file)) throw new Error('Run `npm run compile` first — no PayGate artifact.');
  return JSON.parse(fs.readFileSync(file, 'utf8')).abi;
}

function abiHas(abi, name) {
  return abi.some((entry) => entry.type === 'function' && entry.name === name);
}

async function main() {
  const mandate = loadMandate();
  const spent = readSpent();
  const abi = loadPayGateAbi();

  const client = createPublicClient({ chain: aevum, transport: http(RPC_URL) });
  const chainId = await client.getChainId();

  const key = process.env.AGENT_PRIVATE_KEY;
  if (!key) throw new Error('AGENT_PRIVATE_KEY is not set in .env');
  const account = privateKeyToAccount(key);

  const [gas, balance] = await Promise.all([
    client.getBalance({ address: account.address }),
    client.readContract({
      address: TUSD8,
      abi: [{ type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] }],
      functionName: 'balanceOf',
      args: [account.address],
    }),
  ]);

  console.log(`\nPayGate agent — ${aevum.name} (chain ${chainId})`);
  console.log(`  account   ${account.address}`);
  console.log(`  holds     ${formatUnits(gas, 18)} tQDAY · ${fmt(balance)}`);
  console.log('\nMandate');
  console.log(`  per intent  ${fmt(mandate.maxPerIntent)}`);
  console.log(`  total       ${fmt(mandate.maxTotal)}  (spent so far ${fmt(spent)})`);
  console.log(`  expires     ${new Date(mandate.expiresAt * 1000).toISOString()}`);
  console.log(`  merchants   ${mandate.allowedMerchants.length ? mandate.allowedMerchants.join(', ') : 'any'}`);

  if (!PAYGATE) {
    console.log('\nPAYGATE_ADDRESS is not set — nothing to pay yet (waiting on MON-111).');
    return;
  }
  if (!abiHas(abi, 'getIntent') || !abiHas(abi, 'pay')) {
    console.log('\nThe compiled PayGate has no getIntent()/pay() yet — waiting on MON-105..106.');
    console.log('The mandate logic above is live and enforced; it just has nothing to act on.');
    return;
  }

  const explicit = arg('intent', null);
  const ids = explicit
    ? [explicit]
    : await client.readContract({ address: PAYGATE, abi, functionName: 'intentsFor', args: [account.address] }).catch(() => []);

  if (ids.length === 0) {
    console.log('\nNo intents addressed to this agent.');
    return;
  }

  const wallet = EXECUTE ? createWalletClient({ account, chain: aevum, transport: http(RPC_URL) }) : null;
  let running = spent;

  for (const id of ids) {
    const intent = await client.readContract({ address: PAYGATE, abi, functionName: 'getIntent', args: [id] });
    const verdict = checkMandate(intent, mandate, running);

    if (!verdict.ok) {
      console.log(`\n  SKIP  ${id}\n        ${fmt(intent.amount)} — ${verdict.reason}`);
      continue;
    }

    if (!EXECUTE) {
      console.log(`\n  WOULD PAY  ${id}\n             ${fmt(intent.amount)} to ${intent.merchant}`);
      running += intent.amount;
      continue;
    }

    const { request } = await client.simulateContract({
      address: PAYGATE, abi, functionName: 'pay', args: [id], account,
    });
    const hash = await wallet.writeContract(request);
    await client.waitForTransactionReceipt({ hash });
    running = recordSpend(intent.amount);
    console.log(`\n  PAID  ${id}\n        ${fmt(intent.amount)} — ${EXPLORER}/tx/${hash}`);
    console.log('\n  → fulfilment webhook\n' + fulfilment(intent, id, hash).replace(/^/gm, '    '));
  }

  console.log(`\n${EXECUTE ? 'Spent' : 'Would spend'} ${fmt(running - spent)} this run. Budget left ${fmt(mandate.maxTotal - running)}.`);
  if (!EXECUTE) console.log('Dry run — nothing signed. Re-run with --yes.\n');
  else console.log('');

  if (WATCH) await watch({ client, wallet, abi, account, mandate });
}

/**
 * Stay up and react to IntentCreated. Every intent still goes through
 * checkMandate first — watching changes when the agent decides, never what it
 * is allowed to do.
 */
async function watch({ client, wallet, abi, account, mandate }) {
  if (!abiHas(abi, 'getIntent')) return;
  console.log('Watching IntentCreated. Ctrl-C to stop.\n');

  client.watchContractEvent({
    address: PAYGATE,
    abi,
    eventName: 'IntentCreated',
    onLogs: async (logs) => {
      for (const log of logs) {
        const id = log.args && (log.args.id || log.args.intentId);
        if (!id) continue;
        try {
          const intent = await client.readContract({ address: PAYGATE, abi, functionName: 'getIntent', args: [id] });
          const verdict = checkMandate(intent, mandate, readSpent());
          if (!verdict.ok) {
            console.log(`  SKIP  ${id} — ${verdict.reason}`);
            continue;
          }
          if (!wallet) {
            console.log(`  WOULD PAY  ${id} — ${fmt(intent.amount)}`);
            continue;
          }
          const { request } = await client.simulateContract({
            address: PAYGATE, abi, functionName: 'pay', args: [id], account,
          });
          const hash = await wallet.writeContract(request);
          await client.waitForTransactionReceipt({ hash });
          recordSpend(intent.amount);
          console.log(`  PAID  ${id} — ${fmt(intent.amount)} — ${EXPLORER}/tx/${hash}`);
          console.log(fulfilment(intent, id, hash).replace(/^/gm, '    '));
        } catch (e) {
          console.error(`  ERROR ${id} — ${e.shortMessage || e.message}`);
        }
      }
    },
    onError: (e) => console.error('  watch error —', e.shortMessage || e.message),
  });

  await new Promise(() => {});
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\n[agent]', err.shortMessage || err.message || err, '\n');
    process.exitCode = 1;
  });
}

module.exports = { aevum, checkMandate, loadMandate };
