import { useEffect } from 'react';

const isLetter = (key: string) => {
  return key.length === 1 && /^[a-z]$/i.test(key);
};

const isNumber = (key: string) => {
  return key.length === 1 && /^[0-9]$/.test(key);
};

const isAlphanumeric = (key: string) => {
  return isLetter(key) || isNumber(key);
};

export const useHandleKeyDown = (
  key: 'Escape' | 'ArrowDown' | 'ArrowUp' | 'Alphanumeric',
  onKeyPress: (key: string) => void,
  deps: unknown[] = [],
  options?: {
    enabled?: boolean;
  },
) => {
  useEffect(() => {
    if (options?.enabled === false) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }

      // Leave shortcuts such as Cmd/Ctrl+A/C/V to the browser.
      const hasModifier = event.metaKey || event.ctrlKey || event.altKey;

      if (key === 'Alphanumeric' && !hasModifier && isAlphanumeric(event.key)) {
        onKeyPress(event.key);

        return;
      }

      if (event.key === key) {
        onKeyPress(key);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [key, options?.enabled, ...deps]);
};
