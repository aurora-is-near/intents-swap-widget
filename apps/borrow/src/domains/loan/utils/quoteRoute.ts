import type {
  SwapQuoteRequest,
  SwapQuoteResponse,
} from '@aurora-is-near/intents-connect';

import { intentsApi } from '@/config';

/**
 * A 1Click quote through the intents API, which adds the app's key and fees:
 * what a route check (`useRouteChecks`) asks. Its own module so tests stub it
 * (`src/tests/setup.ts`) instead of reaching the network.
 */
export const quoteRoute = (
  request: SwapQuoteRequest,
): Promise<SwapQuoteResponse> => intentsApi.getQuote(request);
