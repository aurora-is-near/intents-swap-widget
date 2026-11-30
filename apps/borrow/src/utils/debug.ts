/**
 * Debug output in the browser console, opt-in from the URL: `?debug=true`
 * turns it on for the tab (kept in sessionStorage, so it survives in-app
 * navigation that drops the query), `?debug=false` turns it off again.
 * Off during prerendering, where there is no window.
 */

const STORAGE_KEY = 'borrow:debug';

/** Whether debug output is on for this tab. */
export const isDebug = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }

  const param = new URLSearchParams(window.location.search).get('debug');

  try {
    if (param === 'true') {
      window.sessionStorage.setItem(STORAGE_KEY, 'true');
    } else if (param === 'false') {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }

    return window.sessionStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    // Storage blocked (private mode, sandboxed frame): the URL alone decides.
    return param === 'true';
  }
};

/** Logs `data` under `label` when debug output is on. */
export const debugLog = (label: string, data: unknown): void => {
  if (isDebug()) {
    console.info(`[Borrow debug] ${label}`, data);
  }
};
