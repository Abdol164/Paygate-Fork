/**
 * Deep Ink primitives. Every screen composes these, so a change to the
 * language happens in one place — see styles/tokens.css.
 */
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { useState } from 'react';
import { explorerAddressUrl, explorerTxUrl } from '../chain';
import { truncateAddress } from '../lib/wallet';
import { INTENT_STATUS_COPY, type IntentStatus } from '../lib/intent';

/* ---- Surfaces --------------------------------------------------------- */

export function Card({ title, hint, actions, children, flush }: {
  title?: ReactNode; hint?: string; actions?: ReactNode; children?: ReactNode; flush?: boolean;
}) {
  return (
    <section className={`card${flush ? ' card-flush' : ''}`}>
      {(title || actions) && (
        <div className="card-head" style={flush ? { padding: 'var(--s-5) var(--s-5) 0' } : undefined}>
          {typeof title === 'string' ? <h2>{title}</h2> : title}
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {hint && <p className="card-hint" style={flush ? { padding: '0 var(--s-5)' } : undefined}>{hint}</p>}
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="display-sm">{title}</div>
      {children && <p className="muted" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{children}</p>}
    </div>
  );
}

const BANNER_CLASS = {
  info: 'banner',
  error: 'banner banner-error',
  /** Orange — something time-bound, or a decision the reader must make. */
  amber: 'banner banner-amber',
  /** Violet — a protocol fact: what the contract or the token does. */
  violet: 'banner banner-violet',
} as const;

export function Banner({ tone = 'info', children }: { tone?: keyof typeof BANNER_CLASS; children: ReactNode }) {
  return <div className={BANNER_CLASS[tone]} role={tone === 'error' ? 'alert' : undefined}>{children}</div>;
}

/* ---- Actions ---------------------------------------------------------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm' | 'lg';
  loading?: boolean;
};

export function Button({ variant = 'primary', size = 'md', loading, children, disabled, className, ...rest }: ButtonProps) {
  const sizeCls = size === 'md' ? '' : ` btn-${size}`;
  return (
    <button
      className={`btn btn-${variant}${sizeCls}${className ? ` ${className}` : ''}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function LinkButton(
  { children, className, variant = 'secondary', ...rest }:
  AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: 'primary' | 'secondary' },
) {
  return <a className={`btn btn-${variant}${className ? ` ${className}` : ''}`} {...rest}>{children}</a>;
}

/* ---- Status ----------------------------------------------------------- */

export function StatusChip({ status }: { status: IntentStatus }) {
  return (
    <span className={`chip chip-${status.toLowerCase()}`} title={INTENT_STATUS_COPY[status]}>
      <span className="dot" aria-hidden="true" />
      {status}
    </span>
  );
}

export function Chip({ children }: { children: ReactNode }) {
  return <span className="chip chip-neutral">{children}</span>;
}

/* ---- Money ------------------------------------------------------------ */

export function Amount({ value, unit = 'tUSD8', rule }: { value: string; unit?: string; rule?: boolean }) {
  return (
    <div>
      <div className="amount">
        <span>{value}</span>
        <span className="unit">{unit}</span>
      </div>
      {rule && <div className="amount-rule" />}
    </div>
  );
}

/* ---- Data ------------------------------------------------------------- */

export function DataList({ rows }: { rows: Array<{ label: ReactNode; value: ReactNode; total?: boolean }> }) {
  return (
    <dl className="dl">
      {rows.map((row, i) => (
        <div key={typeof row.label === 'string' ? row.label : i} className={row.total ? 'total' : undefined}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AddressLink({ address, label, chars }: { address: string; label?: string; chars?: [number, number] }) {
  return (
    <a className="addr" href={explorerAddressUrl(address)} target="_blank" rel="noreferrer" title={address}>
      {label ?? truncateAddress(address, chars?.[0] ?? 6, chars?.[1] ?? 4)}
    </a>
  );
}

export function TxLink({ hash, children }: { hash: string; children?: ReactNode }) {
  return (
    <a className="addr" href={explorerTxUrl(hash)} target="_blank" rel="noreferrer" title={hash}>
      {children ?? truncateAddress(hash, 10, 8)}
    </a>
  );
}

/* ---- Forms ------------------------------------------------------------ */

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string | null;
  suffix?: ReactNode;
};

export function Field({ label, hint, error, suffix, id, ...rest }: FieldProps) {
  const inputId = id ?? `f-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <div className="field">
      <label className="label" htmlFor={inputId}>
        <span>{label}</span>
        {suffix}
      </label>
      <input id={inputId} className="input" aria-invalid={error ? 'true' : undefined} {...rest} />
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

/** A read-only value with a copy button — used for pay links and addresses. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="field">
      <span className="label">{label}</span>
      <div className="copy-row">
        <input className="input" aria-label={label} readOnly value={value} onFocus={(e) => e.currentTarget.select()} />
        <Button variant="secondary" size="sm" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>
    </div>
  );
}
