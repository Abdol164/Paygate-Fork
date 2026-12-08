/**
 * MON-116 — create the demo subscription plan on the deployed Subscriptions
 * contract and record its id. The faucet gives about 1 tUSD8 a day, so the
 * defaults are small and fast.
 *
 *   npm run plan:aevum
 *   PLAN_AMOUNT=0.05 PLAN_INTERVAL=60 npm run plan:aevum
 *
 * The plan's merchant is the signer: MERCHANT_PRIVATE_KEY when set, otherwise
 * the deployer.
 */
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const { readDeployment } = require("./lib/deployments");

const EXPLORER = process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";
const FILE = path.join(__dirname, "..", "deployments", "aevum.json");

async function main() {
  const record = readDeployment();
  const address = process.env.SUBSCRIPTIONS_ADDRESS || record.contracts?.Subscriptions?.address;
  if (!address) throw new Error("Subscriptions is not deployed. Run npm run deploy:aevum first.");

  const signer = process.env.MERCHANT_PRIVATE_KEY
    ? new hre.ethers.Wallet(process.env.MERCHANT_PRIVATE_KEY, hre.ethers.provider)
    : (await hre.ethers.getSigners())[0];

  const amount = hre.ethers.parseUnits(process.env.PLAN_AMOUNT || "0.05", 6);
  const interval = BigInt(process.env.PLAN_INTERVAL || "60");
  const metadataHash = hre.ethers.id(process.env.PLAN_NAME || "PayGate demo plan");

  const subs = await hre.ethers.getContractAt("Subscriptions", address, signer);
  console.log(`Merchant ${signer.address} creates a plan: ${hre.ethers.formatUnits(amount, 6)} tUSD8 every ${interval} s`);

  const planId = await subs.createSimplePlan.staticCall(amount, interval, 0, metadataHash);
  const tx = await subs.createSimplePlan(amount, interval, 0, metadataHash);
  await tx.wait();

  console.log(`Plan id:  ${planId}`);
  console.log(`Tx:       ${EXPLORER}/tx/${tx.hash}`);

  if (hre.network.name === "aevum") {
    const data = readDeployment();
    data.demoPlan = {
      planId, merchant: signer.address, amount: amount.toString(), interval: interval.toString(),
      txHash: tx.hash, createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
  }

  console.log("\nAdd to .env (and the GitHub Pages build vars):");
  console.log(`  VITE_DEMO_PLAN_ID=${planId}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
