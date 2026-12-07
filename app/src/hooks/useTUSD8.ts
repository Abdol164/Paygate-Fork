import { useCallback, useEffect, useState } from 'react';
import type { Address } from 'viem';
import { ERC20_ABI } from '../lib/abi';
import { publicClient, TUSD8_ADDRESS, TUSD8_DECIMALS } from '../chain';
import { readableError } from '../lib/wallet';

export type TokenBalances = {
  gas: bigint;
  token: bigint;
  allowance: bigint | null;
  decimals: number;
  symbol: string;
};

/**
 * Balances for one address: native tQDAY, tUSD8, and the tUSD8 allowance
 * granted to `spender` (PayGate) when one is supplied.
 */
export function useTUSD8(address: Address | null, spender?: Address | null) {
  const [data, setData] = useState<TokenBalances | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!address) { setData(null); return; }
    setLoading(true);
    setError(null);
    try {
      const [gas, token, symbol, decimals, allowance] = await Promise.all([
        publicClient.getBalance({ address }),
        publicClient.readContract({ address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'balanceOf', args: [address] }) as Promise<bigint>,
        publicClient.readContract({ address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'symbol' }) as Promise<string>,
        publicClient.readContract({ address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'decimals' }) as Promise<number>,
        spender
          ? (publicClient.readContract({ address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'allowance', args: [address, spender] }) as Promise<bigint>)
          : Promise.resolve(null),
      ]);
      setData({ gas, token, allowance, symbol, decimals: Number(decimals) || TUSD8_DECIMALS });
    } catch (e) {
      setError(readableError(e));
    } finally {
      setLoading(false);
    }
  }, [address, spender]);

  useEffect(() => { void refresh(); }, [refresh]);

  return { data, loading, error, refresh };
}

/**
 * Whether tUSD8 supports EIP-2612 permit. Confirmed true on Aevum in MON-102;
 * checked at runtime so MON-117 can offer sign-once payment and fall back to
 * approve-then-pay if the deployment ever changes.
 */
export function usePermitSupport() {
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    publicClient
      .readContract({ address: TUSD8_ADDRESS, abi: ERC20_ABI, functionName: 'DOMAIN_SEPARATOR' })
      .then(() => { if (!cancelled) setSupported(true); })
      .catch(() => { if (!cancelled) setSupported(false); });
    return () => { cancelled = true; };
  }, []);
  return supported;
}
