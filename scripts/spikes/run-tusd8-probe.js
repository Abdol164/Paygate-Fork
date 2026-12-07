const hre = require("hardhat");
const { updateSpikeRecord } = require("../lib/deployments");

const EXPLORER = process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";
const DEFAULT_TUSD8 = "0x456569838f1d43009A91ebA4263147Afd7233483";

const ERC20_PROBE_ABI = [
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function DOMAIN_SEPARATOR() view returns (bytes32)",
  "function nonces(address) view returns (uint256)",
];

async function main() {
  const tusd8Address = process.env.TUSD8_ADDRESS || DEFAULT_TUSD8;
  const network = await hre.ethers.provider.getNetwork();
  console.log("=== Spike MON-102: tUSD8 ERC-20 Behavior Probe ===");
  console.log(`Network: ${hre.network.name} (chainId ${network.chainId})`);
  console.log(`tUSD8:   ${tusd8Address}`);

  const code = await hre.ethers.provider.getCode(tusd8Address);
  if (code === "0x") {
    throw new Error(`No contract bytecode found at ${tusd8Address} on ${hre.network.name}`);
  }
  console.log(`Bytecode length: ${(code.length - 2) / 2} bytes`);

  const tokenRead = new hre.ethers.Contract(tusd8Address, ERC20_PROBE_ABI, hre.ethers.provider);
  const [name, symbol, decimals, totalSupply] = await Promise.all([
    tokenRead.name(),
    tokenRead.symbol(),
    tokenRead.decimals(),
    tokenRead.totalSupply(),
  ]);

  console.log(`Metadata: name="${name}", symbol="${symbol}", decimals=${decimals}`);
  console.log(`Total supply: ${hre.ethers.formatUnits(totalSupply, decimals)} ${symbol}`);

  if (Number(decimals) !== 6) {
    throw new Error(`Expected tUSD8 decimals === 6, got ${decimals}`);
  }

  let supportsPermit = false;
  try {
    const ds = await tokenRead.DOMAIN_SEPARATOR();
    supportsPermit = Boolean(ds && ds !== hre.ethers.ZeroHash);
    console.log(`EIP-2612 DOMAIN_SEPARATOR: ${ds}`);
  } catch {
    console.log("EIP-2612 permit: not exposed (DOMAIN_SEPARATOR reverted)");
  }

  const signers = await hre.ethers.getSigners();
  if (signers.length === 0) {
    console.log("No DEPLOYER_PRIVATE_KEY set — read-only metadata checks passed; skipping transfer round-trip.");
    return;
  }

  const deployer = signers[0];
  const balance = await tokenRead.balanceOf(deployer.address);
  console.log(`Deployer (${deployer.address}) balance: ${hre.ethers.formatUnits(balance, decimals)} ${symbol}`);

  const probeAmount = 1_000n; // 0.001000 tUSD8
  if (balance < probeAmount) {
    console.log(
      `Insufficient ${symbol} balance (< 0.001 ${symbol}). Claim from https://faucet.qday.info/en and re-run.`
    );
    return;
  }

  const TUSD8Probe = await hre.ethers.getContractFactory("TUSD8Probe");
  const probe = await TUSD8Probe.deploy();
  const deployTx = probe.deploymentTransaction();
  await probe.waitForDeployment();
  const probeAddress = await probe.getAddress();
  console.log(`TUSD8Probe deployed: ${probeAddress}`);
  console.log(`Deploy tx:           ${EXPLORER}/tx/${deployTx.hash}`);

  const token = tokenRead.connect(deployer);
  const approveTx = await token.approve(probeAddress, probeAmount);
  const approveReceipt = await approveTx.wait();
  console.log(`approve() tx:        ${EXPLORER}/tx/${approveReceipt.hash}`);

  const balanceBefore = await token.balanceOf(deployer.address);
  const roundTripTx = await probe.roundTrip(tusd8Address, deployer.address, probeAmount);
  const roundTripReceipt = await roundTripTx.wait();
  const balanceAfter = await token.balanceOf(deployer.address);
  console.log(`roundTrip() tx:      ${EXPLORER}/tx/${roundTripReceipt.hash}`);

  const parsedLog = roundTripReceipt.logs
    .map((l) => {
      try {
        return probe.interface.parseLog(l);
      } catch {
        return null;
      }
    })
    .find((e) => e && e.name === "RoundTripCompleted");

  if (!parsedLog) {
    throw new Error("RoundTripCompleted event not found in receipt");
  }

  const {
    receivedDelta,
    sentDelta,
    transferFromReturnLen,
    transferFromDecodedTrue,
    transferReturnLen,
    transferDecodedTrue,
  } = parsedLog.args;

  console.log(`receivedDelta:           ${receivedDelta} (requested ${probeAmount})`);
  console.log(`sentDelta:               ${sentDelta} (requested ${probeAmount})`);
  console.log(`transferFrom return:     ${transferFromReturnLen} bytes, bool=${transferFromDecodedTrue}`);
  console.log(`transfer return:         ${transferReturnLen} bytes, bool=${transferDecodedTrue}`);
  console.log(`deployer net delta:      ${balanceAfter - balanceBefore} (expected 0)`);

  const exactDelta =
    receivedDelta === probeAmount && sentDelta === probeAmount && balanceAfter === balanceBefore;
  if (!exactDelta) {
    throw new Error("tUSD8 balance delta mismatch — fee-on-transfer or rebasing behavior detected!");
  }

  updateSpikeRecord(hre.network.name, "TUSD8Probe", {
    address: probeAddress,
    tusd8: tusd8Address,
    name,
    symbol,
    decimals: Number(decimals),
    supportsPermit,
    transferFromDecodedTrue,
    transferDecodedTrue,
    exactBalanceDelta: exactDelta,
    deployTxHash: deployTx.hash,
    approveTxHash: approveReceipt.hash,
    roundTripTxHash: roundTripReceipt.hash,
    status: "PASS",
  });

  console.log("RESULT: PASS — tUSD8 is a standard 6-decimal ERC-20 with exact balance deltas.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
