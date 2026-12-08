/**
 * MON-116 — the subscription keeper. Pulls every due subscription on a plan.
 * pull() is permissionless; a failed charge is recorded on chain (PullFailed)
 * rather than reverting, and a subscription lapses after maxFailures.
 *
 *   npm run keeper                  # dry run: list what is due
 *   npm run keeper -- --yes         # pull once
 *   npm run keeper -- --yes --loop  # pull every 30 s until Ctrl-C
 *   npm run keeper -- --plan 0x…    # a plan other than the demo plan
 *
 * Signs with KEEPER_ROLE's key (default MERCHANT).
 */
const fs = require('fs');
const path = require('path');
const {
  accountFor, publicClient, walletFor, fmt, txUrl, revertReason,
} = require('../agent/chain');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const EXECUTE = process.argv.includes('--yes');
const LOOP = process.argv.includes('--loop');
const STATUS = ['Active', 'Cancelled', 'Lapsed'];

function deployment() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '../deployments/aevum.json'), 'utf8'));
  } catch {
    return {};
  }
}

function loadAbi() {
  const file = path.join(__dirname, '../artifacts/contracts/Subscriptions.sol/Subscriptions.json');
  if (!fs.existsSync(file)) throw new Error('No Subscriptions artifact. Run `npm run compile` first.');
  return JSON.parse(fs.readFileSync(file, 'utf8')).abi;
}

async function tick({ address, abi, planId, account }) {
  const ids = await publicClient.readContract({ address, abi, functionName: 'subscriptionsOfPlan', args: [planId] });
  // Chain time, not wall time: pull() compares against block.timestamp.
  const { timestamp: now } = await publicClient.getBlock();
  const plan = await publicClient.readContract({ address, abi, functionName: 'getPlan', args: [planId] });
  let due = 0;

  for (const id of ids) {
    const sub = await publicClient.readContract({ address, abi, functionName: 'getSubscription', args: [id] });
    const status = STATUS[Number(sub.status)];
    if (Number(sub.status) !== 0) continue;
    if (sub.nextDue > now) {
      console.log(`  wait   ${id.slice(0, 10)}…  ${sub.subscriber}  due in ${sub.nextDue - now} s`);
      continue;
    }
    due += 1;
    if (!EXECUTE) {
      console.log(`  due    ${id.slice(0, 10)}…  ${sub.subscriber}  ${fmt(plan.amount)} (${status})`);
      continue;
    }
    try {
      const { request, result } = await publicClient.simulateContract({
        address, abi, functionName: 'pull', args: [id], account,
      });
      const hash = await walletFor(account).writeContract(request);
      await publicClient.waitForTransactionReceipt({ hash });
      console.log(`  ${result ? 'pulled' : 'FAILED'} ${id.slice(0, 10)}…  ${fmt(plan.amount)} — ${txUrl(hash)}`);
    } catch (err) {
      console.log(`  error  ${id.slice(0, 10)}…  ${revertReason(err)}`);
    }
  }
  if (due === 0) console.log('  nothing due');
}

async function main() {
  const rec = deployment();
  const address = process.env.SUBSCRIPTIONS_ADDRESS || rec.contracts?.Subscriptions?.address;
  const planId = arg('plan', process.env.VITE_DEMO_PLAN_ID || rec.demoPlan?.planId);
  if (!address) throw new Error('Subscriptions is not deployed.');
  if (!planId) throw new Error('No plan. Run npm run plan:aevum or pass --plan.');

  const abi = loadAbi();
  const account = accountFor((process.env.KEEPER_ROLE || 'MERCHANT').toUpperCase());
  console.log(`\nKeeper ${account.address} · plan ${planId}`);

  do {
    console.log(`\n${new Date().toISOString()}`);
    await tick({ address, abi, planId, account });
    if (LOOP) await new Promise((r) => setTimeout(r, 30_000));
  } while (LOOP);

  if (!EXECUTE) console.log('\nDry run — nothing signed. Re-run with --yes.');
}

main().catch((err) => {
  console.error('\n[keeper]', revertReason(err), '\n');
  process.exitCode = 1;
});
