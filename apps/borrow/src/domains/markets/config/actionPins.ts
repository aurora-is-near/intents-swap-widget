import { readEnv } from '@/env';

/** A hosted action as the app pins it: resolved only with this hash. */
export type ActionPin = {
  readonly id: string;
  readonly version: number;
  readonly sha256Hash: string;
};

/** `id@version#sha256` as a pin; `undefined` for anything else. */
export const parseActionPin = (
  value: string | undefined,
): ActionPin | undefined => {
  const match = /^([\w-]+)@(\d+)#([0-9a-f]{64})$/.exec(value ?? '');

  return match
    ? { id: match[1]!, version: Number(match[2]), sha256Hash: match[3]! }
    : undefined;
};

/**
 * In `vite dev`, the pin an env value sets (`id@version#sha256`), to try a
 * staging action; `undefined` in a build or when unset.
 */
export const devPin = (value: string | undefined): ActionPin | undefined =>
  import.meta.env.DEV ? parseActionPin(readEnv(value)) : undefined;
