/**
 * Print tQDAY (gas) and tUSD8 balances for every role account plus any
 * WATCH_ADDRESSES, so faucet claims can be recorded in one place.
 *
 *   npm run balances
 */
require('dotenv').config();
const { createPublicClient, http, defineChain, formatEther, formatUnits, getAddress } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');

const ROLES = ['DEPLOYER', 'MERCHANT', 'CUSTOMER', 'SUBSCRIBER', 'AGENT', 'PLATFORM'];
const RPC_URL = process.env.AEVUM_RPC_URL || 'https://rpc-test.qday.info';
const EXPLORER = process.env.AEVUM_EXPLORER_URL || 'https://explorer-test.qday.info';
const TUSD8 = process.env.TUSD8_ADDRESS || '0x456569838f1d43009A91ebA4263147Afd7233483';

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
  { name: 'symbol', type: 'function', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
];

function collectAccounts() {
  const accounts = [];
  for (const role of ROLES) {
    const pk = process.env[`${role}_PRIVATE_KEY`];
    if (!pk) continue;
    try {
      accounts.push({ label: role.toLowerCase(), address: privateKeyToAccount(pk).address });
    } catch {
      console.warn(`! ${role}_PRIVATE_KEY is not a valid key — skipped`);
    }
  }
  for (const raw of (process.env.WATCH_ADDRESSES || '').split(',')) {
    const a = raw.trim();
    if (!a) continue;
    try {
      accounts.push({ label: 'watch', address: getAddress(a) });
    } catch {
      console.warn(`! WATCH_ADDRESSES entry is not an address — skipped: ${a}`);
    }
  }
  return accounts;
}

async function main() {
  const accounts = collectAccounts();
  if (accounts.length === 0) {
    console.error('No accounts found. Is .env present with <ROLE>_PRIVATE_KEY entries?');
    process.exit(1);
  }

  const client = createPublicClient({ chain: aevum, transport: http(RPC_URL) });

  const [chainId, blockNumber] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
  if (chainId !== 44005) {
    console.error(`Wrong chain: RPC reports ${chainId}, expected 44005. Check AEVUM_RPC_URL.`);
    process.exit(1);
  }

  let tokenSymbol = 'tUSD8';
  let tokenDecimals = 6;
  try {
    [tokenSymbol, tokenDecimals] = await Promise.all([
      client.readContract({ address: TUSD8, abi: ERC20, functionName: 'symbol' }),
      client.readContract({ address: TUSD8, abi: ERC20, functionName: 'decimals' }),
    ]);
  } catch {
    console.warn(`! Could not read token metadata at ${TUSD8} — assuming ${tokenSymbol}/${tokenDecimals}`);
  }

  const rows = await Promise.all(accounts.map(async (acct) => {
    const [gas, token] = await Promise.all([
      client.getBalance({ address: acct.address }),
      client.readContract({ address: TUSD8, abi: ERC20, functionName: 'balanceOf', args: [acct.address] })
        .catch(() => null),
    ]);
    return {
      ...acct,
      gas,
      gasText: formatEther(gas),
      tokenText: token === null ? 'error' : formatUnits(token, tokenDecimals),
    };
  }));

  console.log(`\nAevum Testnet (chain ${chainId}) @ block ${blockNumber}`);
  console.log(`RPC ${RPC_URL}`);
  console.log(`${tokenSymbol} ${TUSD8} (${tokenDecimals} decimals)\n`);

  const w = Math.max(...rows.map(r => r.label.length), 7);
  console.log(`${'ROLE'.padEnd(w)}  ${'ADDRESS'.padEnd(42)}  ${'tQDAY'.padStart(14)}  ${tokenSymbol.padStart(14)}`);
  console.log('-'.repeat(w + 42 + 14 + 14 + 6));
  for (const r of rows) {
    console.log(`${r.label.padEnd(w)}  ${r.address}  ${r.gasText.padStart(14)}  ${r.tokenText.padStart(14)}`);
  }

  const empty = rows.filter(r => r.gas === 0n);
  console.log('');
  if (empty.length === 0) {
    console.log('All accounts hold gas.');
  } else {
    console.log(`${empty.length}/${rows.length} account(s) still have no tQDAY: ${empty.map(r => r.label).join(', ')}`);
  }
  console.log('');
}

main().catch((e) => { console.error(e.shortMessage || e.message || e); process.exit(1); });
