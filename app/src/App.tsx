import { useEffect, useState } from 'react';
import { aevum, publicClient } from './chain';
import { RouterProvider, Link, matchRoute, useRoute } from './lib/router';
import { WalletProvider } from './lib/wallet-context';
import { Dashboard } from './pages/Dashboard';
import { Pay } from './pages/Pay';
import { Subscribe } from './pages/Subscribe';
import { Example } from './pages/Example';
import { Overview } from './pages/Overview';
import { System } from './pages/System';
import { WalletBar } from './components/WalletBar';

function ChainIndicator() {
  const [block, setBlock] = useState<string | null>(null);
  const [down, setDown] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const tick = () =>
      publicClient
        .getBlockNumber()
        .then((bn) => { if (!cancelled) { setBlock(bn.toString()); setDown(false); } })
        .catch(() => { if (!cancelled) setDown(true); });
    void tick();
    const id = window.setInterval(tick, 12_000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, []);

  return (
    <span className="label" title={`${aevum.name} · chain ${aevum.id}`}>
      <span
        className="dot"
        style={{
          display: 'inline-block', width: 6, height: 6, borderRadius: '50%', marginRight: 8,
          background: down ? 'var(--danger)' : 'var(--success)',
        }}
      />
      {down ? 'RPC unreachable' : `Aevum · block ${block ?? '…'}`}
    </span>
  );
}

function Routes() {
  const { path } = useRoute();

  const pay = matchRoute('/pay/:id', path);
  if (pay) return <Pay id={pay.id} />;

  const sub = matchRoute('/subscribe/:plan', path);
  if (sub) return <Subscribe planId={sub.plan} />;

  if (path === '/subscribe') return <Subscribe planId="basic" />;
  if (path === '/merchant') return <Dashboard />;
  if (path === '/example') return <Example />;
  if (path === '/system') return <System />;
  return <Overview />;
}

function Shell() {
  const { path } = useRoute();
  const narrow = path.startsWith('/pay/') || path.startsWith('/subscribe');

  return (
    <div className={narrow ? 'layout-narrow' : 'layout'}>
      <header className="masthead">
        <div className="wordmark">
          <a href="#/" className="mark" style={{ color: 'var(--text)' }}>
            Pay<em>Gate</em>
          </a>
          <ChainIndicator />
        </div>
        <div className="masthead-right">
          <nav className="nav">
            <Link to="/">Overview</Link>
            <Link to="/merchant">Merchant</Link>
            <Link to="/subscribe">Subscribe</Link>
            <Link to="/example">Embed</Link>
            <Link to="/system">System</Link>
          </nav>
          <WalletBar compact />
        </div>
      </header>

      <Routes />

      <footer style={{ marginTop: 'var(--s-8)', paddingTop: 'var(--s-4)', borderTop: '1px solid var(--border-soft)' }}>
        <p className="label" style={{ margin: 0 }}>
          PayGate · payment intents for tUSD8 on QDay Aevum · chain {aevum.id}
        </p>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <RouterProvider>
      <WalletProvider>
        <Shell />
      </WalletProvider>
    </RouterProvider>
  );
}
