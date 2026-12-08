/**
 * MON-127 — the payment agent.
 *
 * Pays PayGate intents on its owner's behalf through an on-chain spending
 * mandate (PayGate.grantMandate). The mandate is enforced in two places:
 *
 *   1. On chain, by PayGate.payWithMandate. This is the binding check: the
 *      agent's key cannot move more than the cap, after expiry, to a merchant
 *      outside the allow-list, or after the owner revokes.
 *   2. Here, before anything is signed, from the mandate as the chain reports
 *      it. The agent refuses locally and says why, without spending gas.
 *
 * Nothing is signed without --yes. --force skips the local check so the demo
 * can show the contract itself refusing.
 *
 *   node agent/index.js                       # dry run: what would it pay?
 *   node agent/index.js --yes                 # pay
 *   node agent/index.js --intent 0x… --yes    # one specific intent
 *   node agent/index.js --watch --yes         # stay up, react to IntentCreated
 *   node agent/index.js --intent 0x… --yes --force   # let the chain refuse
 *
 * Grant, inspect and revoke the mandate with agent/mandate.js.
 */
const {
  aevum, TUSD8, PAYGATE, ERC20_ABI, loadPayGateAbi, accountFor,
  publicClient, walletFor, readMandateId, fmt, txUrl, revertReason,
} = require('./chain');
const { formatUnits } = require('viem');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const EXECUTE = process.argv.includes('--yes');
const WATCH = process.argv.includes('--watch');
const FORCE = process.argv.includes('--force');

const INTENT_STATUS = ['Pending', 'Paid', 'Finalized', 'Refunded', 'Expired', 'Cancelled'];

/**
 * The agent's decision, from the mandate as read from chain. Returns
 * { ok } or { ok: false, reason }. Pure, so tests can exercise it.
 */
function checkMandate(intent, mandate, { agent, allowance, now = Math.floor(Date.now() / 1000) }) {
  if (mandate.revoked) return { ok: false, reason: 'mandate has been revoked by its owner' };
  if (mandate.spender.toLowerCase() !== agent.toLowerCase()) {
    return { ok: false, reason: 'this mandate belongs to a different agent' };
  }
  if (now >= Number(mandate.expiry)) return { ok: false, reason: 'mandate has expired' };
  if (mandate.hasAllowlist) {
    const allowed = mandate.allowedMerchants.some((m) => m.toLowerCase() === intent.merchant.toLowerCase());
    if (!allowed) return { ok: false, reason: `merchant ${intent.merchant} is not on the allow-list` };
  }
  if (intent.amount > mandate.remainingInPeriod) {
    return {
      ok: false,
      reason: `amount ${fmt(intent.amount)} is over the ${fmt(mandate.remainingInPeriod)} left this period`,
    };
  }
  if (Number(intent.status) !== 0) {
    return { ok: false, reason: `intent is ${INTENT_STATUS[Number(intent.status)] ?? 'not pending'}` };
  }
  if (now >= Number(intent.expiry)) return { ok: false, reason: 'intent has expired' };
  if (allowance != null && allowance < intent.amount) {
    return { ok: false, reason: `owner has approved only ${fmt(allowance)} to PayGate` };
  }
  return { ok: true };
}

/**
 * What a merchant's server would receive. Printed rather than posted: the
 * demo has no server to post to.
 */
function fulfilment(intent, id, hash, mandateId) {
  return JSON.stringify({
    event: 'intent.paid',
    intentId: id,
    reference: intent.referenceText || null,
    merchant: intent.merchant,
    paidVia: { mandateId },
    amount: formatUnits(intent.amount, 6),
    currency: 'tUSD8',
    chainId: aevum.id,
    txHash: hash,
    explorer: txUrl(hash),
    paidAt: new Date().toISOString(),
  }, null, 2);
}

async function readState(abi, mandateId) {
  const mandate = await publicClient.readContract({
    address: PAYGATE, abi, functionName: 'getMandate', args: [mandateId],
  });
  const allowance = await publicClient.readContract({
    address: TUSD8, abi: ERC20_ABI, functionName: 'allowance', args: [mandate.payer, PAYGATE],
  });
  return { mandate, allowance };
}

function printMandate(mandate, allowance) {
  console.log('\nMandate (read from chain)');
  console.log(`  id          ${mandate.id}`);
  console.log(`  owner       ${mandate.payer}`);
  console.log(`  cap         ${fmt(mandate.capPerPeriod)} per ${mandate.period} s`);
  console.log(`  left now    ${fmt(mandate.remainingInPeriod)}`);
  console.log(`  expires     ${new Date(Number(mandate.expiry) * 1000).toISOString()}`);
  console.log(`  merchants   ${mandate.hasAllowlist ? mandate.allowedMerchants.join(', ') : 'any'}`);
  console.log(`  revoked     ${mandate.revoked ? 'YES' : 'no'}`);
  console.log(`  approved    ${fmt(allowance)} from owner to PayGate`);
}

/** Decide, then (maybe) pay one intent. Returns 'paid' | 'skipped' | 'would' | 'refused'. */
async function handle({ id, abi, account, wallet, mandateId }) {
  const intent = await publicClient.readContract({
    address: PAYGATE, abi, functionName: 'getIntent', args: [id],
  });
  const { mandate, allowance } = await readState(abi, mandateId);
  const verdict = checkMandate(intent, mandate, { agent: account.address, allowance });

  if (!verdict.ok && !FORCE) {
    console.log(`\n  REFUSE  ${id}\n          ${fmt(intent.amount)} — ${verdict.reason}`);
    return 'skipped';
  }
  if (!verdict.ok) console.log(`\n  FORCE   ${id}\n          local check says: ${verdict.reason}. Sending anyway.`);

  if (!wallet) {
    console.log(`\n  WOULD PAY  ${id}\n             ${fmt(intent.amount)} to ${intent.merchant}`);
    return 'would';
  }

  try {
    const { request } = await publicClient.simulateContract({
      address: PAYGATE, abi, functionName: 'payWithMandate', args: [mandateId, id], account,
    });
    const hash = await wallet.writeContract(request);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error(`transaction reverted: ${txUrl(hash)}`);
    console.log(`\n  PAID  ${id}\n        ${fmt(intent.amount)} — ${txUrl(hash)}`);
    console.log('\n  → fulfilment webhook\n' + fulfilment(intent, id, hash, mandateId).replace(/^/gm, '    '));
    return 'paid';
  } catch (err) {
    console.log(`\n  CHAIN REFUSED  ${id}\n                 ${revertReason(err)}`);
    return 'refused';
  }
}

async function findIntents(abi, mandate) {
  const explicit = arg('intent', null);
  if (explicit) return [explicit];
  // Scan pending intents of allow-listed merchants (or AGENT_MERCHANTS when open).
  const merchants = mandate.hasAllowlist
    ? mandate.allowedMerchants
    : (process.env.AGENT_ALLOWED_MERCHANTS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ids = [];
  for (const m of merchants) {
    const list = await publicClient.readContract({ address: PAYGATE, abi, functionName: 'intentsOf', args: [m] });
    ids.push(...list);
  }
  const pending = [];
  for (const id of ids) {
    const intent = await publicClient.readContract({ address: PAYGATE, abi, functionName: 'getIntent', args: [id] });
    if (Number(intent.status) === 0) pending.push(id);
  }
  return pending;
}

async function main() {
  if (!PAYGATE) throw new Error('PAYGATE_ADDRESS is not set and deployments/aevum.json has none. Deploy first.');
  const mandateId = readMandateId();
  if (!mandateId) throw new Error('No mandate. Grant one: node agent/mandate.js grant --yes');

  const abi = loadPayGateAbi();
  const account = accountFor('AGENT');
  const gas = await publicClient.getBalance({ address: account.address });

  console.log(`\nPayGate agent — ${aevum.name} (chain ${aevum.id})`);
  console.log(`  agent     ${account.address}  (${formatUnits(gas, 18)} tQDAY for gas)`);
  console.log(`  PayGate   ${PAYGATE}`);

  const { mandate, allowance } = await readState(abi, mandateId);
  printMandate(mandate, allowance);

  const wallet = EXECUTE ? walletFor(account) : null;
  const ids = await findIntents(abi, mandate);
  if (ids.length === 0) console.log('\nNo pending intents to consider.');

  const tally = { paid: 0, skipped: 0, would: 0, refused: 0 };
  for (const id of ids) tally[await handle({ id, abi, account, wallet, mandateId })] += 1;

  console.log(`\nPaid ${tally.paid} · refused locally ${tally.skipped} · refused by chain ${tally.refused}` +
    (EXECUTE ? '' : ` · would pay ${tally.would}`));
  if (!EXECUTE) console.log('Dry run — nothing signed. Re-run with --yes.');

  if (WATCH) await watch({ abi, account, wallet, mandateId });
}

/**
 * Stay up and react to IntentCreated. Each intent still goes through the
 * mandate check first: watching changes when the agent decides, never what it
 * is allowed to do. Revoking the mandate stops it on the next intent.
 */
async function watch({ abi, account, wallet, mandateId }) {
  console.log('\nWatching IntentCreated. Ctrl-C to stop.');
  publicClient.watchContractEvent({
    address: PAYGATE,
    abi,
    eventName: 'IntentCreated',
    onLogs: async (logs) => {
      for (const log of logs) {
        const id = log.args?.id;
        if (!id) continue;
        try {
          await handle({ id, abi, account, wallet, mandateId });
        } catch (e) {
          console.error(`  ERROR ${id} — ${revertReason(e)}`);
        }
      }
    },
    onError: (e) => console.error('  watch error —', e.shortMessage || e.message),
  });
  await new Promise(() => {});
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\n[agent]', revertReason(err), '\n');
    process.exitCode = 1;
  });
}

module.exports = { checkMandate };
