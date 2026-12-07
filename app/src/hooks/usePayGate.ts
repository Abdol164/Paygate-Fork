import { useCallback, useEffect, useState } from 'react';
import type { Address, WalletClient } from 'viem';
import { PAYGATE_ABI } from '../lib/abi';
import { PAYGATE_ADDRESS, publicClient } from '../chain';
import { readableError } from '../lib/wallet';

export type PayGateConfig = {
  address: Address;
  token: Address;
  owner: Address;
  platformFeeRecipient: Address;
  defaultPlatformFeeBps: number;
  maxPlatformFeeBps: number;
  maxRecipients: number;
  paused: boolean;
};

/** View functions on the current PayGate ABI. Regenerate with `npm run abi` when it grows. */
type PayGateReadFn =
  | 'token' | 'owner' | 'platformFeeRecipient' | 'defaultPlatformFeeBps'
  | 'MAX_PLATFORM_FEE_BPS' | 'MAX_RECIPIENTS' | 'BPS_DENOMINATOR' | 'paused' | 'pendingOwner';

/** Reads PayGate's public configuration. Returns null until the contract is deployed (MON-111). */
export function usePayGateConfig() {
  const [config, setConfig] = useState<PayGateConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!PAYGATE_ADDRESS) { setConfig(null); return; }
    const address = PAYGATE_ADDRESS as Address;
    setLoading(true);
    setError(null);
    try {
      const read = <T,>(functionName: PayGateReadFn) =>
        publicClient.readContract({ address, abi: PAYGATE_ABI, functionName }) as Promise<T>;

      const [token, owner, feeRecipient, feeBps, maxFeeBps, maxRecipients, paused] = await Promise.all([
        read<Address>('token'),
        read<Address>('owner'),
        read<Address>('platformFeeRecipient'),
        read<number>('defaultPlatformFeeBps'),
        read<number>('MAX_PLATFORM_FEE_BPS'),
        read<number>('MAX_RECIPIENTS'),
        read<boolean>('paused'),
      ]);

      setConfig({
        address, token, owner,
        platformFeeRecipient: feeRecipient,
        defaultPlatformFeeBps: Number(feeBps),
        maxPlatformFeeBps: Number(maxFeeBps),
        maxRecipients: Number(maxRecipients),
        paused,
      });
    } catch (e) {
      setError(readableError(e));
      setConfig(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return { config, loading, error, refresh, isDeployed: Boolean(PAYGATE_ADDRESS) };
}

export type WriteState = { pending: boolean; hash: `0x${string}` | null; error: string | null };

/**
 * Generic write helper: simulate, send, wait for the receipt. Simulating first
 * means a revert surfaces as a readable message instead of a failed transaction
 * the user has already paid for.
 *
 * `functionName` and `args` are deliberately loose here: PayGate.sol is still a
 * skeleton, so there is nothing to type against yet. Once MON-105..109 land,
 * each flow gets its own typed wrapper and this stays as the escape hatch for
 * admin calls. The casts are confined to the two lines below.
 */
export function usePayGateWrite(walletClient: WalletClient | null, account: Address | null) {
  const [state, setState] = useState<WriteState>({ pending: false, hash: null, error: null });

  const write = useCallback(
    async (functionName: string, args: readonly unknown[] = []) => {
      if (!walletClient || !account) {
        setState({ pending: false, hash: null, error: 'Connect a wallet first.' });
        return null;
      }
      if (!PAYGATE_ADDRESS) {
        setState({ pending: false, hash: null, error: 'PayGate is not deployed yet.' });
        return null;
      }
      setState({ pending: true, hash: null, error: null });
      try {
        const { request } = await publicClient.simulateContract({
          address: PAYGATE_ADDRESS as Address,
          abi: PAYGATE_ABI,
          functionName,
          args,
          account,
        } as never);
        const hash = await walletClient.writeContract(request as never);
        setState({ pending: true, hash, error: null });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        setState({ pending: false, hash, error: receipt.status === 'success' ? null : 'Transaction reverted.' });
        return receipt;
      } catch (e) {
        setState({ pending: false, hash: null, error: readableError(e) });
        return null;
      }
    },
    [walletClient, account],
  );

  const reset = useCallback(() => setState({ pending: false, hash: null, error: null }), []);
  return { ...state, write, reset };
}
