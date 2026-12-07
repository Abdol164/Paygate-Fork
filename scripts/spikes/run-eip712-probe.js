const hre = require("hardhat");
const { privateKeyToAccount } = require("viem/accounts");
const { updateSpikeRecord } = require("../lib/deployments");

const EXPLORER = process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer account configured. Set DEPLOYER_PRIVATE_KEY in .env.");
  }

  const network = await hre.ethers.provider.getNetwork();
  const chainId = Number(network.chainId);
  console.log("=== Spike MON-101: EIP-712 Signature Verification on Chain 44005 ===");
  console.log(`Network:  ${hre.network.name} (chainId ${chainId})`);
  console.log(`Signer:   ${deployer.address}`);

  const EIP712Verifier = await hre.ethers.getContractFactory("EIP712Verifier");
  const verifier = await EIP712Verifier.deploy();
  const deployTx = verifier.deploymentTransaction();
  await verifier.waitForDeployment();
  const verifierAddress = await verifier.getAddress();

  console.log(`EIP712Verifier deployed: ${verifierAddress}`);
  console.log(`Deploy tx:               ${EXPLORER}/tx/${deployTx.hash}`);

  const domain = {
    name: "PayGateSpike",
    version: "1",
    chainId,
    verifyingContract: verifierAddress,
  };

  const types = {
    SignedIntent: [
      { name: "id", type: "bytes32" },
      { name: "merchant", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "metadataHash", type: "bytes32" },
      { name: "expiry", type: "uint64" },
    ],
  };

  const intent = {
    id: hre.ethers.id("spike-intent-001"),
    merchant: deployer.address,
    amount: 50_000_000n, // 50 tUSD8
    metadataHash: hre.ethers.id("invoice:order-42"),
    expiry: BigInt(Math.floor(Date.now() / 1000) + 3600),
  };

  // 1) Sign with ethers v6 Signer (simulates wallet eth_signTypedData_v4)
  const ethersSig = await deployer.signTypedData(domain, types, intent);
  const recoveredEthers = await verifier.verify(intent, ethersSig);
  console.log(`Recovered (ethers signTypedData): ${recoveredEthers}`);

  if (recoveredEthers.toLowerCase() !== deployer.address.toLowerCase()) {
    throw new Error(`Ethers EIP-712 recovery mismatch: expected ${deployer.address}, got ${recoveredEthers}`);
  }

  // 2) If DEPLOYER_PRIVATE_KEY is present, also verify viem signTypedData parity
  let viemVerified = false;
  if (process.env.DEPLOYER_PRIVATE_KEY) {
    const pk = process.env.DEPLOYER_PRIVATE_KEY.startsWith("0x")
      ? process.env.DEPLOYER_PRIVATE_KEY
      : `0x${process.env.DEPLOYER_PRIVATE_KEY}`;
    const viemAccount = privateKeyToAccount(pk);
    const viemSig = await viemAccount.signTypedData({
      domain,
      types,
      primaryType: "SignedIntent",
      message: intent,
    });
    const recoveredViem = await verifier.verify(intent, viemSig);
    console.log(`Recovered (viem signTypedData):   ${recoveredViem}`);
    if (recoveredViem.toLowerCase() !== viemAccount.address.toLowerCase()) {
      throw new Error(`Viem EIP-712 recovery mismatch: expected ${viemAccount.address}, got ${recoveredViem}`);
    }
    viemVerified = true;
  }

  updateSpikeRecord(hre.network.name, "EIP712Verifier", {
    address: verifierAddress,
    signer: deployer.address,
    deployTxHash: deployTx.hash,
    chainId,
    ethersVerified: true,
    viemVerified,
    status: "PASS",
  });

  console.log("RESULT: PASS — EIP-712 & ecrecover match client signTypedData on chain 44005.");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
