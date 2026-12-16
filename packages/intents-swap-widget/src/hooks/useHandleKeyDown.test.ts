import { renderHook } from '@testing-library/react';
import { useHandleKeyDown } from './useHandleKeyDown';

const press = (init: KeyboardEventInit) =>
  globalThis.dispatchEvent(new KeyboardEvent('keydown', init));

describe('useHandleKeyDown: Alphanumeric', () => {
  it('passes on letters and numbers', () => {
    const onKeyPress = jest.fn();

    renderHook(() => useHandleKeyDown('Alphanumeric', onKeyPress));
    press({ key: 'a' });
    press({ key: '7' });

    expect(onKeyPress.mock.calls).toEqual([['a'], ['7']]);
  });

  it('ignores shortcuts such as Cmd/Ctrl+A/C/V', () => {
    const onKeyPress = jest.fn();

    renderHook(() => useHandleKeyDown('Alphanumeric', onKeyPress));
    press({ key: 'a', metaKey: true });
    press({ key: 'c', ctrlKey: true });
    press({ key: 'v', altKey: true });

    expect(onKeyPress).not.toHaveBeenCalled();
  });
});
