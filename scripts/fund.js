/**
 * Fan out tQDAY (gas) and tUSD8 from the funder account to the other role
 * accounts. The faucet only pays out to one eligible address, so everything
 * is claimed in one place and distributed from here.
 *
 *   npm run fund                          # dry run: prints the plan, sends nothing
 *   npm run fund -- --yes                 # execute
 *   npm run fund -- --gas 0.02 --token 0.25 --yes
 *   npm run fund -- --to merchant,customer --yes
 *   npm run fund -- --from MERCHANT --yes # fund from a different role
 */
require('dotenv').config();
const {
  createPublicClient, createWalletClient, http, defineChain,
  parseEther, parseUnits, formatEther, formatUnits,
} = require('viem');
const { privateKeyToAccount } = require('viem/accounts');

const ROLES = ['DEPLOYER', 'MERCHANT', 'CUSTOMER', 'SUBSCRIBER', 'AGENT', 'PLATFORM'];
const RPC_URL = process.env.AEVUM_RPC_URL || 'https://rpc-test.qday.info';
const EXPLORER = process.env.AEVUM_EXPLORER_URL || 'https://explorer-test.qday.info';
const TUSD8 = process.env.TUSD8_ADDRESS || '0x456569838f1d43009A91ebA4263147Afd7233483';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const EXECUTE = process.argv.includes('--yes');
const GAS_EACH = arg('gas', '0.01');
const TOKEN_EACH = arg('token', '0.1');
const FROM_ROLE = arg('from', 'DEPLOYER').toUpperCase();
const ONLY = arg('to', '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);

const aevum = defineChain({
  id: 44005,
  name: 'Aevum Testnet',
  nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: 'Aevum Explorer', url: EXPLORER } },
});

const ERC20 = [
  { name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { name: 'decimals', type: 'function', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { name: 'transfer', type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'v', type: 'uint256' }], outputs: [{ type: 'bool' }] },
];

async function main() {
  const funderKey = process.env[`${FROM_ROLE}_PRIVATE_KEY`];
  if (!funderKey) {
    console.error(`No ${FROM_ROLE}_PRIVATE_KEY in .env`);
    process.exit(1);
  }
  const funder = privateKeyToAccount(funderKey);

  const targets = ROLES
    .filter(r => r !== FROM_ROLE)
    .filter(r => ONLY.length === 0 || ONLY.includes(r))
    .map(r => ({ role: r, key: process.env[`${r}_PRIVATE_KEY`] }))
    .filter(t => t.key)
    .map(t => ({ role: t.role.toLowerCase(), address: privateKeyToAccount(t.key).address }));

  if (targets.length === 0) {
    console.error('No target accounts. Check --to and the keys in .env');
    process.exit(1);
  }

  const publicClient = createPublicClient({ chain: aevum, transport: http(RPC_URL) });
  const wallet = createWalletClient({ account: funder, chain: aevum, transport: http(RPC_URL) });

  let decimals = 6;
  try {
    decimals = await publicClient.readContract({ address: TUSD8, abi: ERC20, functionName: 'decimals' });
  } catch {
    console.warn(`! Could not read decimals at ${TUSD8} — assuming ${decimals}`);
  }

  const gasEach = parseEther(GAS_EACH);
  const tokenEach = parseUnits(TOKEN_EACH, decimals);
  const gasTotal = gasEach * BigInt(targets.length);
  const tokenTotal = tokenEach * BigInt(targets.length);

  const [gasBal, tokenBal] = await Promise.all([
    publicClient.getBalance({ address: funder.address }),
    publicClient.readContract({ address: TUSD8, abi: ERC20, functionName: 'balanceOf', args: [funder.address] }).catch(() => 0n),
  ]);

  console.log(`\nFunder ${FROM_ROLE.toLowerCase()} ${funder.address}`);
  console.log(`  holds ${formatEther(gasBal)} tQDAY and ${formatUnits(tokenBal, decimals)} tUSD8\n`);
  console.log(`Plan: ${GAS_EACH} tQDAY + ${TOKEN_EACH} tUSD8 to each of ${targets.length} account(s)`);
  targets.forEach(t => console.log(`  ${t.role.padEnd(11)} ${t.address}`));
  console.log(`\nNeeds ${formatEther(gasTotal)} tQDAY + ${formatUnits(tokenTotal, decimals)} tUSD8, plus gas for ${targets.length * 2} transactions.`);

  const sendGas = gasEach > 0n;
  const sendToken = tokenEach > 0n;
  if (sendGas && gasBal <= gasTotal) {
    console.error(`\nNot enough tQDAY: holds ${formatEther(gasBal)}, needs more than ${formatEther(gasTotal)} (transfers cost gas too).`);
    process.exit(1);
  }
  if (sendToken && tokenBal < tokenTotal) {
    console.error(`\nNot enough tUSD8: holds ${formatUnits(tokenBal, decimals)}, needs ${formatUnits(tokenTotal, decimals)}.`);
    console.error('Lower it with --token, or claim more from the faucet first.');
    process.exit(1);
  }

  if (!EXECUTE) {
    console.log('\nDry run. Nothing sent. Re-run with --yes to execute.\n');
    return;
  }

  for (const t of targets) {
    if (sendGas) {
      const hash = await wallet.sendTransaction({ to: t.address, value: gasEach });
      await publicClient.waitForTransactionReceipt({ hash });
      console.log(`gas   -> ${t.role.padEnd(11)} ${EXPLORER}/tx/${hash}`);
    }
    if (sendToken) {
      const hash = await wallet.writeContract({ address: TUSD8, abi: ERC20, functionName: 'transfer', args: [t.address, tokenEach] });
      await publicClient.waitForTransactionReceipt({ hash });
      console.log(`tUSD8 -> ${t.role.padEnd(11)} ${EXPLORER}/tx/${hash}`);
    }
  }
  console.log('\nDone. Run `npm run balances` to confirm.\n');
}

main().catch((e) => { console.error(e.shortMessage || e.message || e); process.exit(1); });
