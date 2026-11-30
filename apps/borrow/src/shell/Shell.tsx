import { Outlet } from '@tanstack/react-router';

import { AppLayout } from './AppLayout';
import { Footer } from './Footer';
import { Header } from './Header';

/**
 * The shell layout route around the sections: header and the section's
 * route, then the footer, which spans the full width outside the page column.
 * The shell is at least the viewport's height and the page column takes the
 * room left, so the footer sits at the bottom on a short page.
 */
export function Shell() {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="flex-1">
        <AppLayout>
          <Header />
          <main>
            <Outlet />
          </main>
        </AppLayout>
      </div>
      <Footer />
    </div>
  );
}
