import type { ReactNode } from 'react';

/**
 * Phone-width column on desktop, full width on phones; sized in styles.css. The frame is a size
 * container, so games lay out on its size, not the window's. No PBF logo: every game shares it.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell">
      <div className="app-frame">{children}</div>
    </div>
  );
}
