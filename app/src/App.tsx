import { useEffect, useState } from 'react';
import { aevum, publicClient } from './chain';
import { RouterProvider, Link, matchRoute, useRoute } from './lib/router';
import { WalletProvider } from './lib/wallet-context';
import { Dashboard } from './pages/Dashboard';
import { Pay } from './pages/Pay';
import { Subscribe } from './pages/Subscribe';
import { Agent } from './pages/Agent';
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
    <span className="chainstat" title={`${aevum.name} · chain ${aevum.id}`}>
      <span
        aria-hidden="true"
        style={{
          display: 'inline-block', width: 6, height: 6, borderRadius: '50%',
          background: down ? 'var(--danger)' : 'var(--success)', flex: 'none',
        }}
      />
      <span className="label" style={{ color: 'var(--text-soft)' }}>
        {down ? 'RPC unreachable' : `Aevum · ${block ?? '…'}`}
      </span>
    </span>
  );
}

function Routes() {
  const { path } = useRoute();

  const pay = matchRoute('/pay/:id', path);
  if (pay) return <Pay id={pay.id} />;

  const sub = matchRoute('/subscribe/:plan', path);
  if (sub) return <Subscribe planId={sub.plan} />;

  if (path === '/subscribe') return <Subscribe planId="demo" />;
  if (path === '/merchant') return <Dashboard />;
  if (path === '/agent') return <Agent />;
  if (path === '/example') return <Example />;
  if (path === '/system') return <System />;
  return <Overview />;
}

/**
 * The page frame. Masthead and footer bleed to the window edges so the sticky
 * veil covers the full width; their inner `.rail` shares the content measure,
 * which is what keeps the wordmark aligned with the first heading below it.
 */
function Shell() {
  const { path } = useRoute();
  const narrow = path.startsWith('/pay/') || path.startsWith('/subscribe');

  return (
    <div className="page">
      <header className="masthead">
        <div className="rail">
          <div className="wordmark">
            <a href="#/" className="mark">
              <span className="inkmarks" aria-hidden="true"><i /><i /><i /></span>
              <span>Pay<em>Gate</em></span>
            </a>
            <ChainIndicator />
          </div>
          <div className="masthead-right">
            <nav className="nav">
              <Link to="/">Overview</Link>
              <Link to="/merchant">Merchant</Link>
              <Link to="/subscribe">Subscribe</Link>
              <Link to="/agent">Agent</Link>
              <Link to="/example">Embed</Link>
              <Link to="/system">System</Link>
            </nav>
            <WalletBar compact />
          </div>
        </div>
      </header>

      <main className={narrow ? 'layout-narrow' : 'layout'}>
        <Routes />
      </main>

      <footer className="footer">
        <div className="rail">
          <span className="label">PayGate · payment intents for tUSD8</span>
          <span className="label">
            {aevum.name} · chain {aevum.id}
          </span>
        </div>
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
