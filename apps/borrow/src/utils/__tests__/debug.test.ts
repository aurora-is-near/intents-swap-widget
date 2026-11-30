import { afterEach, describe, expect, it, vi } from 'vitest';

import { debugLog, isDebug } from '../debug';

const visit = (search: string) => {
  window.history.replaceState(null, '', `/${search}`);
};

afterEach(() => {
  visit('');
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('isDebug', () => {
  it('is off without ?debug=true', () => {
    expect(isDebug()).toBe(false);

    visit('?debug=1');

    expect(isDebug()).toBe(false);
  });

  it('turns on with ?debug=true and stays on after the query is gone', () => {
    visit('?debug=true');

    expect(isDebug()).toBe(true);

    visit('?tab=positions');

    expect(isDebug()).toBe(true);
  });

  it('turns off again with ?debug=false', () => {
    visit('?debug=true');
    isDebug();
    visit('?debug=false');

    expect(isDebug()).toBe(false);

    visit('');

    expect(isDebug()).toBe(false);
  });
});

describe('debugLog', () => {
  it('logs to the console only while debug is on', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    debugLog('quiet', 1);

    expect(info).not.toHaveBeenCalled();

    visit('?debug=true');
    debugLog('Intents Connect intermediary', { evm: '0xabc' });

    expect(info).toHaveBeenCalledWith(
      '[Borrow debug] Intents Connect intermediary',
      { evm: '0xabc' },
    );
  });
});
