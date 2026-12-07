import { useEffect, useState } from 'react';
import {
  aevum,
  publicClient,
  TUSD8_ADDRESS,
  explorerAddressUrl,
} from './chain';

export function App() {
  const [blockNumber, setBlockNumber] = useState<string>('Connecting…');
  const [rpcError, setRpcError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    publicClient
      .getBlockNumber()
      .then((bn) => {
        if (!cancelled) {
          setBlockNumber(`#${bn.toString()}`);
          setRpcError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRpcError('Could not reach QDay Aevum Testnet RPC right now.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="layout">
      <header className="topbar">
        <div>
          <h1>PayGate</h1>
          <p className="subtitle">
            Payment intents, splits, refund windows, subscriptions &amp; agent mandates for tUSD8
          </p>
        </div>
        <div className="network-pill">
          <span className="dot" />
          <span>
            {aevum.name} ({aevum.id}) · Block {blockNumber}
          </span>
        </div>
      </header>

      {rpcError && <div className="banner-error">{rpcError}</div>}

      <main className="card">
        <h2>Scaffold Ready (MON-104)</h2>
        <p>
          Configured for <strong>{aevum.name} Testnet</strong> (Chain ID{' '}
          <code>{aevum.id}</code> / <code>0xABE5</code>) settling in{' '}
          <strong>tUSD8</strong> (6 decimals).
        </p>
        <ul className="meta-list">
          <li>
            <span>tUSD8 Token:</span>{' '}
            <a href={explorerAddressUrl(TUSD8_ADDRESS)} target="_blank" rel="noreferrer">
              {TUSD8_ADDRESS}
            </a>
          </li>
          <li>
            <span>Demo Timers:</span> 60s refund window · 60s subscription interval (demo values)
          </li>
        </ul>
      </main>
    </div>
  );
}
