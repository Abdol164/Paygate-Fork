/**
 * A ~60-line hash router.
 *
 * Hash routing on purpose: a pay link has to survive being pasted anywhere and
 * opened on any static host with no rewrite rules configured. `/#/pay/0x…`
 * always resolves; `/pay/0x…` needs server config that a hackathon deploy
 * should not depend on (MON-122).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

type RouteContextValue = { path: string; navigate: (to: string) => void };
const RouteContext = createContext<RouteContextValue>({ path: '/', navigate: () => {} });

function currentPath(): string {
  const raw = window.location.hash.replace(/^#/, '');
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [path, setPath] = useState(currentPath);

  useEffect(() => {
    const onChange = () => setPath(currentPath());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const navigate = useCallback((to: string) => {
    window.location.hash = to.startsWith('/') ? to : `/${to}`;
  }, []);

  const value = useMemo(() => ({ path, navigate }), [path, navigate]);
  return <RouteContext.Provider value={value}>{children}</RouteContext.Provider>;
}

export function useRoute() {
  return useContext(RouteContext);
}

/** `/pay/:id` against `/pay/0xabc` → `{ id: '0xabc' }`; null when the shape differs. */
export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const a = path.split('/').filter(Boolean);
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i += 1) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

export function Link({ to, children, className, ...rest }: {
  to: string; children: ReactNode; className?: string;
} & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const { path } = useRoute();
  const isActive = path === to || (to !== '/' && path.startsWith(`${to}/`));
  return (
    <a href={`#${to}`} className={className} aria-current={isActive ? 'page' : undefined} {...rest}>
      {children}
    </a>
  );
}

/** Absolute, shareable URL for a route — what gets copied as a pay link. */
export function absoluteUrl(route: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#${route}`;
}
