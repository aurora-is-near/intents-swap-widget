import '@/index.css';

import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';

import { App } from '@/App';
import { headOf } from '@/pageHead';
import { createAppRouter } from '@/router';
import { isBorrowOnInQuery } from '@/utils/borrowSection';
import { isDebug } from '@/utils/debug';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('index.html has no #root element.');
}

// `?debug=true` is read before the router can move off the page that carries
// it, so it holds for the tab (`src/utils/debug.ts`).
isDebug();

const router = createAppRouter();

// Each page's HTML carries its own title (the build's prerender); this keeps
// it in step as the person moves between pages.
router.subscribe('onResolved', () => {
  document.title = headOf(router.state.matches).title;
});

const app = (
  <StrictMode>
    <App router={router} />
  </StrictMode>
);

// A built page arrives prerendered (vite-plugins/prerender.ts): hydrate it so
// its content stays in place, once the router has matched the route as the
// prerender did. In dev, and on 404.html, #root is empty. Every page is
// prerendered with the Borrow section off (`/` and `/positions` as the Swap
// page they go to), so with `?borrow=true` the HTML doesn't match: it is
// drawn afresh instead.
if (isBorrowOnInQuery(window.location.search)) {
  rootElement.replaceChildren();
  createRoot(rootElement).render(app);
} else if (rootElement.hasChildNodes()) {
  // The router's hydration mode, as TanStack's own client hydration sets it:
  // it then renders the same tree as on the server (no extra Suspense).
  router.ssr = { manifest: undefined };
  router.load().then(
    () => hydrateRoot(rootElement, app),
    () => createRoot(rootElement).render(app),
  );
} else {
  createRoot(rootElement).render(app);
}
