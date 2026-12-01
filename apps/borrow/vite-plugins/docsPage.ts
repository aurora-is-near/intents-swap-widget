import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';

/** Where the API reference is served, and the static page behind it. */
export const DOCS_PATH = '/docs';
const DOCS_PAGE = '/docs/index.html';

/**
 * The URL to serve `url` as: the docs page for `/docs` and `/docs/` (query
 * kept), `url` itself otherwise.
 */
export const docsPageUrl = (url: string): string => {
  const { pathname, search } = new URL(url, 'http://localhost');

  return pathname === DOCS_PATH || pathname === `${DOCS_PATH}/`
    ? `${DOCS_PAGE}${search}`
    : url;
};

/**
 * Serves `public/docs/index.html` (the Scalar API reference) at `/docs` in
 * `vite dev` and `vite preview`, as `vercel.json`'s rewrite does on Vercel.
 * Without it Vite serves only the exact file path, and `/docs` falls through
 * to the app, whose router sends it home.
 */
export const docsPage = (): Plugin => {
  const middleware = (
    req: IncomingMessage,
    _res: unknown,
    next: () => void,
  ) => {
    if (req.url) {
      req.url = docsPageUrl(req.url);
    }

    next();
  };

  return {
    name: 'borrow-docs-page',
    configureServer: (server) => {
      server.middlewares.use(middleware);
    },
    configurePreviewServer: (server) => {
      server.middlewares.use(middleware);
    },
  };
};
