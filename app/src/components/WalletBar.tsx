import { useEffect, useRef, useState } from 'react';
import { aevum } from '../chain';
import { useWalletContext } from '../lib/wallet-context';
import { truncateAddress } from '../lib/wallet';
import { Banner, Button, Chip } from './ui';

/**
 * Connect / wrong-network / connected, in one strip.
 *
 * With several wallets installed (EIP-6963 discovers every one of them) the
 * masthead was rendering a full button per wallet — three of them pushed the
 * nav off balance. In compact mode it is one button that opens a picker; the
 * full-width form on the pay page still lists them inline, where there is room.
 */
export function WalletBar({ compact = false }: { compact?: boolean } = {}) {
  const w = useWalletContext();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!w.address) {
    const only = w.wallets.length <= 1;

    if (only) {
      return (
        <div className="stack-sm">
          <Button size={compact ? 'sm' : 'md'} onClick={() => void w.connect()} loading={w.connecting}>
            {w.connecting ? 'Connecting' : 'Connect wallet'}
          </Button>
          {w.error && !compact && <Banner tone="error">{w.error}</Banner>}
        </div>
      );
    }

    if (compact) {
      return (
        <div className="wallet-menu" ref={menuRef}>
          <Button
            size="sm"
            onClick={() => setOpen((o) => !o)}
            loading={w.connecting}
            aria-expanded={open}
            aria-haspopup="menu"
          >
            {w.connecting ? 'Connecting' : 'Connect wallet'}
          </Button>
          {open && (
            <div className="wallet-pop" role="menu">
              <span className="label wallet-pop-head">{w.wallets.length} wallets found</span>
              {w.wallets.map((wallet) => (
                <button
                  key={wallet.info.uuid}
                  type="button"
                  role="menuitem"
                  className="wallet-opt"
                  onClick={() => { setOpen(false); void w.connect(wallet); }}
                >
                  {wallet.info.icon
                    ? <img src={wallet.info.icon} alt="" width={18} height={18} />
                    : <span className="wallet-opt-dot" aria-hidden="true" />}
                  {wallet.info.name}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="stack-sm">
        <div className="row">
          {w.wallets.map((wallet) => (
            <Button key={wallet.info.uuid} variant="secondary" onClick={() => void w.connect(wallet)} loading={w.connecting}>
              {wallet.info.icon && <img src={wallet.info.icon} alt="" width={15} height={15} style={{ borderRadius: 3 }} />}
              {wallet.info.name}
            </Button>
          ))}
        </div>
        {w.error && <Banner tone="error">{w.error}</Banner>}
      </div>
    );
  }

  if (!w.isOnAevum) {
    return (
      <Banner tone="error">
        <div className="row-between" style={{ width: '100%' }}>
          <span>Wrong network — chain {w.chainId ?? '?'}.</span>
          <Button variant="secondary" size="sm" onClick={() => void w.switchToAevum()} loading={w.switching}>
            Switch to {aevum.name}
          </Button>
        </div>
      </Banner>
    );
  }

  return (
    <div className="row">
      <Chip>{truncateAddress(w.address, 6, 4)}</Chip>
      {w.walletName && !compact && <span className="label">{w.walletName}</span>}
      <Button variant="ghost" size="sm" onClick={w.disconnect}>Disconnect</Button>
    </div>
  );
}
