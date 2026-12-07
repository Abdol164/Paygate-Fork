import { aevum } from '../chain';
import { useWalletContext } from '../lib/wallet-context';
import { truncateAddress } from '../lib/wallet';
import { Banner, Button, Chip } from './ui';

/** Connect / wrong-network / connected, in one strip. Used by every page. */
export function WalletBar({ compact = false }: { compact?: boolean } = {}) {
  const w = useWalletContext();

  if (!w.address) {
    return (
      <div className="stack-sm">
        <div className="row">
          {w.wallets.length <= 1 ? (
            <Button size={compact ? 'sm' : 'md'} onClick={() => void w.connect()} loading={w.connecting}>
              {w.connecting ? 'Connecting' : 'Connect wallet'}
            </Button>
          ) : (
            w.wallets.map((wallet) => (
              <Button key={wallet.info.uuid} variant="secondary" onClick={() => void w.connect(wallet)} loading={w.connecting}>
                {wallet.info.icon && <img src={wallet.info.icon} alt="" width={15} height={15} style={{ borderRadius: 3 }} />}
                {wallet.info.name}
              </Button>
            ))
          )}
        </div>
        {w.error && !compact && <Banner tone="error">{w.error}</Banner>}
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
