/**
 * One wallet connection shared by every page. Without this each screen would
 * open its own connection prompt.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { useWallet, type WalletState } from '../hooks/useWallet';

const WalletContext = createContext<WalletState | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  return <WalletContext.Provider value={wallet}>{children}</WalletContext.Provider>;
}

export function useWalletContext(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error('useWalletContext must be used inside <WalletProvider>');
  return ctx;
}
