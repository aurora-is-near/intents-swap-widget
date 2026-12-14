import { useCallback, useEffect, useRef } from 'react';

import { useConfig } from '@/config';
import { QuoteError } from '@/errors';
import { fireEvent, moveTo } from '@/machine';
import { guardStates } from '@/machine/guards';
import { useMakeQuote } from '@/hooks/useMakeQuote';
import { useConfidentialSignInRequired } from '@/hooks/useConfidentialSession';
import { useComputedSnapshot, useUnsafeSnapshot } from '@/machine/snap';
import { validateInputAndMoveTo } from '@/machine/events/validateInputAndMoveTo';
import type { FetchQuoteOptions } from '@/types/quote';

import { logger } from '../../logger';
import { isDryQuote } from '../guards/checks/isDryQuote';
import type { ListenerProps } from './types';

export type Props = ListenerProps & {
  type?: 'exact_in' | 'exact_out';
  refetchQuoteInterval?: number;
};

export const useMakeQuoteEffect = ({
  isEnabled,
  type: quoteType = 'exact_in',
  refetchQuoteInterval,
}: Props) => {
  const { ctx } = useUnsafeSnapshot();
  const { isNativeNearDeposit } = useComputedSnapshot();
  const { apiKey, fetchQuote } = useConfig();

  const isDry = isDryQuote(ctx);

  // technically valid cases for 1Click but the ones
  // we want to block here from the product perspective
  const isBlocked =
    ctx.isDepositFromExternalWallet && !!ctx.sourceToken?.isIntent;

  // A confidential swap is quoted once the user has signed in (the submit
  // button asks them to), and again as soon as they have.
  const { isRequired: isConfidentialSignInRequired } =
    useConfidentialSignInRequired();

  const shouldRun =
    isEnabled &&
    !isBlocked &&
    !isConfidentialSignInRequired &&
    !isNativeNearDeposit &&
    !ctx.areInputsValidating &&
    (!!fetchQuote || (!!apiKey && !fetchQuote));

  const { make: makeQuote, cancel: cancelQuote } = useMakeQuote();

  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const cancel = () => {
    cancelQuote();
  };

  // cancels any ongoing quote request if input becomes invalid
  useEffect(() => {
    const isValidDryInput = guardStates(ctx, ['input_valid_dry']);
    const isValidExternalInput = guardStates(ctx, ['input_valid_external']);
    const isValidInternalInput = guardStates(ctx, ['input_valid_internal']);

    if (isBlocked) {
      cancel();
    } else if (isDry && !isValidDryInput) {
      cancel();
    } else if (!isDry && ctx.targetToken?.isIntent && !isValidInternalInput) {
      cancel();
    } else if (!isDry && !ctx.targetToken?.isIntent && !isValidExternalInput) {
      cancel();
    } else if (ctx.areInputsValidating) {
      cancel();
    }
  }, [cancel, isBlocked, isDry, ctx]);

  const run = useCallback(
    async (options: FetchQuoteOptions) => {
      if (!shouldRun) {
        return;
      }

      try {
        if (!options.isRefetch) {
          fireEvent('quoteSetStatus', 'pending');
        }

        const quote = await makeQuote({ quoteType, options });

        if (!quote) {
          return;
        }

        fireEvent('quoteSetStatus', 'success');
        fireEvent('quoteSet', quote);

        if (!isDry && ctx.error?.code !== 'SOURCE_BALANCE_INSUFFICIENT') {
          // should persist SOURCE_BALANCE_INSUFFICIENT error, if it was set during dry run
          fireEvent('errorSet', null);
        }

        if (quote.type !== 'QUOTE_DEPOSIT_ANY_AMOUNT') {
          fireEvent('tokenSetAmount', {
            variant: 'target',
            amount: quote.amountOut,
          });
        }

        if (ctx.state === 'input_valid_dry') {
          moveTo('quote_success_dry');

          return;
        }

        if (ctx.targetToken?.isIntent) {
          moveTo('quote_success_internal');
        } else {
          moveTo('quote_success_external');
        }
      } catch (err) {
        if (err instanceof QuoteError) {
          if (err.data.code === 'QUOTE_INVALID_INITIAL') {
            fireEvent('quoteSetStatus', 'idle');
            fireEvent('quoteSet', undefined);
            fireEvent('errorSet', null);

            return;
          }

          fireEvent('quoteSetStatus', 'error');
          fireEvent('quoteSet', undefined);
          fireEvent('errorSet', err.data);

          validateInputAndMoveTo(ctx);

          return;
        }

        // unhandled error
        logger.error('Unhandled error in useMakeQuoteEffect:', err);
        fireEvent('quoteSetStatus', 'error');
        fireEvent('quoteSet', undefined);
        fireEvent('errorSet', {
          code: 'QUOTE_FAILED',
          meta: { message: 'Unknown error' },
        });
      }
    },
    [ctx, isDry, makeQuote, quoteType, shouldRun],
  );

  useEffect(() => {
    if (!shouldRun) {
      return;
    }

    const isValidState = isDry
      ? ctx.state === 'input_valid_dry'
      : (ctx.state === 'input_valid_external' && !ctx.targetToken?.isIntent) ||
        (ctx.state === 'input_valid_internal' && ctx.targetToken?.isIntent);

    if (!isValidState) {
      return;
    }

    // do not refetch failed quotes - persist an error instead
    if (ctx.quoteStatus === 'error') {
      return;
    }

    void run({ isRefetch: false });
  }, [shouldRun, run, cancel, ctx.sourceToken, ctx.targetToken]);

  const resetAndRefetch = () => {
    if (!shouldRun) {
      return;
    }

    const isValidState = guardStates(ctx, [
      'quote_success_dry',
      'quote_success_internal',
      'quote_success_external',
    ]);

    if (!isValidState) {
      return;
    }

    const isDryRun = guardStates(ctx, ['quote_success_dry']);
    const isInternalQuote = guardStates(ctx, ['quote_success_internal']);
    const isExternalQuote = guardStates(ctx, ['quote_success_external']);

    fireEvent('quoteReset', null);
    fireEvent('transferSetStatus', { status: 'idle' });
    fireEvent('setInputsValidating', false);

    if (isDryRun) {
      moveTo('input_valid_dry');
    } else if (isInternalQuote) {
      moveTo('input_valid_internal');
    } else if (isExternalQuote) {
      moveTo('input_valid_external');
    }

    void run({ isRefetch: true });
  };

  // Held in a ref so the debounced refetch below runs against the context of the
  // render it fires in, rather than the one that started the timer.
  const resetAndRefetchRef = useRef(resetAndRefetch);

  resetAndRefetchRef.current = resetAndRefetch;

  useEffect(() => {
    resetAndRefetch();
  }, [ctx.confidentialMode]);

  useEffect(() => {
    const timeout = setTimeout(
      () => resetAndRefetchRef.current(),
      1000, // debounce to avoid spamming quote requests while the user is typing
    );

    return () => clearTimeout(timeout);
  }, [ctx.maxSlippage]);

  // Refetch if an interval is set and a quote was successful
  useEffect(() => {
    const cleanup = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    if (
      !shouldRun ||
      (ctx.state !== 'quote_success_internal' &&
        ctx.state !== 'quote_success_external') ||
      !refetchQuoteInterval
    ) {
      return cleanup;
    }

    intervalRef.current = setInterval(async () => {
      await run({ isRefetch: true });
    }, refetchQuoteInterval);

    return cleanup;
  }, [shouldRun, run, cancel, ctx.state]);
};
