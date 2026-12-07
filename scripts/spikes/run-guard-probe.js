const hre = require("hardhat");
const { updateSpikeRecord, scanForCancunOpcodes } = require("../lib/deployments");

const EXPLORER = process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer account configured. Set DEPLOYER_PRIVATE_KEY in .env.");
  }

  const network = await hre.ethers.provider.getNetwork();
  console.log("=== Spike MON-103: Toolchain & ReentrancyGuard (Shanghai) ===");
  console.log(`Network:  ${hre.network.name} (chainId ${network.chainId})`);
  console.log(`Deployer: ${deployer.address}`);

  const artifact = await hre.artifacts.readArtifact("GuardProbe");
  const cancunHits = scanForCancunOpcodes(artifact.deployedBytecode);
  console.log(`Cancun opcodes in deployedBytecode: ${cancunHits.length}`);
  if (cancunHits.length > 0) {
    console.warn("WARNING: Possible Cancun opcode bytes detected:", cancunHits);
  }

  const GuardProbe = await hre.ethers.getContractFactory("GuardProbe");
  const probe = await GuardProbe.deploy();
  const deployTx = probe.deploymentTransaction();
  await probe.waitForDeployment();
  const address = await probe.getAddress();

  console.log(`GuardProbe deployed: ${address}`);
  console.log(`Deploy tx:           ${EXPLORER}/tx/${deployTx.hash}`);

  const pingTx = await probe.ping();
  const receipt = await pingTx.wait();
  const counter = await probe.counter();
  const lastCaller = await probe.lastCaller();

  console.log(`ping() tx:           ${EXPLORER}/tx/${receipt.hash}`);
  console.log(`counter:             ${counter.toString()} (expected 1)`);
  console.log(`lastCaller:          ${lastCaller}`);

  if (counter !== 1n || lastCaller.toLowerCase() !== deployer.address.toLowerCase()) {
    throw new Error("GuardProbe state mismatch after ping()");
  }

  updateSpikeRecord(hre.network.name, "GuardProbe", {
    address,
    deployer: deployer.address,
    deployTxHash: deployTx.hash,
    pingTxHash: receipt.hash,
    gasUsed: receipt.gasUsed.toString(),
    evmVersion: "shanghai",
    solc: "0.8.24",
    status: "PASS",
  });

  console.log("RESULT: PASS — ReentrancyGuard deploys and executes cleanly on Shanghai.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
