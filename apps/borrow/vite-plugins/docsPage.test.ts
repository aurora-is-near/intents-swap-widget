import { describe, expect, it } from 'vitest';

import { docsPageUrl } from './docsPage';

describe('docsPageUrl', () => {
  it.each(['/docs', '/docs/'])('serves %s as the docs page', (url) => {
    expect(docsPageUrl(url)).toBe('/docs/index.html');
  });

  it('keeps the query', () => {
    expect(docsPageUrl('/docs?tag=markets')).toBe(
      '/docs/index.html?tag=markets',
    );
  });

  it.each(['/', '/positions', '/docs/openapi.yaml', '/docsx', '/api/docs'])(
    'leaves %s alone',
    (url) => {
      expect(docsPageUrl(url)).toBe(url);
    },
  );
});
