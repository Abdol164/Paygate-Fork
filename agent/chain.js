/**
 * Shared chain access for the agent and its mandate CLI.
 */
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const {
  defineChain, createPublicClient, createWalletClient, http, formatUnits,
} = require('viem');
const { privateKeyToAccount } = require('viem/accounts');

const RPC_URL = process.env.AEVUM_RPC_URL || 'https://rpc-test.qday.info';
const EXPLORER = process.env.AEVUM_EXPLORER_URL || 'https://explorer-test.qday.info';
const TUSD8 = process.env.TUSD8_ADDRESS || '0x456569838f1d43009A91ebA4263147Afd7233483';
const DECIMALS = 6;

const aevum = defineChain({
  id: 44005,
  name: 'QDay Aevum',
  nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: 'QDay Aevum Explorer', url: EXPLORER } },
  testnet: true,
});

const ERC20_ABI = [
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'allowance', stateMutability: 'view', inputs: [{ type: 'address' }, { type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ type: 'address' }, { type: 'uint256' }], outputs: [{ type: 'bool' }] },
];

/** Where the last granted mandate id is remembered between runs. Not a secret. */
const MANDATE_FILE = path.join(__dirname, '.mandate.json');

function deployedAddress(name) {
  const file = path.join(__dirname, '../deployments/aevum.json');
  try {
    const rec = JSON.parse(fs.readFileSync(file, 'utf8'));
    return rec.contracts?.[name]?.address || null;
  } catch {
    return null;
  }
}

const PAYGATE = process.env.PAYGATE_ADDRESS || deployedAddress('PayGate') || '';

function loadPayGateAbi() {
  const file = path.join(__dirname, '../artifacts/contracts/PayGate.sol/PayGate.json');
  if (!fs.existsSync(file)) throw new Error('No PayGate artifact. Run `npm run compile` first.');
  return JSON.parse(fs.readFileSync(file, 'utf8')).abi;
}

function accountFor(role) {
  const key = process.env[`${role}_PRIVATE_KEY`];
  if (!key) throw new Error(`${role}_PRIVATE_KEY is not set in .env`);
  return privateKeyToAccount(key.startsWith('0x') ? key : `0x${key}`);
}

const publicClient = createPublicClient({ chain: aevum, transport: http(RPC_URL) });
const walletFor = (account) => createWalletClient({ account, chain: aevum, transport: http(RPC_URL) });

function readMandateId() {
  if (process.env.AGENT_MANDATE_ID) return process.env.AGENT_MANDATE_ID;
  try {
    return JSON.parse(fs.readFileSync(MANDATE_FILE, 'utf8')).mandateId || null;
  } catch {
    return null;
  }
}

function writeMandateId(mandateId, extra = {}) {
  fs.writeFileSync(MANDATE_FILE, JSON.stringify({ mandateId, ...extra, updatedAt: new Date().toISOString() }, null, 2));
}

const fmt = (v) => `${formatUnits(v, DECIMALS)} tUSD8`;
const txUrl = (hash) => `${EXPLORER}/tx/${hash}`;

/** The contract's own error name, when viem decoded one. */
function revertReason(err) {
  const reverted = typeof err?.walk === 'function'
    ? err.walk((e) => e?.name === 'ContractFunctionRevertedError')
    : null;
  const data = reverted?.data || err?.cause?.data;
  if (data?.errorName) {
    const args = (data.args || []).map((a) => (typeof a === 'bigint' ? a.toString() : a)).join(', ');
    return `${data.errorName}(${args})`;
  }
  return err?.shortMessage || err?.message || String(err);
}

module.exports = {
  aevum, RPC_URL, EXPLORER, TUSD8, PAYGATE, DECIMALS, ERC20_ABI,
  loadPayGateAbi, accountFor, publicClient, walletFor,
  readMandateId, writeMandateId, fmt, txUrl, revertReason,
};
