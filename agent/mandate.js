/**
 * MON-127 — grant, inspect and revoke the agent's on-chain spending mandate,
 * and (for the demo) create intents for it to pay.
 *
 * The owner of the money is CUSTOMER_PRIVATE_KEY by default (--owner ROLE to
 * change). The agent is AGENT_PRIVATE_KEY. Nothing is signed without --yes.
 *
 *   node agent/mandate.js grant --yes                 # cap 0.10 / hour, 1 day, allow MERCHANT
 *   node agent/mandate.js grant --cap 0.2 --period 3600 --hours 24 --merchants 0x…,0x… --yes
 *   node agent/mandate.js show [mandateId]
 *   node agent/mandate.js revoke [mandateId] --yes
 *   node agent/mandate.js intent 0.05 --ref "API credits" --yes   # MERCHANT creates an intent
 */
const { parseUnits, zeroHash } = require('viem');
const {
  TUSD8, PAYGATE, DECIMALS, ERC20_ABI, loadPayGateAbi, accountFor,
  publicClient, walletFor, readMandateId, writeMandateId, fmt, txUrl, revertReason,
} = require('./chain');

const [, , command, positional] = process.argv;
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const EXECUTE = process.argv.includes('--yes');

async function send(account, call, label) {
  if (!EXECUTE) {
    console.log(`  would ${label}`);
    return { hash: null, result: null };
  }
  const { request, result } = await publicClient.simulateContract({ ...call, account });
  const hash = await walletFor(account).writeContract(request);
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`  ${label} — ${txUrl(hash)}`);
  return { hash, result };
}

async function grant(abi) {
  const owner = accountFor(arg('owner', 'CUSTOMER').toUpperCase());
  const agent = accountFor('AGENT');
  const cap = parseUnits(arg('cap', process.env.AGENT_MAX_PER_PERIOD || '0.10'), DECIMALS);
  const period = BigInt(arg('period', process.env.AGENT_PERIOD_SECONDS || '3600'));
  const hours = Number(arg('hours', '24'));
  const expiry = BigInt(Math.floor(Date.now() / 1000) + Math.round(hours * 3600));
  const merchantsArg = arg('merchants', process.env.AGENT_ALLOWED_MERCHANTS || '');
  let merchants = merchantsArg.split(',').map((s) => s.trim()).filter(Boolean);
  if (merchants.length === 0 && process.env.MERCHANT_PRIVATE_KEY) merchants = [accountFor('MERCHANT').address];

  console.log('\nGrant mandate');
  console.log(`  owner      ${owner.address}`);
  console.log(`  agent      ${agent.address}`);
  console.log(`  cap        ${fmt(cap)} per ${period} s`);
  console.log(`  expires    ${new Date(Number(expiry) * 1000).toISOString()}`);
  console.log(`  merchants  ${merchants.length ? merchants.join(', ') : 'any'}\n`);

  // The mandate is the limit; the ERC-20 approval just has to cover it.
  const allowance = await publicClient.readContract({
    address: TUSD8, abi: ERC20_ABI, functionName: 'allowance', args: [owner.address, PAYGATE],
  });
  if (allowance < cap) {
    await send(owner, {
      address: TUSD8, abi: ERC20_ABI, functionName: 'approve', args: [PAYGATE, cap],
    }, `approve ${fmt(cap)} to PayGate`);
  }

  const { result } = await send(owner, {
    address: PAYGATE, abi, functionName: 'grantMandate',
    args: [zeroHash, agent.address, cap, period, expiry, merchants],
  }, 'grantMandate');

  if (result) {
    writeMandateId(result, { owner: owner.address, agent: agent.address });
    console.log(`\n  mandate id ${result}\n  saved to agent/.mandate.json — the agent picks it up from there.`);
  }
  if (!EXECUTE) console.log('\nDry run — nothing signed. Re-run with --yes.');
}

async function show(abi, id) {
  const m = await publicClient.readContract({ address: PAYGATE, abi, functionName: 'getMandate', args: [id] });
  console.log(JSON.stringify(m, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
}

async function revoke(abi, id) {
  const m = await publicClient.readContract({ address: PAYGATE, abi, functionName: 'getMandate', args: [id] });
  const role = arg('owner', 'CUSTOMER').toUpperCase();
  const owner = accountFor(role);
  if (owner.address.toLowerCase() !== m.payer.toLowerCase()) {
    throw new Error(`Mandate owner is ${m.payer}, not ${role} (${owner.address}). Pass --owner ROLE.`);
  }
  console.log(`\nRevoke ${id}`);
  await send(owner, { address: PAYGATE, abi, functionName: 'revoke', args: [id] }, 'revoke');
  if (!EXECUTE) console.log('\nDry run — nothing signed. Re-run with --yes.');
}

async function intent(abi, amount) {
  const merchant = accountFor('MERCHANT');
  const value = parseUnits(amount || '0.05', DECIMALS);
  const ref = arg('ref', `agent-demo-${Date.now()}`);
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 3600);
  console.log(`\nMerchant ${merchant.address} creates an intent for ${fmt(value)} (${ref})`);
  const { result } = await send(merchant, {
    address: PAYGATE, abi, functionName: 'createIntent',
    args: [merchant.address, value, expiresAt, 0n, [], [], ref],
  }, 'createIntent');
  if (result) console.log(`  intent id ${result}`);
  if (!EXECUTE) console.log('\nDry run — nothing signed. Re-run with --yes.');
}

async function main() {
  if (!PAYGATE) throw new Error('PAYGATE_ADDRESS is not set and deployments/aevum.json has none. Deploy first.');
  const abi = loadPayGateAbi();
  const id = positional && positional.startsWith('0x') ? positional : readMandateId();

  switch (command) {
    case 'grant': return grant(abi);
    case 'show':
      if (!id) throw new Error('No mandate id given or saved.');
      return show(abi, id);
    case 'revoke':
      if (!id) throw new Error('No mandate id given or saved.');
      return revoke(abi, id);
    case 'intent': return intent(abi, positional);
    default:
      console.log('Usage: node agent/mandate.js grant|show|revoke|intent [...] [--yes]');
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('\n[mandate]', revertReason(err), '\n');
  process.exitCode = 1;
});
