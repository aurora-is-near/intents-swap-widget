import { AxiosResponse } from 'axios';
import { useQuery } from '@tanstack/react-query';
import { GetExecutionStatusResponse } from '@defuse-protocol/one-click-sdk-typescript';
import type { UseQueryResult } from '@tanstack/react-query';

import { logger } from '@/logger';
import { useConfig } from '@/config';
import { feeServiceApi } from '@/network';
import {
  bearerHeaders,
  getConfidentialAccessToken,
} from '@/utils/confidential/session';

import { useIntentsAccountId } from './useIntentsAccountId';

const POLL_INTERVAL_MS = 3000;

const TERMINAL_STATUSES = new Set<GetExecutionStatusResponse.status>([
  GetExecutionStatusResponse.status.SUCCESS,
  GetExecutionStatusResponse.status.FAILED,
  GetExecutionStatusResponse.status.REFUNDED,
]);

type ExecutionStatus = Omit<GetExecutionStatusResponse, 'swapDetails'> & {
  swapDetails: GetExecutionStatusResponse['swapDetails'] & {
    amount?: string;
    amountUsd?: string;
  };
};

type ExecutionStatusConfidential = {
  status: GetExecutionStatusResponse['status'];
};

type Options = {
  depositAddress?: string;
  depositMemo?: string;
  /** The swap moved funds on Confidential Intents (`Quote.isConfidential`). */
  isConfidential?: boolean;
  disabled?: boolean;
};

export const useOneClickExecutionStatus = ({
  depositAddress,
  depositMemo,
  isConfidential = false,
  disabled,
}: Options = {}): UseQueryResult<
  ExecutionStatus | ExecutionStatusConfidential
> => {
  const { apiKey } = useConfig();
  const intentsAccountId = useIntentsAccountId();

  return useQuery({
    queryKey: ['oneClickExecutionStatus', depositAddress, isConfidential],
    queryFn: async (): Promise<
      ExecutionStatus | ExecutionStatusConfidential
    > => {
      if (!depositAddress) {
        throw new Error(
          'Deposit address is required to fetch execution status',
        );
      }

      let result: AxiosResponse<GetExecutionStatusResponse>;

      // A swap on the user's confidential account reports only to their
      // session, so it is taken from the swap, not the current selection.
      const accessToken = isConfidential
        ? await getConfidentialAccessToken(apiKey, intentsAccountId)
        : undefined;

      try {
        result = await feeServiceApi.get<GetExecutionStatusResponse>(
          `/api/status/${apiKey ?? ''}?depositAddress=${depositAddress}${depositMemo ? `&depositMemo=${depositMemo}` : ''}`,
          { headers: bearerHeaders(accessToken) },
        );
      } catch (error) {
        logger.error('Error polling 1Click execution status', error);

        throw error;
      }

      // A swap settled on confidential rails reports its status only.
      if (!result.data.swapDetails) {
        return { status: result.data.status };
      }

      return {
        ...result.data,
        swapDetails: {
          ...result.data.swapDetails,
          amount: result.data.swapDetails.amountIn,
          amountUsd: result.data.swapDetails.amountInUsd,
        },
      };
    },
    enabled: !disabled && !!depositAddress,
    refetchInterval: (query) => {
      const status = query.state.data?.status;

      if (status && TERMINAL_STATUSES.has(status)) {
        return false;
      }

      return POLL_INTERVAL_MS;
    },
    gcTime: 0,
  });
};
