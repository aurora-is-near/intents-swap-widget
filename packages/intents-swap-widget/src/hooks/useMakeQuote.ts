import { useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { snakeCase } from 'change-case';
import { QuoteRequest } from '@defuse-protocol/one-click-sdk-typescript';
import { AxiosError, AxiosResponse, CanceledError } from 'axios';
import type {
  Quote as OneClickQuote,
  QuoteResponse,
} from '@defuse-protocol/one-click-sdk-typescript';

import { logger } from '@/logger';
import { useConfig } from '@/config';
import { QuoteError } from '@/errors';
import { feeServiceApi } from '@/network';
import { guardStates } from '@/machine/guards';
import { useComputedSnapshot, useUnsafeSnapshot } from '@/machine/snap';
import { NATIVE_NEAR_DUMB_ASSET_ID, WNEAR_ASSET_ID } from '@/constants/tokens';
import { getIntentsAccountId } from '@/utils/intents/getIntentsAccountId';
import { getIntentsAccountTypeFromAddress } from '@/utils/chains/getIntentsAccountTypeFromAddress';
import { getDepositType } from '@/utils/intents/getDepositType';
import { getQuoteRecipient } from '@/utils/intents/getQuoteRecipient';
import { getQuoteRefundTo } from '@/utils/intents/getQuoteRefundTo';
import { getQuoteRefundType } from '@/utils/intents/getQuoteRefundType';
import { getFlexInputRetryAmount } from '@/utils/intents/getFlexInputRetryAmount';
import { isAuroraRecipient } from '@/utils/intents/isAuroraRecipient';
import { isAuroraSourceRefund } from '@/utils/intents/isAuroraSourceRefund';
import { isAuroraToken } from '@/utils/intents/isAuroraToken';
import { isQuoteSignatureValid } from '@/utils/intents/isQuoteSignatureValid';
import { supportsAuroraVcRefund } from '@/utils/intents/supportsAuroraVcRefund';
import { formatMinDepositAmount } from '@/utils/formatters/formatMinDepositAmount';
import { getResponseErrorMessage } from '@/utils/getResponseErrorMessage';
import { isNotEmptyAmount } from '@/utils/checkers/isNotEmptyAmount';
import { isDryQuote } from '@/machine/guards/checks/isDryQuote';
import {
  getDryQuoteIntentsAddress,
  getDryQuoteRecipientAddress,
  getDryQuoteRefundAddress,
} from '@/utils/getDryQuoteAddress';
import { getChainIncidents } from '@/utils/feeServiceIncidents';
import { findQuoteIncident } from '@/utils/incidents/findQuoteIncident';
import {
  bearerHeaders,
  getConfidentialAccessToken,
} from '@/utils/confidential/session';
import { toConfidentialRail } from '@/utils/confidential/rails';

import type { AppFee, Quote } from '../types';

import { useSupportedChains } from './useSupportedChains';
import { useIntentsAccountId } from './useIntentsAccountId';
import { useIntentsAccountType } from './useIntentsAccountType';

type QuoteRequestResult = {
  quote: OneClickQuote;
  appFees?: readonly AppFee[];
  // Unset for dry quotes and for an integrator's `fetchQuote`, which returns
  // no signature.
  isSignatureValid?: boolean;
  correlationId?: string;
};

type MakeArgs = {
  quoteType?: 'exact_in' | 'exact_out';
  options?: {
    isRefetch?: boolean;
  };
};

// A paused network shows up as a failure the server answered. Being offline, a
// timeout or a rate limit can't come from one, so incidents never explain those.
const mayBeIncident = (error: unknown) => {
  if (error instanceof QuoteError) {
    return false;
  }

  if (error instanceof AxiosError) {
    return !!error.response && error.response.status !== 429;
  }

  // An integrator's `fetchQuote` fails in its own way.
  return true;
};

const validateQuoteProperties = (
  quote: OneClickQuote,
): quote is OneClickQuote & {
  depositAddress: string;
} => {
  ['depositAddress'].forEach((property) => {
    if (!(property in quote)) {
      logger.error(`Missing ${property} in quote response`);

      return false;
    }
  });

  return true;
};

export const useMakeQuote = () => {
  const { ctx } = useUnsafeSnapshot();
  const { minDepositTokenAmount } = useComputedSnapshot();
  const { intentsAccountType } = useIntentsAccountType();
  const intentsAccountId = useIntentsAccountId();
  const { supportedChains } = useSupportedChains();
  const {
    apiKey,
    appFees,
    fetchQuote,
    referral,
    extraQuoteParameters,
    attachWalletAddressToQuote,
  } = useConfig();

  const isDry = isDryQuote(ctx);
  const queryClient = useQueryClient();

  const request = useRef<Promise<QuoteRequestResult>>(null);
  const abortController = useRef<AbortController>(new AbortController());

  const requestQuote = useCallback(
    async (
      data: QuoteRequest,
      {
        accessToken,
        ...metadata
      }: { isRefetch?: boolean; accessToken?: string },
    ): Promise<QuoteRequestResult> => {
      const { signal } = abortController.current;

      if (fetchQuote) {
        return {
          quote: await fetchQuote(data, {
            ...metadata,
            signal,
            accessToken,
          }),
        };
      }

      const { data: response } = await feeServiceApi.post<
        QuoteResponse,
        AxiosResponse<QuoteResponse>
      >(
        // no need for extra check API will return missing API key error
        `/api/quote/${apiKey ?? ''}`,
        data,
        // Quotes on the user's confidential account need their session.
        { signal, headers: bearerHeaders(accessToken) },
      );

      return {
        quote: response.quote,
        appFees: response.quoteRequest?.appFees,
        // A dry quote only shows a price, so there's nothing to protect.
        isSignatureValid: data.dry
          ? undefined
          : isQuoteSignatureValid(data, response),
        correlationId: response.correlationId,
      };
    },
    [apiKey, fetchQuote],
  );

  const make = async ({
    quoteType = 'exact_in',
    options = {},
  }: MakeArgs = {}): Promise<Quote | undefined> => {
    if (!fetchQuote && !apiKey) {
      logger.error('[WIDGET] Application key is required to make a quote');
      throw new QuoteError({
        code: 'QUOTE_INVALID_INITIAL',
        meta: { isDry, message: 'API key is required' },
      });
    }

    const guardCurrentState = guardStates(ctx, [
      'input_valid_dry',
      'input_valid_external',
      'input_valid_internal',
      'quote_success_internal',
      'quote_success_external',
    ]);

    if (!guardCurrentState) {
      const msg = `Unable to run quote in current state ${ctx.state}`;

      logger.error(`[WIDGET] ${msg}`);
      throw new QuoteError({
        code: 'QUOTE_INVALID_INITIAL',
        meta: { isDry, message: msg },
      });
    }

    // A dry quote's recipient is a placeholder on the target chain.
    const recipientWalletAddress = isDry
      ? getDryQuoteRecipientAddress(ctx.targetToken)
      : (ctx.walletAddress ?? '');

    // A placeholder stands in for the dry quote's intents account too.
    const dryIntentsAddress = getDryQuoteIntentsAddress(
      ctx.targetToken.blockchain,
    );

    const recipientIntentsAccountId = isDry
      ? getIntentsAccountId({
          addressType:
            getIntentsAccountTypeFromAddress(dryIntentsAddress) ??
            intentsAccountType,
          walletAddress: dryIntentsAddress,
        })
      : intentsAccountId;

    // Withdrawals from Aurora reach Intents via the exitToNear precompile,
    // so the source funds always land on Intents — treat like an Intent source
    // for deposit/refund purposes. Refunds go back to the user's EVM-keyed
    // Intents account (refundTo = EVM address, refundType = INTENTS).
    const isAuroraSource = isAuroraToken(ctx.sourceToken);

    const isRefundToIntentAccount =
      recipientIntentsAccountId &&
      (ctx.sourceToken.isIntent ||
        isAuroraSource ||
        !supportedChains.includes(ctx.sourceToken.blockchain));

    const isUserDefinedRefundAddress =
      ctx.isDepositFromExternalWallet &&
      !ctx.walletAddress &&
      !!ctx.sendAddress &&
      !ctx.targetToken.isIntent;

    if (!recipientIntentsAccountId && !isUserDefinedRefundAddress) {
      const msg = 'No corresponding intents account to run a quote';

      logger.error(`[WIDGET] ${msg}`);
      throw new QuoteError({
        code: 'QUOTE_INVALID_INITIAL',
        meta: { isDry, message: msg },
      });
    }

    // A dry quote only shows a price, which is the same on either rail, so it
    // stays on the public one: it needs no session and no real account.
    const isConfidentialSource = !isDry && !!ctx.sourceToken.isConfidential;
    const isConfidentialTarget = !isDry && !!ctx.targetToken.isConfidential;

    // Supersede the previous quote before anything is awaited, so a quote
    // cancelled or superseded meanwhile is dropped rather than sent.
    if (request.current) {
      abortController.current.abort('Abort previous quote (auto)');
      abortController.current = new AbortController();
    }

    // Tells whether this quote was superseded or cancelled while its failure
    // was still being explained.
    const { signal } = abortController.current;

    let accessToken: string | undefined;

    if (isConfidentialSource || isConfidentialTarget) {
      accessToken = await getConfidentialAccessToken(apiKey, intentsAccountId);

      if (signal.aborted) {
        return undefined;
      }

      if (!accessToken) {
        throw new QuoteError({
          code: 'QUOTE_INVALID_INITIAL',
          meta: {
            isDry,
            message: 'Sign in to Confidential Intents to swap these funds',
          },
        });
      }
    }

    const quoteOptions = { ...options, accessToken };

    let quoteResult: QuoteRequestResult;

    let commonQuoteParams: Omit<
      QuoteRequest,
      | 'recipient'
      | 'recipientType'
      | 'depositType'
      | 'refundTo'
      | 'refundType'
      | 'confidentiality'
    > & {
      confidentiality: NonNullable<QuoteRequest['confidentiality']>;
    } = {
      // Settings
      dry: isDry,
      slippageTolerance: ctx.maxSlippage,
      deadline: new Date(Date.now() + 60 * 60 * 1000).toISOString(), // 1 hour

      // Confidentiality
      confidentiality:
        ctx.confidentialMode === 'confidential'
          ? QuoteRequest.confidentiality.BASIC
          : QuoteRequest.confidentiality.PUBLIC,

      // Target
      destinationAsset:
        ctx.targetToken.assetId === NATIVE_NEAR_DUMB_ASSET_ID
          ? WNEAR_ASSET_ID
          : ctx.targetToken.assetId,

      // Source
      originAsset:
        ctx.sourceToken.assetId === NATIVE_NEAR_DUMB_ASSET_ID
          ? WNEAR_ASSET_ID
          : ctx.sourceToken.assetId,

      // Experimental
      quoteWaitingTimeMs: 0,

      // to be overridden below
      amount: '0',
      swapType: QuoteRequest.swapType.EXACT_INPUT,

      // other
      ...(attachWalletAddressToQuote && ctx.walletAddress
        ? { connectedWallets: [ctx.walletAddress] }
        : {}),
    };

    // UX wise we support FLEX_INPUT only for external deposits
    // while technically it's possible to do swaps with FLEX_INPUT as well
    // maybe in the future we will simplify the conditions here and support FLEX_INPUT for all cases
    if (!ctx.isDepositFromExternalWallet) {
      if (
        quoteType === 'exact_out' &&
        isNotEmptyAmount(ctx.targetTokenAmount)
      ) {
        commonQuoteParams = {
          ...commonQuoteParams,
          amount: ctx.targetTokenAmount,
          swapType: QuoteRequest.swapType.EXACT_OUTPUT,
        };
      } else if (
        quoteType === 'exact_in' &&
        isNotEmptyAmount(ctx.sourceTokenAmount)
      ) {
        commonQuoteParams = {
          ...commonQuoteParams,
          amount: ctx.sourceTokenAmount,
          swapType: QuoteRequest.swapType.EXACT_INPUT,
        };
      } else {
        throw new QuoteError({
          code: 'QUOTE_INVALID_INITIAL',
          meta: { isDry, message: 'No source token amount' },
        });
      }
    } else {
      commonQuoteParams = {
        ...commonQuoteParams,
        swapType: QuoteRequest.swapType.FLEX_INPUT,
        amount: minDepositTokenAmount,
      };
    }

    if (referral) {
      commonQuoteParams.referral = snakeCase(referral);
    }

    if (appFees) {
      commonQuoteParams.appFees = [...appFees];
    }

    const {
      sessionId,
      virtualChainRecipient,
      virtualChainRefundRecipient,
      customRecipientMsg,
    } = extraQuoteParameters ?? {};

    // Aurora is a NEAR virtual chain. 1Click forwards the asset by calling
    // ft_transfer_call on the `aurora` bridge account. So `recipient` is the
    // literal "aurora" account, and the user's EVM landing address goes in
    // virtualChainRecipient. virtualChainRefundRecipient is only accepted by
    // 1Click when the source is NEAR/Intents (otherwise refunds must return
    // to the origin chain via refundType=ORIGIN_CHAIN).
    const isAuroraDestination = isAuroraToken(ctx.targetToken);
    const useAuroraRecipient = isAuroraRecipient(ctx.targetToken);
    const vcRefundSupported = supportsAuroraVcRefund({
      sourceToken: ctx.sourceToken,
      targetToken: ctx.targetToken,
    });

    const getAuroraDestinationRecipient = () => {
      if (!isAuroraDestination) {
        return undefined;
      }

      if (!ctx.targetToken.isIntent && ctx.sendAddress) {
        return ctx.sendAddress;
      }

      return recipientWalletAddress;
    };

    const auroraDestinationRecipient = getAuroraDestinationRecipient();

    const auroraSourceRefundRecipient = isAuroraSourceRefund({
      sourceToken: ctx.sourceToken,
      targetToken: ctx.targetToken,
    })
      ? (ctx.walletAddress ?? undefined)
      : undefined;

    const getRefundTo = () => {
      // Dry quotes use placeholder addresses (no real wallet connected) so the
      // refundTo is just a placeholder. Keep the original dry behaviour rather
      // than routing through the shared util, which expects real addresses.
      if (isDry) {
        if (useAuroraRecipient) {
          return vcRefundSupported ? 'aurora' : (ctx.walletAddress ?? '');
        }

        if (auroraSourceRefundRecipient) {
          return 'aurora';
        }

        return getDryQuoteRefundAddress(
          ctx.sourceToken,
          !!isRefundToIntentAccount,
        );
      }

      return getQuoteRefundTo({
        walletAddress: ctx.walletAddress ?? '',
        sourceToken: ctx.sourceToken,
        targetToken: ctx.targetToken,
        intentsAccountType,
        intentsAccountId,
        supportedChains,
        defaultRefundTo: ctx.walletAddress ?? '',
      });
    };

    const getRefundType = () => {
      // Dry quotes hit the inline logic for the same reason as getRefundTo:
      // `auroraSourceRefundRecipient` collapses to undefined when there's no
      // wallet, which changes the branch chosen relative to the real-quote
      // util that uses the predicate alone.
      if (isDry) {
        if (useAuroraRecipient || auroraSourceRefundRecipient) {
          return QuoteRequest.refundType.ORIGIN_CHAIN;
        }

        return isRefundToIntentAccount
          ? QuoteRequest.refundType.INTENTS
          : QuoteRequest.refundType.ORIGIN_CHAIN;
      }

      return getQuoteRefundType({
        walletAddress: ctx.walletAddress ?? '',
        sourceToken: ctx.sourceToken,
        targetToken: ctx.targetToken,
        intentsAccountType,
        intentsAccountId,
        supportedChains,
      }) as QuoteRequest.refundType;
    };

    const resolvedVirtualChainRecipient =
      virtualChainRecipient ?? auroraDestinationRecipient;

    const resolvedVirtualChainRefundRecipient =
      virtualChainRefundRecipient ??
      (vcRefundSupported ? auroraDestinationRecipient : undefined) ??
      auroraSourceRefundRecipient;

    const filteredExtraQuoteParameters = {
      ...(resolvedVirtualChainRecipient
        ? { virtualChainRecipient: resolvedVirtualChainRecipient }
        : {}),
      ...(resolvedVirtualChainRefundRecipient
        ? { virtualChainRefundRecipient: resolvedVirtualChainRefundRecipient }
        : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(customRecipientMsg ? { customRecipientMsg } : {}),
    };

    try {
      if (ctx.sourceToken.isIntent && ctx.targetToken.isIntent) {
        if (!recipientIntentsAccountId) {
          throw new QuoteError({
            code: 'QUOTE_INVALID_INITIAL',
            meta: {
              isDry,
              message:
                'recipientIntentsAccountId is not set for internal quote',
            },
          });
        }

        request.current = requestQuote(
          {
            ...commonQuoteParams,
            ...filteredExtraQuoteParameters,
            recipient: recipientIntentsAccountId,
            recipientType: toConfidentialRail(
              QuoteRequest.recipientType.INTENTS,
              isConfidentialTarget,
            ) as QuoteRequest.recipientType,
            depositType: toConfidentialRail(
              QuoteRequest.depositType.INTENTS,
              isConfidentialSource,
            ) as QuoteRequest.depositType,

            // Refund
            refundTo: recipientIntentsAccountId,
            refundType: toConfidentialRail(
              QuoteRequest.refundType.INTENTS,
              isConfidentialSource,
            ) as QuoteRequest.refundType,
          },
          quoteOptions,
        );

        quoteResult = await request.current;
      } else {
        const recipient = getQuoteRecipient({
          intentsAccountType,
          intentsAccountId: isDry ? undefined : intentsAccountId,
          sendAddress: ctx.sendAddress,
          targetToken: ctx.targetToken,
          walletAddress: recipientWalletAddress,
          defaultRecipient: recipientIntentsAccountId,
          isDry,
        });

        if (!recipient) {
          throw new QuoteError({
            code: 'QUOTE_INVALID_INITIAL',
            meta: {
              isDry,
              message: 'Recipient is not set for a quote',
            },
          });
        }

        const externalQuoteParams: QuoteRequest = {
          ...commonQuoteParams,
          ...filteredExtraQuoteParameters,
          recipient,
          recipientType: toConfidentialRail(
            ctx.targetToken.isIntent
              ? QuoteRequest.recipientType.INTENTS
              : QuoteRequest.recipientType.DESTINATION_CHAIN,
            isConfidentialTarget,
          ) as QuoteRequest.recipientType,
          depositType: toConfidentialRail(
            getDepositType(ctx.sourceToken),
            isConfidentialSource,
          ) as QuoteRequest.depositType,

          // Refund. For Aurora-VC deposits, 1Click requires refundType
          // ORIGIN_CHAIN; if the source is Intents/NEAR the refund target
          // is the literal 'aurora' account, otherwise it's the user's
          // address on the origin chain.
          refundTo: isUserDefinedRefundAddress
            ? (ctx.refundToAddress ?? '')
            : getRefundTo(),
          refundType: isUserDefinedRefundAddress
            ? QuoteRequest.refundType.ORIGIN_CHAIN
            : (toConfidentialRail(
                getRefundType(),
                isConfidentialSource,
              ) as QuoteRequest.refundType),

          depositMode:
            ctx.sourceToken.blockchain === 'stellar'
              ? QuoteRequest.depositMode.MEMO
              : QuoteRequest.depositMode.SIMPLE,
        };

        request.current = requestQuote(externalQuoteParams, quoteOptions);

        try {
          quoteResult = await request.current;
        } catch (error: unknown) {
          // FLEX_INPUT accepts any deposit amount, so a bridge minimum above the
          // USD floor is not the user's to fix - retry once at that minimum.
          const retryAmount =
            externalQuoteParams.swapType === QuoteRequest.swapType.FLEX_INPUT &&
            error instanceof AxiosError
              ? getFlexInputRetryAmount(
                  getResponseErrorMessage(error) ?? '',
                  ctx.maxSlippage,
                )
              : undefined;

          if (!retryAmount) {
            throw error;
          }

          request.current = requestQuote(
            { ...externalQuoteParams, amount: retryAmount },
            quoteOptions,
          );

          quoteResult = await request.current;
        }
      }
    } catch (error: unknown) {
      if (error instanceof CanceledError) {
        return;
      }

      logger.error('Quote error: ', error);
      let errorMessage = error instanceof Error ? error.message : '';

      if (error instanceof AxiosError) {
        errorMessage = getResponseErrorMessage(error) ?? errorMessage;

        if (errorMessage.includes('Amount is too low')) {
          const match = errorMessage.match(/\d+/);
          const minAmount = match ? match[0] : undefined;

          throw new QuoteError({
            code: 'QUOTE_AMOUNT_IS_TOO_LOW',
            meta: {
              minAmount:
                (minAmount &&
                  formatMinDepositAmount(
                    minAmount,
                    ctx.sourceToken.decimals,
                  )) ??
                '0',
            },
          });
        }

        if (errorMessage.includes('recipient is not valid')) {
          throw new QuoteError({
            code: 'TOKEN_IS_NOT_SUPPORTED',
          });
        }

        if (errorMessage.includes('Failed to get a deposit address')) {
          throw new QuoteError({
            code: 'QUOTE_NO_ONE_TIME_ADDRESS',
          });
        }

        if (errorMessage.includes('Application key not found')) {
          throw new QuoteError({
            code: 'QUOTE_WIDGET_API_KEY_IS_INVALID',
          });
        }

        if (errorMessage.includes('Quoting for this pair is not available')) {
          throw new QuoteError({
            code: 'QUOTE_PAIR_NOT_AVAILABLE',
          });
        }
      }

      // The quote request failed for a reason the message doesn't name. Stay
      // loading while checking whether an ongoing incident on either token's
      // chain explains it. Incidents load as the widget mounts and are reused
      // for a minute, so this is usually instant, and never takes more than a
      // few seconds.
      if (mayBeIncident(error)) {
        const incidents = await getChainIncidents(queryClient, apiKey);

        if (signal.aborted) {
          return;
        }

        if (findQuoteIncident(incidents, ctx.sourceToken, ctx.targetToken)) {
          throw new QuoteError({
            code: 'QUOTE_PAIR_NOT_AVAILABLE',
          });
        }
      }

      if (error instanceof AxiosError) {
        throw error;
      }

      throw new QuoteError({
        code: 'QUOTE_FAILED',
        meta: {
          message: errorMessage || 'Failed to fetch quote. Please try again.',
        },
      });
    }

    // A real quote carries the deposit address the user will pay into, so
    // never act on one 1Click didn't sign for this request.
    if (quoteResult.isSignatureValid === false) {
      logger.error('[WIDGET] Quote signature verification failed', {
        correlationId: quoteResult.correlationId,
        originAsset: commonQuoteParams.originAsset,
        destinationAsset: commonQuoteParams.destinationAsset,
      });
      throw new QuoteError({
        code: 'QUOTE_INVALID',
        meta: { isDry: false },
      });
    }

    if (isDry) {
      return {
        dry: true,
        type: 'QUOTE_DRY_WITH_AMOUNT',
        ...quoteResult.quote,
        appFees: quoteResult.appFees,
        swapType: commonQuoteParams.swapType,
        deadline: undefined,
        depositAddress: undefined,
      };
    }

    if (!validateQuoteProperties(quoteResult.quote)) {
      throw new QuoteError({
        code: 'QUOTE_INVALID',
        meta: { isDry: false },
      });
    }

    return {
      dry: false,
      type:
        commonQuoteParams.swapType === QuoteRequest.swapType.FLEX_INPUT
          ? 'QUOTE_DEPOSIT_ANY_AMOUNT'
          : 'QUOTE_REAL_WITH_AMOUNT',
      ...quoteResult.quote,
      appFees: quoteResult.appFees,
      swapType: commonQuoteParams.swapType,
      isConfidential: isConfidentialSource || isConfidentialTarget,
      deadline: quoteResult.quote.deadline,
      depositAddress: quoteResult.quote.depositAddress,
      depositMemo: quoteResult.quote.depositMemo,
    };
  };

  return {
    make,
    cancel: () => {
      abortController.current.abort('Abort quote manually');
      abortController.current = new AbortController();
    },
  };
};
