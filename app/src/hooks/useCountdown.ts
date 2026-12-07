import { useEffect, useState } from 'react';

/** Seconds remaining until a unix timestamp, ticking once a second. */
export function useCountdown(expiresAt: number | null): { seconds: number; expired: boolean; text: string } {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    if (!expiresAt) return;
    const id = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [expiresAt]);

  if (!expiresAt) return { seconds: 0, expired: false, text: '—' };
  const seconds = Math.max(0, expiresAt - now);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const text = seconds === 0
    ? 'expired'
    : h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  return { seconds, expired: seconds === 0, text };
}
