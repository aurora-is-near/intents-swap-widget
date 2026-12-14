/* eslint-disable import/order */

// Mock the network boundary first: it breaks the config ↔ network import cycle.
import '../../tests/mock-axios-requests';

import { jest } from '@jest/globals';

import { setup } from '@/tests/setup';
import { WidgetConfigProvider } from '@/config';
import { ConfidentialSignInModal } from '.';

type Props = Parameters<typeof ConfidentialSignInModal>[0];

// Translations come from the widget's config provider.
const renderModal = (props: Partial<Props> = {}) =>
  setup(
    <WidgetConfigProvider config={{}} balanceViaRpc={false}>
      <ConfidentialSignInModal
        isSigning={false}
        hasError={false}
        onMsg={jest.fn()}
        {...props}
      />
    </WidgetConfigProvider>,
  );

describe('ConfidentialSignInModal', () => {
  it('explains the signature and signs only when asked', async () => {
    const onMsg = jest.fn();
    const { user, screen } = renderModal({ onMsg });

    expect(
      await screen.findByText(/doesn’t move any funds/),
    ).toBeInTheDocument();
    expect(onMsg).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Sign message' }));

    expect(onMsg).toHaveBeenCalledWith({ type: 'on_sign' });
  });

  it('can be dismissed', async () => {
    const onMsg = jest.fn();
    const { user, screen } = renderModal({ onMsg });

    await user.click(await screen.findByRole('button', { name: 'Not now' }));

    expect(onMsg).toHaveBeenCalledWith({ type: 'on_dismiss' });
  });

  it('mentions key registration to NEAR accounts', async () => {
    const { screen } = renderModal({ intentsAccountType: 'near' });

    expect(await screen.findByText(/registers your key/)).toBeInTheDocument();
  });
});
