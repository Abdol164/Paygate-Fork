const fs = require("fs");
const path = require("path");

const DEPLOYMENT_FILE = path.join(__dirname, "..", "..", "deployments", "aevum.json");

function readDeployment() {
  if (!fs.existsSync(DEPLOYMENT_FILE)) {
    return {
      network: "aevum",
      chainId: 44005,
      rpcUrl: "https://rpc-test.qday.info",
      explorerUrl: "https://explorer-test.qday.info",
      tusd8: "0x456569838f1d43009A91ebA4263147Afd7233483",
      contracts: { PayGate: null, Subscriptions: null },
      spikes: { GuardProbe: null, TUSD8Probe: null, EIP712Verifier: null },
    };
  }
  return JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, "utf8"));
}

function updateContractRecord(networkName, key, record) {
  if (networkName !== "aevum") return;
  const data = readDeployment();
  data.contracts = data.contracts || {};
  data.contracts[key] = {
    ...record,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(DEPLOYMENT_FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function updateSpikeRecord(networkName, key, record) {
  if (networkName !== "aevum") return;
  const data = readDeployment();
  data.spikes = data.spikes || {};
  data.spikes[key] = {
    ...record,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(DEPLOYMENT_FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
}

/**
 * Disassembles EVM bytecode (stripping CBOR metadata tail) to scan for Cancun opcodes:
 * 0x5c = TLOAD, 0x5d = TSTORE, 0x5e = MCOPY, 0x49 = BLOBHASH, 0x4a = BLOBBASEFEE
 */
function scanForCancunOpcodes(hexBytecode) {
  const clean = hexBytecode.startsWith("0x") ? hexBytecode.slice(2) : hexBytecode;
  const bytes = Buffer.from(clean, "hex");

  // Strip Solidity CBOR metadata at end if present (last 2 bytes = big-endian metadata length)
  let codeEnd = bytes.length;
  if (bytes.length > 2) {
    const metaLen = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1];
    if (metaLen > 0 && metaLen + 2 < bytes.length && bytes[bytes.length - 2 - metaLen] === 0xa2) {
      codeEnd = bytes.length - 2 - metaLen;
    }
  }

  const CANCUN_OPCODES = new Map([
    [0x49, "BLOBHASH"],
    [0x4a, "BLOBBASEFEE"],
    [0x5c, "TLOAD"],
    [0x5d, "TSTORE"],
    [0x5e, "MCOPY"],
  ]);

  const found = [];
  let pc = 0;
  while (pc < codeEnd) {
    const op = bytes[pc];
    // JUMPDEST / STOP / INVALID boundary heuristic note: skip PUSH1..PUSH32 immediate bytes
    if (op >= 0x60 && op <= 0x7f) {
      const pushBytes = op - 0x5f;
      pc += 1 + pushBytes;
      continue;
    }
    if (CANCUN_OPCODES.has(op)) {
      found.push({ pc, opcode: `0x${op.toString(16)}`, name: CANCUN_OPCODES.get(op) });
    }
    pc += 1;
  }
  return found;
}

module.exports = {
  readDeployment,
  updateContractRecord,
  updateSpikeRecord,
  scanForCancunOpcodes,
};
