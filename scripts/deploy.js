const hre = require("hardhat");
const {
  readDeployment,
  updateContractRecord,
  scanForCancunOpcodes,
} = require("./lib/deployments");

const DEFAULT_TUSD8 = "0x456569838f1d43009A91ebA4263147Afd7233483";
const EXPLORER = process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer account configured. Set DEPLOYER_PRIVATE_KEY in .env.");
  }

  const network = await hre.ethers.provider.getNetwork();
  const chainId = Number(network.chainId);
  const tusd8Address = process.env.TUSD8_ADDRESS || DEFAULT_TUSD8;
  const ownerAddress = process.env.OWNER_ADDRESS || deployer.address;
  const feeRecipient = process.env.PLATFORM_FEE_RECIPIENT || deployer.address;

  console.log("=== PayGate & Subscriptions Deployment (MON-111) ===");
  console.log(`Network:         ${hre.network.name} (chainId ${chainId})`);
  console.log(`Deployer:        ${deployer.address}`);
  console.log(`Initial Owner:   ${ownerAddress}`);
  console.log(`Fee Recipient:   ${feeRecipient}`);
  console.log(`tUSD8 Token:     ${tusd8Address}`);

  for (const name of ["PayGate", "Subscriptions"]) {
    const artifact = await hre.artifacts.readArtifact(name);
    const cancunHits = scanForCancunOpcodes(artifact.deployedBytecode);
    if (cancunHits.length > 0) {
      throw new Error(`${name} bytecode contains Cancun opcodes incompatible with Aevum Shanghai EVM!`);
    }
  }

  const PayGate = await hre.ethers.getContractFactory("PayGate");
  const payGate = await PayGate.deploy(tusd8Address, ownerAddress, feeRecipient);
  const payGateTx = payGate.deploymentTransaction();
  const payGateReceipt = await payGateTx.wait();
  const payGateAddress = await payGate.getAddress();

  console.log(`\nPayGate deployed:       ${payGateAddress}`);
  console.log(`PayGate deploy tx:      ${EXPLORER}/tx/${payGateTx.hash}`);

  updateContractRecord(hre.network.name, "PayGate", {
    address: payGateAddress,
    deployer: deployer.address,
    owner: ownerAddress,
    platformFeeRecipient: feeRecipient,
    token: tusd8Address,
    constructorArgs: [tusd8Address, ownerAddress, feeRecipient],
    deployTxHash: payGateTx.hash,
    blockNumber: payGateReceipt.blockNumber,
    gasUsed: payGateReceipt.gasUsed.toString(),
    evmVersion: "shanghai",
    solc: "0.8.24",
    verified: false,
  });

  const Subscriptions = await hre.ethers.getContractFactory("Subscriptions");
  const subscriptions = await Subscriptions.deploy(tusd8Address, ownerAddress, feeRecipient);
  const subsTx = subscriptions.deploymentTransaction();
  const subsReceipt = await subsTx.wait();
  const subsAddress = await subscriptions.getAddress();

  console.log(`Subscriptions deployed: ${subsAddress}`);
  console.log(`Subscriptions tx:       ${EXPLORER}/tx/${subsTx.hash}`);

  updateContractRecord(hre.network.name, "Subscriptions", {
    address: subsAddress,
    deployer: deployer.address,
    owner: ownerAddress,
    platformFeeRecipient: feeRecipient,
    token: tusd8Address,
    constructorArgs: [tusd8Address, ownerAddress, feeRecipient],
    deployTxHash: subsTx.hash,
    blockNumber: subsReceipt.blockNumber,
    gasUsed: subsReceipt.gasUsed.toString(),
    evmVersion: "shanghai",
    solc: "0.8.24",
    verified: false,
  });

  const current = readDeployment();
  console.log("\nUpdated deployments record:", JSON.stringify(current.contracts, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
