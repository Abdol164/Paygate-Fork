const hre = require("hardhat");
const { readDeployment, updateContractRecord } = require("./lib/deployments");

async function verifyOne(name, record) {
  if (!record || !record.address) {
    console.log(`Skipping ${name}: no deployed address in deployments/aevum.json`);
    return;
  }

  console.log(`Verifying ${name} at ${record.address} on Blockscout...`);
  try {
    await hre.run("verify:verify", {
      address: record.address,
      constructorArguments: record.constructorArgs,
    });
    updateContractRecord(hre.network.name, name, { ...record, verified: true });
    console.log(`${name} verified: ${record.address}`);
  } catch (err) {
    const msg = String(err.message || err);
    if (msg.toLowerCase().includes("already verified")) {
      updateContractRecord(hre.network.name, name, { ...record, verified: true });
      console.log(`${name} is already verified.`);
      return;
    }
    throw err;
  }
}

async function main() {
  const deployment = readDeployment();
  await verifyOne("PayGate", deployment.contracts && deployment.contracts.PayGate);
  await verifyOne("Subscriptions", deployment.contracts && deployment.contracts.Subscriptions);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
