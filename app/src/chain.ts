import { defineChain, createPublicClient, http } from 'viem';

export const AEVUM_RPC_URL =
  import.meta.env.VITE_AEVUM_RPC_URL || 'https://rpc-test.qday.info';
export const AEVUM_EXPLORER_URL =
  import.meta.env.VITE_AEVUM_EXPLORER_URL || 'https://explorer-test.qday.info';
export const TUSD8_ADDRESS = (import.meta.env.VITE_TUSD8_ADDRESS ||
  '0x456569838f1d43009A91ebA4263147Afd7233483') as `0x${string}`;
export const TUSD8_DECIMALS = 6;

/** Set once MON-111 deploys PayGate; empty until then so the UI can say so. */
export const PAYGATE_ADDRESS = (import.meta.env.VITE_PAYGATE_ADDRESS || '') as `0x${string}` | '';
export const SUBSCRIPTIONS_ADDRESS = (import.meta.env.VITE_SUBSCRIPTIONS_ADDRESS || '') as `0x${string}` | '';

export const aevum = defineChain({
  id: 44005,
  name: 'QDay Aevum',
  nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 },
  rpcUrls: {
    default: {
      http: [AEVUM_RPC_URL],
      webSocket: ['wss://rpc-test.qday.info'],
    },
  },
  blockExplorers: {
    default: { name: 'QDay Aevum Explorer', url: AEVUM_EXPLORER_URL },
  },
  testnet: true,
});

/** EIP-3085 wallet_addEthereumChain payload for chain 44005 (0xABE5) */
export const AEVUM_WALLET_CHAIN_PARAMS = {
  chainId: '0xABE5',
  chainName: 'QDay Aevum',
  nativeCurrency: {
    name: 'tQDAY',
    symbol: 'tQDAY',
    decimals: 18,
  },
  rpcUrls: [AEVUM_RPC_URL],
  blockExplorerUrls: [AEVUM_EXPLORER_URL],
} as const;

export const publicClient = createPublicClient({
  chain: aevum,
  transport: http(AEVUM_RPC_URL),
});

export function explorerTxUrl(txHash: string): string {
  return `${AEVUM_EXPLORER_URL}/tx/${txHash}`;
}

export function explorerAddressUrl(address: string): string {
  return `${AEVUM_EXPLORER_URL}/address/${address}`;
}
