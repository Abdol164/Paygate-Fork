/**
 * MON-112 — the Dec 9 gate, live on Aevum: an intent with a split that settles
 * after its refund window, and a second intent the payer refunds.
 *
 *   node scripts/e2e-aevum.js          # dry run
 *   node scripts/e2e-aevum.js --yes    # sign, and record tx hashes in deployments/aevum.json
 *
 * Uses MERCHANT, CUSTOMER and PLATFORM keys from .env. Spends 0.02 tUSD8 net.
 */
const fs = require('fs');
const path = require('path');
const { parseUnits } = require('viem');
const {
  TUSD8, PAYGATE, DECIMALS, ERC20_ABI, loadPayGateAbi, accountFor,
  publicClient, walletFor, fmt, txUrl,
} = require('../agent/chain');

const EXECUTE = process.argv.includes('--yes');
const FILE = path.join(__dirname, '../deployments/aevum.json');
const STATUS = ['Pending', 'Paid', 'Finalized', 'Refunded', 'Expired', 'Cancelled'];
const log = [];

async function send(account, call, label) {
  const { request, result } = await publicClient.simulateContract({ ...call, account });
  const hash = await walletFor(account).writeContract(request);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${label} reverted: ${txUrl(hash)}`);
  console.log(`  ${label.padEnd(34)} ${txUrl(hash)}`);
  log.push({ step: label, txHash: hash });
  return result;
}

const status = async (abi, id) =>
  STATUS[Number((await publicClient.readContract({ address: PAYGATE, abi, functionName: 'getIntent', args: [id] })).status)];
const bal = (a) => publicClient.readContract({ address: TUSD8, abi: ERC20_ABI, functionName: 'balanceOf', args: [a] });

async function main() {
  const abi = loadPayGateAbi();
  const merchant = accountFor('MERCHANT');
  const customer = accountFor('CUSTOMER');
  const platform = accountFor('PLATFORM');
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const a = parseUnits('0.02', DECIMALS);
  const b = parseUnits('0.01', DECIMALS);

  console.log(`PayGate ${PAYGATE}`);
  console.log(`A: ${fmt(a)}, split 70% merchant / 30% partner, 60 s refund window → finalize`);
  console.log(`B: ${fmt(b)}, 300 s refund window → payer refunds`);
  if (!EXECUTE) return console.log('\nDry run — nothing signed. Re-run with --yes.');

  const before = { merchant: await bal(merchant.address), partner: await bal(platform.address) };

  console.log('\nIntent A — split and settle');
  const idA = await send(merchant, {
    address: PAYGATE, abi, functionName: 'createIntent',
    args: [merchant.address, a, expiresAt, 60n, [merchant.address, platform.address], [7000, 3000], 'gate-split'],
  }, 'createIntent (70/30 split)');
  await send(customer, { address: TUSD8, abi: ERC20_ABI, functionName: 'approve', args: [PAYGATE, a + b] }, 'approve tUSD8');
  await send(customer, { address: PAYGATE, abi, functionName: 'pay', args: [idA] }, 'pay A');
  console.log(`  status: ${await status(abi, idA)} — waiting out the 60 s refund window…`);

  console.log('\nIntent B — refund');
  const idB = await send(merchant, {
    address: PAYGATE, abi, functionName: 'createIntent',
    args: [merchant.address, b, expiresAt, 300n, [], [], 'gate-refund'],
  }, 'createIntent');
  await send(customer, { address: PAYGATE, abi, functionName: 'pay', args: [idB] }, 'pay B');
  await send(customer, { address: PAYGATE, abi, functionName: 'refund', args: [idB] }, 'refund B');
  console.log(`  status: ${await status(abi, idB)}`);

  // Wait on chain time, not wall time.
  const { paidAt, refundWindow } = await publicClient.readContract({ address: PAYGATE, abi, functionName: 'getIntent', args: [idA] });
  for (;;) {
    const { timestamp } = await publicClient.getBlock();
    if (timestamp > paidAt + refundWindow) break;
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log('\nIntent A — finalize');
  await send(merchant, { address: PAYGATE, abi, functionName: 'finalize', args: [idA] }, 'finalize A');
  console.log(`  status: ${await status(abi, idA)}`);
  const gained = { merchant: (await bal(merchant.address)) - before.merchant, partner: (await bal(platform.address)) - before.partner };
  console.log(`  merchant +${fmt(gained.merchant)} · partner +${fmt(gained.partner)} (after the platform fee)`);

  const rec = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  rec.gate = {
    ranAt: new Date().toISOString(),
    intentA: { id: idA, amount: '0.02', split: '70/30', status: await status(abi, idA),
      merchantReceived: gained.merchant.toString(), partnerReceived: gained.partner.toString() },
    intentB: { id: idB, amount: '0.01', status: await status(abi, idB) },
    txs: log,
  };
  fs.writeFileSync(FILE, JSON.stringify(rec, null, 2) + '\n');
  console.log('\nRecorded in deployments/aevum.json → gate');
}

main().catch((e) => { console.error('\n[e2e]', e.shortMessage || e.message); process.exitCode = 1; });
