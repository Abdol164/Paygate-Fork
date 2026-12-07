/**
 * Generate app/src/lib/abi.ts from the compiled Hardhat artifacts, so the
 * frontend's typed hooks follow the contracts instead of drifting from them.
 *
 *   npm run abi          (runs automatically after `npm run compile`)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'app/src/lib/abi.ts');
const SOURCES = [
  { name: 'PAYGATE_ABI', artifact: 'artifacts/contracts/PayGate.sol/PayGate.json' },
  { name: 'SUBSCRIPTIONS_ABI', artifact: 'artifacts/contracts/Subscriptions.sol/Subscriptions.json' },
];

const ERC20 = `/**
 * tUSD8 on Aevum. Confirmed on chain in MON-102: 6 decimals, standard bool
 * returns, exact balance deltas (no fee on transfer), and EIP-2612 permit.
 */
export const ERC20_ABI = [
  { type: 'function', name: 'name', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'totalSupply', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'allowance', stateMutability: 'view', inputs: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'value', type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'transfer', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'nonces', stateMutability: 'view', inputs: [{ name: 'owner', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'DOMAIN_SEPARATOR', stateMutability: 'view', inputs: [], outputs: [{ type: 'bytes32' }] },
  { type: 'function', name: 'permit', stateMutability: 'nonpayable', inputs: [
      { name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }, { name: 'value', type: 'uint256' },
      { name: 'deadline', type: 'uint256' }, { name: 'v', type: 'uint8' }, { name: 'r', type: 'bytes32' }, { name: 's', type: 'bytes32' },
    ], outputs: [] },
] as const;
`;

const parts = [
  '// GENERATED FILE — do not edit by hand.',
  '// Regenerate with `npm run abi` (runs automatically after `npm run compile`).',
  '',
];

for (const src of SOURCES) {
  const file = path.join(ROOT, src.artifact);
  if (!fs.existsSync(file)) {
    console.warn(`! missing artifact, skipping ${src.name}: ${src.artifact}`);
    continue;
  }
  const { abi } = JSON.parse(fs.readFileSync(file, 'utf8'));
  parts.push(`export const ${src.name} = ${JSON.stringify(abi, null, 2)} as const;`, '');
}

parts.push(ERC20);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, parts.join('\n'));
console.log(`wrote ${path.relative(ROOT, OUT)} (${SOURCES.length} contract ABIs + ERC20)`);
