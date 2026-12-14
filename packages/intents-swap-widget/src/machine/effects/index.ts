import once from 'lodash.once';
import { useEffect } from 'react';

import {
  registerGlobalContextSubscription,
  registerGlobalStateSubscription,
} from '@/machine/subscriptions';
import { registerEvents } from '@/machine/events';
import { logger } from '@/logger';
import { useBalancesUpdateEffect } from './useBalancesUpdateEffect';
import { useSetTokenBalanceEffect } from './useSetTokenBalanceEffect';
import { useSetTokenIntentsTargetEffect } from './useSetTokenIntentsTargetEffect';
import { useSyncFromConfigEffect } from './useSyncFromConfigEffect';
import { useWalletConnEffect } from './useWalletConnEffect';
import { useConfidentialTokensEffect } from './useConfidentialTokensEffect';
import {
  type Props as PropsMakeQuote,
  useMakeQuoteEffect,
} from './useMakeQuoteEffect';
import {
  type Props as PropsDefaultTokens,
  useSelectedTokensEffect,
} from './useSelectedTokensEffect';
import {
  type Props as PropsAlchemyBalances,
  useAlchemyBalanceEffect,
} from './useAlchemyBalanceEffect';

type EffectMakeQuote = ['makeQuote', Omit<PropsMakeQuote, 'isEnabled'>];

type EffectAlchemyBalances = [
  'setBalancesUsingAlchemyExt',
  Omit<PropsAlchemyBalances, 'isEnabled'>,
];

type EffectDefaultTokens = [
  'setDefaultSelectedTokens',
  Omit<PropsDefaultTokens, 'isEnabled'>,
];

type Effect =
  | 'syncConfig'
  | 'signInConfidentialOnConnect'
  | 'updateBalances'
  | 'checkWalletConnection'
  | 'setSourceTokenBalance'
  | 'setSourceTokenIntentsTarget'
  | EffectMakeQuote
  | EffectDefaultTokens
  | EffectAlchemyBalances;

type Args = {
  debug?: boolean;
  listenTo: Effect[];
};

export const registerStoreEvents = once(({ debug }: { debug: boolean }) => {
  if (debug) {
    logger.debug(
      `[WIDGET] Debug mode is enabled (package version: ${import.meta.env.SWAP_WIDGET_VERSION ?? 'unknown'})`,
    );
  }

  registerEvents();
  registerGlobalStateSubscription({ debug });
  registerGlobalContextSubscription({ debug });
});

export const useStoreSideEffects = ({ listenTo, debug = false }: Args) => {
  useEffect(() => {
    registerStoreEvents({ debug });
  }, [debug]);
  const alchemyBalancesListener = listenTo.find<EffectAlchemyBalances>(
    (item): item is EffectAlchemyBalances =>
      Array.isArray(item) && item[0] === 'setBalancesUsingAlchemyExt',
  );

  const defaultTokenListener = listenTo.find<EffectDefaultTokens>(
    (item): item is EffectDefaultTokens =>
      Array.isArray(item) && item[0] === 'setDefaultSelectedTokens',
  );

  const makeQuoteListener = listenTo.find<EffectMakeQuote>(
    (item): item is EffectMakeQuote =>
      Array.isArray(item) && item[0] === 'makeQuote',
  );

  useSyncFromConfigEffect({ isEnabled: listenTo.includes('syncConfig') });

  // Always on: a confidential token must not stay selected once it can't be
  // quoted or moved.
  useConfidentialTokensEffect({
    isSignInOnConnectEnabled: listenTo.includes('signInConfidentialOnConnect'),
  });

  useAlchemyBalanceEffect({
    isEnabled: !!alchemyBalancesListener,
    alchemyApiKey: alchemyBalancesListener?.[1].alchemyApiKey,
  });

  useSelectedTokensEffect({
    isEnabled: !!defaultTokenListener,
    skipIntents: defaultTokenListener?.[1].skipIntents,
    target: defaultTokenListener?.[1].target,
  });

  useMakeQuoteEffect({
    isEnabled: !!makeQuoteListener,
    type: makeQuoteListener?.[1].type,
    refetchQuoteInterval: makeQuoteListener?.[1].refetchQuoteInterval,
  });

  useWalletConnEffect({
    isEnabled: listenTo.includes('checkWalletConnection'),
  });

  useSetTokenBalanceEffect({
    isEnabled: listenTo.includes('setSourceTokenBalance'),
  });

  useSetTokenIntentsTargetEffect({
    isEnabled: listenTo.includes('setSourceTokenIntentsTarget'),
  });

  useBalancesUpdateEffect({
    isEnabled: listenTo.includes('updateBalances'),
    alchemyApiKey: alchemyBalancesListener?.[1].alchemyApiKey,
  });
};
