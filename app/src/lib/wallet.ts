/**
 * Injected-wallet plumbing: EIP-6963 discovery with an EIP-1193 fallback,
 * plus the chain-switch dance for Aevum (44005). Kept free of React so it can
 * be reused by the <PayButton /> embed in MON-117.
 */
import { createWalletClient, custom, type WalletClient, type Address } from 'viem';
import { aevum, AEVUM_WALLET_CHAIN_PARAMS } from '../chain';

export type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] | object }) => Promise<unknown>;
  on?: (event: string, handler: (...args: any[]) => void) => void;
  removeListener?: (event: string, handler: (...args: any[]) => void) => void;
};

export type WalletInfo = { uuid: string; name: string; icon: string; rdns: string };
export type DiscoveredWallet = { info: WalletInfo; provider: Eip1193Provider };

const CHAIN_ID_HEX = AEVUM_WALLET_CHAIN_PARAMS.chainId;

/** EIP-6963 announces providers asynchronously; collect for a tick, then fall back. */
export function discoverWallets(timeoutMs = 300): Promise<DiscoveredWallet[]> {
  return new Promise((resolve) => {
    const found = new Map<string, DiscoveredWallet>();
    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<DiscoveredWallet>).detail;
      if (detail?.info?.uuid) found.set(detail.info.uuid, detail);
    };
    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));

    window.setTimeout(() => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce);
      if (found.size === 0) {
        const legacy = (window as any).ethereum as Eip1193Provider | undefined;
        if (legacy) {
          found.set('injected', {
            info: { uuid: 'injected', name: 'Injected Wallet', icon: '', rdns: 'injected' },
            provider: legacy,
          });
        }
      }
      resolve([...found.values()]);
    }, timeoutMs);
  });
}

export async function requestAccounts(provider: Eip1193Provider): Promise<Address[]> {
  const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as Address[];
  return accounts ?? [];
}

export async function getChainId(provider: Eip1193Provider): Promise<number> {
  const hex = (await provider.request({ method: 'eth_chainId' })) as string;
  return Number.parseInt(hex, 16);
}

/**
 * Switch to Aevum, adding it first if the wallet has never seen it.
 * 4902 = unrecognised chain. Some wallets nest the code under `.data`.
 */
export async function ensureAevum(provider: Eip1193Provider): Promise<void> {
  try {
    await provider.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: CHAIN_ID_HEX }],
    });
    return;
  } catch (error: any) {
    const code = error?.code ?? error?.data?.originalError?.code;
    if (code !== 4902) throw error;
  }
  await provider.request({
    method: 'wallet_addEthereumChain',
    params: [AEVUM_WALLET_CHAIN_PARAMS],
  });
  await provider.request({
    method: 'wallet_switchEthereumChain',
    params: [{ chainId: CHAIN_ID_HEX }],
  });
}

export function makeWalletClient(provider: Eip1193Provider, account: Address): WalletClient {
  return createWalletClient({ account, chain: aevum, transport: custom(provider) });
}

/** Turn a wallet/RPC rejection into something worth showing a user. */
export function readableError(error: unknown): string {
  const e = error as any;
  const code = e?.code ?? e?.cause?.code;
  if (code === 4001 || /user rejected/i.test(e?.message ?? '')) return 'Request rejected in wallet.';
  if (code === -32002) return 'A wallet request is already open — check your wallet.';
  return e?.shortMessage || e?.details || e?.message || 'Something went wrong.';
}

export function truncateAddress(address?: string, lead = 6, tail = 4): string {
  if (!address) return '';
  return address.length <= lead + tail + 2 ? address : `${address.slice(0, lead)}…${address.slice(-tail)}`;
}
