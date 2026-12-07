require("dotenv").config();
const { defineChain, createPublicClient, http } = require("viem");

const rpcUrl = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";

const aevum = defineChain({
  id: 44005,
  name: "QDay Aevum",
  nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: {
    default: {
      http: [rpcUrl],
      webSocket: [process.env.AEVUM_WS_URL || "wss://rpc-test.qday.info"],
    },
  },
  blockExplorers: {
    default: {
      name: "QDay Aevum Explorer",
      url: process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info",
    },
  },
  testnet: true,
});

async function main() {
  const client = createPublicClient({ chain: aevum, transport: http(rpcUrl) });
  const chainId = await client.getChainId();
  console.log(`[PayGate Agent Skeleton] Connected to QDay Aevum (chainId ${chainId}).`);
  console.log("Mandate execution logic lands in MON-127 after MON-128.");
}

if (require.main === module) {
  main().catch((err) => {
    console.error("[PayGate Agent Error]", err.message || err);
    process.exitCode = 1;
  });
}

module.exports = { aevum };
