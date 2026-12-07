import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Address, WalletClient } from 'viem';
import { aevum } from '../chain';
import {
  discoverWallets, ensureAevum, getChainId, makeWalletClient,
  readableError, requestAccounts,
  type DiscoveredWallet, type Eip1193Provider,
} from '../lib/wallet';

export type WalletState = {
  wallets: DiscoveredWallet[];
  provider: Eip1193Provider | null;
  walletName: string | null;
  address: Address | null;
  chainId: number | null;
  walletClient: WalletClient | null;
  isOnAevum: boolean;
  connecting: boolean;
  switching: boolean;
  error: string | null;
  connect: (wallet?: DiscoveredWallet) => Promise<void>;
  disconnect: () => void;
  switchToAevum: () => Promise<void>;
  clearError: () => void;
};

export function useWallet(): WalletState {
  const [wallets, setWallets] = useState<DiscoveredWallet[]>([]);
  const [active, setActive] = useState<DiscoveredWallet | null>(null);
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    discoverWallets().then((found) => { if (!cancelled) setWallets(found); });
    return () => { cancelled = true; };
  }, []);

  // Wallets can change account or network behind our back; follow both.
  useEffect(() => {
    const provider = active?.provider;
    if (!provider?.on) return;
    const onAccounts = (accounts: string[]) => {
      if (!accounts.length) { setAddress(null); setActive(null); }
      else setAddress(accounts[0] as Address);
    };
    const onChain = (hex: string) => setChainId(Number.parseInt(hex, 16));
    provider.on('accountsChanged', onAccounts);
    provider.on('chainChanged', onChain);
    return () => {
      provider.removeListener?.('accountsChanged', onAccounts);
      provider.removeListener?.('chainChanged', onChain);
    };
  }, [active]);

  const connect = useCallback(async (wallet?: DiscoveredWallet) => {
    const target = wallet ?? active ?? wallets[0];
    if (!target) {
      setError('No wallet detected. Install MetaMask or another EIP-1193 wallet.');
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const accounts = await requestAccounts(target.provider);
      if (!accounts.length) throw new Error('Wallet returned no accounts.');
      await ensureAevum(target.provider);
      setActive(target);
      setAddress(accounts[0]);
      setChainId(await getChainId(target.provider));
    } catch (e) {
      setError(readableError(e));
    } finally {
      setConnecting(false);
    }
  }, [active, wallets]);

  const switchToAevum = useCallback(async () => {
    if (!active) return;
    setSwitching(true);
    setError(null);
    try {
      await ensureAevum(active.provider);
      setChainId(await getChainId(active.provider));
    } catch (e) {
      setError(readableError(e));
    } finally {
      setSwitching(false);
    }
  }, [active]);

  const disconnect = useCallback(() => {
    setActive(null); setAddress(null); setChainId(null); setError(null);
  }, []);

  const walletClient = useMemo(
    () => (active && address ? makeWalletClient(active.provider, address) : null),
    [active, address],
  );

  return {
    wallets,
    provider: active?.provider ?? null,
    walletName: active?.info.name ?? null,
    address,
    chainId,
    walletClient,
    isOnAevum: chainId === aevum.id,
    connecting,
    switching,
    error,
    connect,
    disconnect,
    switchToAevum,
    clearError: useCallback(() => setError(null), []),
  };
}
