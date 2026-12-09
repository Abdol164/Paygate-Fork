/**
 * Demo data.
 *
 * PayGate is not deployed yet, so without this every screen is an empty table
 * and a warning banner — the app looks broken when it is merely early. Demo
 * mode fills the screens with realistic rows so the interface can be judged on
 * what it does, not on what the chain has not got round to.
 *
 * It turns itself on when no contract address is configured, and can be forced
 * either way with ?demo=1 / ?demo=0. Every screen that shows demo data says so.
 */
import type { Intent } from '../hooks/useIntents';
import { PAYGATE_ADDRESS } from '../chain';

function param(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('demo');
}

export function isDemo(): boolean {
  const forced = param();
  if (forced === '1') return true;
  if (forced === '0') return false;
  return !PAYGATE_ADDRESS;
}

const now = () => Math.floor(Date.now() / 1000);

const MERCHANT = '0x6A1c4a708F94569226e65dd7a088bf1D870AD3aa';
const CUSTOMER = '0x9dc8a4b8baf25108c40c1532BDFd465c4c5945Dd';
const SUBSCRIBER = '0xff96f29E41B823de3B51833f167E1463336BF8b7';
const AGENT = '0x7E2d9D06CA548055DC6faf755A1bDa24b62eDB77';

export const DEMO_INTENTS: Intent[] = [
  {
    id: '0x5f2a9c4d1b8e7a3f6c0d2e9b4a7c1f8d3e6b0a5c2d9f4e7b1a8c3d6f0e2b5a9c',
    merchant: MERCHANT, payer: null, amount: 100_000n, status: 'PENDING',
    createdAt: now() - 90, expiresAt: now() + 3_410, reference: 'Riso print — A2', paidAt: 0, refundWindow: 60, payerRefundable: true,
  },
  {
    id: '0x8b3d1f6a2c9e4705d8f1b3a6c0e2d475f9a1c3e5b7d9f0a2c4e6b8d0f2a4c6e8',
    merchant: MERCHANT, payer: CUSTOMER, amount: 75_000n, status: 'PAID',
    createdAt: now() - 240, expiresAt: now() - 60, reference: 'Zine bundle', paidAt: 0, refundWindow: 60, payerRefundable: true,
  },
  {
    id: '0x2e7c0a4f9b1d6382e5c7a9f1b3d5076a8c0e2f4b6d8a0c2e4f6b8d0a2c4e6f80',
    merchant: MERCHANT, payer: AGENT, amount: 50_000n, status: 'FINALIZED',
    createdAt: now() - 7_200, expiresAt: now() - 3_600, reference: 'API credits — agent #142', paidAt: 0, refundWindow: 60, payerRefundable: true,
  },
  {
    id: '0x9a1c3e5b7d9f0a2c4e6b8d0f2a4c6e8097b5d3f1a9c7e5b3d1f9a7c5e3b1d9f7',
    merchant: MERCHANT, payer: SUBSCRIBER, amount: 120_000n, status: 'REFUNDED',
    createdAt: now() - 10_800, expiresAt: now() - 9_000, reference: 'Commission deposit', paidAt: 0, refundWindow: 60, payerRefundable: true,
  },
  {
    id: '0x4d6f8a0c2e4b6d8f0a2c4e6b8d0f2a4c6e8b0d2f4a6c8e0b2d4f6a8c0e2b4d6f',
    merchant: MERCHANT, payer: null, amount: 30_000n, status: 'EXPIRED',
    createdAt: now() - 86_400, expiresAt: now() - 82_800, reference: 'Sticker pack', paidAt: 0, refundWindow: 60, payerRefundable: true,
  },
];

export function demoIntent(id: string): Intent | null {
  return DEMO_INTENTS.find((i) => i.id === id) ?? null;
}

/** The first pending intent — what the embed example and pay link point at. */
export const DEMO_PENDING = DEMO_INTENTS[0];
