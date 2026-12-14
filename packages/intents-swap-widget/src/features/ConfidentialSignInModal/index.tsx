import { useTypedTranslation } from '@/localisation';
import { useHandleKeyDown } from '@/hooks';
import { MaskPrivacy } from '@/icons';
import { Button, Card, CloseButton } from '@/components';
import type { IntentsAccountType } from '@/types/config';

type Msg = { type: 'on_sign' | 'on_dismiss' };

type Props = {
  intentsAccountType?: IntentsAccountType;
  isSigning: boolean;
  hasError: boolean;
  onMsg: (msg: Msg) => void;
};

/**
 * Tells the user, before their wallet opens, that they will be asked to sign
 * a message to see their Confidential Intents balances, and why.
 */
export const ConfidentialSignInModal = ({
  intentsAccountType,
  isSigning,
  hasError,
  onMsg,
}: Props) => {
  const { t } = useTypedTranslation();
  const dismiss = () => onMsg({ type: 'on_dismiss' });

  useHandleKeyDown('Escape', dismiss);

  return (
    <Card className="relative w-full gap-sw-2xl flex flex-col">
      <CloseButton
        onClick={dismiss}
        className="absolute top-sw-2xl right-sw-2xl"
      />
      <MaskPrivacy size={32} className="text-sw-gray-50" />

      <header className="flex flex-col gap-sw-lg">
        <h1 className="text-sw-label-lg text-sw-gray-50">
          {t(
            'confidential.signIn.title',
            'Sign a message to see your confidential balances',
          )}
        </h1>
        <p className="text-sw-body-md text-sw-gray-200">
          {t(
            'confidential.signIn.description',
            'Your Confidential Intents balances are private to you. To show them and let you swap them, your wallet will ask you to sign a message that proves the account is yours. It’s free and doesn’t move any funds.',
          )}
        </p>
        {intentsAccountType === 'near' && (
          <p className="text-sw-body-md text-sw-gray-200">
            {t(
              'confidential.signIn.nearDescription',
              'The first time, your wallet may also ask you to approve a small transaction that registers your key with NEAR Intents.',
            )}
          </p>
        )}
        {hasError && (
          <p className="text-sw-body-md text-sw-status-error">
            {t(
              'confidential.signIn.error',
              'We couldn’t verify your signature. Please try again.',
            )}
          </p>
        )}
      </header>

      <div className="flex flex-col gap-sw-xl mt-sw-lg">
        <Button
          size="lg"
          variant="primary"
          state={isSigning ? 'loading' : 'default'}
          onClick={() => onMsg({ type: 'on_sign' })}>
          {isSigning
            ? t('confidential.signIn.pendingAction', 'Waiting for signature…')
            : t('confidential.signIn.action', 'Sign message')}
        </Button>
        <Button size="lg" variant="outlined" onClick={dismiss}>
          {t('confidential.signIn.dismiss', 'Not now')}
        </Button>
      </div>
    </Card>
  );
};
