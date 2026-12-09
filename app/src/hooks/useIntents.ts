import { useCallback, useEffect, useState } from 'react';
import type { Address } from 'viem';
import { PAYGATE_ABI } from '../lib/abi';
import { PAYGATE_ADDRESS, publicClient } from '../chain';
import { EXPECTED, INTENTS_AVAILABLE } from '../lib/paygate-interface';
import { intentStatusFromChain, type IntentStatus } from '../lib/intent';
import { readableError } from '../lib/wallet';
import { DEMO_INTENTS, demoIntent, isDemo } from '../lib/demo';

export type Intent = {
  id: `0x${string}`;
  merchant: Address;
  payer: Address | null;
  amount: bigint;
  status: IntentStatus;
  createdAt: number;
  expiresAt: number;
  reference: string;
  paidAt: number;
  refundWindow: number;
  payerRefundable: boolean;
};

type RawIntent = {
  merchant: Address; payer: Address; amount: bigint;
  status: number | bigint; createdAt: bigint; expiresAt: bigint; referenceText?: string; reference?: string;
  paidAt?: bigint; refundWindow?: bigint; payerRefundable?: boolean;
};

const ZERO = '0x0000000000000000000000000000000000000000';

function normalise(id: `0x${string}`, raw: RawIntent): Intent {
  return {
    id,
    merchant: raw.merchant,
    payer: raw.payer && raw.payer !== ZERO ? raw.payer : null,
    amount: raw.amount,
    status: intentStatusFromChain(raw.status),
    createdAt: Number(raw.createdAt),
    expiresAt: Number(raw.expiresAt),
    reference: raw.referenceText ?? raw.reference ?? '',
    paidAt: Number(raw.paidAt ?? 0n),
    refundWindow: Number(raw.refundWindow ?? 0n),
    payerRefundable: Boolean(raw.payerRefundable),
  };
}

/**
 * Intents belonging to one merchant. Reports `available: false` while PayGate
 * is still the skeleton, so screens can say so instead of inventing rows.
 */
export function useIntents(merchant: Address | null) {
  const [intents, setIntents] = useState<Intent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (isDemo()) { setIntents(DEMO_INTENTS); return; }
    if (!merchant || !PAYGATE_ADDRESS || !INTENTS_AVAILABLE) { setIntents([]); return; }
    const address = PAYGATE_ADDRESS as Address;
    setLoading(true);
    setError(null);
    try {
      const ids = (await publicClient.readContract({
        address, abi: PAYGATE_ABI, functionName: EXPECTED.intentsOf, args: [merchant],
      } as never)) as `0x${string}`[];

      const rows = await Promise.all(
        ids.map(async (id) => {
          const raw = (await publicClient.readContract({
            address, abi: PAYGATE_ABI, functionName: EXPECTED.getIntent, args: [id],
          } as never)) as RawIntent;
          return normalise(id, raw);
        }),
      );
      setIntents(rows.reverse());
    } catch (e) {
      setError(readableError(e));
    } finally {
      setLoading(false);
    }
  }, [merchant]);

  useEffect(() => { void refresh(); }, [refresh]);

  return {
    intents, loading, error, refresh,
    available: INTENTS_AVAILABLE && Boolean(PAYGATE_ADDRESS),
    demo: isDemo(),
  };
}

/** A single intent, for the pay page. */
export function useIntent(id: string | null) {
  const [intent, setIntent] = useState<Intent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (isDemo()) { setIntent(id ? demoIntent(id) : null); return; }
    if (!id || !PAYGATE_ADDRESS || !INTENTS_AVAILABLE) { setIntent(null); return; }
    setLoading(true);
    setError(null);
    try {
      const raw = (await publicClient.readContract({
        address: PAYGATE_ADDRESS as Address, abi: PAYGATE_ABI,
        functionName: EXPECTED.getIntent, args: [id as `0x${string}`],
      } as never)) as RawIntent;
      setIntent(normalise(id as `0x${string}`, raw));
    } catch (e) {
      setError(readableError(e));
      setIntent(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void refresh(); }, [refresh]);

  return {
    intent, loading, error, refresh,
    available: INTENTS_AVAILABLE && Boolean(PAYGATE_ADDRESS),
    demo: isDemo(),
  };
}
