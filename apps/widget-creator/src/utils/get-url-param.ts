import type { SerializableWidgetConfig } from '@/api/types';

export const getUrlParam = (param: string): string | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  const searchParams = new URLSearchParams(window.location.search);

  return searchParams.get(param);
};

export const getUrlBooleanParam = (param: string): boolean => {
  const value = getUrlParam(param);

  return value === 'true' || value === '1';
};

export type ConfigOverrides = Pick<
  SerializableWidgetConfig,
  'extraQuoteParameters'
>;

// Safe to take from anyone's link: it only tags the session.
const EXTRA_QUOTE_PARAM_KEYS = ['sessionId'] as const;

// These decide where swap output and refunds are delivered, so a link must
// never be able to set them for real users. They are honoured only on hosts
// used for development and testing.
const TEST_ONLY_EXTRA_QUOTE_PARAM_KEYS = [
  'virtualChainRecipient',
  'virtualChainRefundRecipient',
] as const;

const TEST_HOSTNAMES = ['localhost', '127.0.0.1', 'staging-studio.aurora.dev'];

export const getConfigOverrides = (
  search: string,
  hostname: string,
): ConfigOverrides | null => {
  const searchParams = new URLSearchParams(search);
  const extraQuoteParameters: Record<string, string> = {};
  const keys: readonly string[] = TEST_HOSTNAMES.includes(hostname)
    ? [...EXTRA_QUOTE_PARAM_KEYS, ...TEST_ONLY_EXTRA_QUOTE_PARAM_KEYS]
    : EXTRA_QUOTE_PARAM_KEYS;

  // eslint-disable-next-line no-restricted-syntax
  for (const key of keys) {
    const value = searchParams.get(`cfg.extraQuoteParameters.${key}`);

    if (value !== null) {
      extraQuoteParameters[key] = value;
    }
  }

  if (Object.keys(extraQuoteParameters).length === 0) {
    return null;
  }

  return { extraQuoteParameters };
};

export const getConfigOverridesFromUrl = (): ConfigOverrides | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  return getConfigOverrides(window.location.search, window.location.hostname);
};

// The dashboard must not run inside another site's frame (clickjacking). Only
// the embed view is meant to be framed.
export const isFramed = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
};
