import { VList, VListHandle } from 'virtua';
import { useCallback, useMemo, useRef, useState } from 'react';

import { cn } from '@/utils/cn';
import { Hr } from '@/components/Hr';
import { useUnsafeSnapshot } from '@/machine/snap';
import { useMergedBalance } from '@/hooks/useMergedBalance';
import { useTokensFiltered } from '@/hooks/useTokensFiltered';
import { getTokenBalanceKey } from '@/utils/intents/getTokenBalanceKey';
import { useTypedTranslation } from '@/localisation';
import { useConfig } from '@/config';

import type { ChainsFilter, TokenListChain } from '@/types/chain';
import type { Token } from '@/types/token';
import { useSupportedChains } from '../../hooks/useSupportedChains';
import type { ListGroup } from './types';
import {
  getFirstGroupItemTotalIndex,
  getGroupHeadersTotalIndexes,
  getListItemsTotalCount,
  getListState,
  getTokenByTotalIndex,
} from './utils';
import {
  LIST_CONTAINER_ID,
  LIST_VIEW_AREA_HEIGHT,
  TOKEN_ITEM_HEIGHT,
} from './constants';
import { TokensListPlaceholder } from './TokensListPlaceholder';
import { RefreshBalanceButton } from './RefreshBalanceButton';
import { useFocusOnList } from './hooks';
import { TokenItem } from './TokenItem';
import { ConfidentialAccessGate } from './ConfidentialAccessGate';

type Msg =
  | { type: 'on_select_token'; token: Token }
  | { type: 'on_reset_search' };

type Props = {
  variant: 'source' | 'target';
  search: string;
  groupTokens: boolean;
  showBalances: boolean;
  keyboardNavigationEnabled: boolean;
  chainsFilter: ChainsFilter;
  selectedChain: TokenListChain;
  chainIsNotSupported: boolean;
  className?: string;
  onMsg: (msg: Msg) => void;
};

const TokensListContent = ({
  variant,
  search,
  className,
  groupTokens,
  showBalances,
  keyboardNavigationEnabled,
  chainsFilter,
  selectedChain,
  chainIsNotSupported,
  onMsg,
}: Props) => {
  const { t } = useTypedTranslation();
  const { ctx } = useUnsafeSnapshot();
  const { priorityAssets = [] } = useConfig();
  const { supportedChains } = useSupportedChains();
  const { mergedBalance } = useMergedBalance();

  const filteredTokens = useTokensFiltered({
    variant,
    search,
    chainsFilter,
    selectedChain,
    supportedChains,
    priorityAssets,
  });

  const areTokensGrouped = ctx.walletAddress ? groupTokens : false;
  const tokensListState = getListState(filteredTokens.all, search);

  const ref = useRef<VListHandle>(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);

  const tokensUngrouped = useMemo<ListGroup<2>>(
    () => [
      { label: 'All tokens', count: filteredTokens.all.length },
      { tokens: filteredTokens.all },
    ],
    [filteredTokens.all],
  );

  const tokensBySection = useMemo(() => {
    return [
      ...(filteredTokens.intents.length > 0
        ? [
            {
              label:
                selectedChain === 'confidential'
                  ? t('tokens.list.confidential.label', 'Confidential Intents')
                  : 'Near Intents',
              count: filteredTokens.intents.length,
            },
            { tokens: filteredTokens.intents },
          ]
        : []),
      ...(filteredTokens.wallet.length > 0
        ? [
            {
              label: chainIsNotSupported ? null : 'Connected wallet',
              count: filteredTokens.wallet.length,
            },
            { tokens: filteredTokens.wallet },
          ]
        : []),
    ].filter(Boolean) as ListGroup<0 | 2 | 4>;
  }, [
    filteredTokens.wallet,
    filteredTokens.intents,
    chainIsNotSupported,
    selectedChain,
    t,
  ]);

  const tokensList = areTokensGrouped ? tokensBySection : tokensUngrouped;

  const totalItems = getListItemsTotalCount(tokensList);
  const headerIndexes = getGroupHeadersTotalIndexes(tokensList);

  const handleBlur = useCallback(() => {
    setFocusedIndex(-1);
  }, []);

  useFocusOnList({
    listRef: ref.current,
    initialFocusedIndex: areTokensGrouped ? 1 : 0,
    isEnabled: keyboardNavigationEnabled,
    onFocus: (index) => setFocusedIndex(index),
    onBlur: handleBlur,
  });

  switch (tokensListState) {
    case 'EMPTY_SEARCH':
      return (
        <TokensListPlaceholder
          hasAction
          actionType="outlined"
          actionLabel={t('tokens.list.searchReset.label', 'Clear search')}
          heading={t('tokens.list.searchEmpty.label', 'No results')}
          subHeading={t(
            'tokens.list.searchEmpty.subLabel',
            'Try another search or check if a specific network is selected.',
          )}
          className="pt-sw-5xl pb-sw-5xl"
          onClick={() => onMsg({ type: 'on_reset_search' })}
        />
      );

    case 'HAS_TOKENS':
      return (
        <div className={cn('gap-sw-lg flex flex-col', className)}>
          <VList
            ref={ref}
            tabIndex={0}
            id={LIST_CONTAINER_ID}
            itemSize={TOKEN_ITEM_HEIGHT}
            className="hide-scrollbar"
            style={{
              height: LIST_VIEW_AREA_HEIGHT,
              overflowAnchor: 'none',
              outline: 'none',
            }}
            onKeyDown={(e) => {
              if (!ref.current) {
                return;
              }

              switch (e.code) {
                case 'ArrowUp': {
                  e.preventDefault();
                  let prevIndex = Math.max(focusedIndex - 1, 0);

                  if (areTokensGrouped && headerIndexes.includes(prevIndex)) {
                    prevIndex = prevIndex === 0 ? 1 : prevIndex - 1;
                  }

                  setFocusedIndex(prevIndex);
                  ref.current?.scrollToIndex(prevIndex, {
                    align: 'center',
                    smooth: true,
                  });

                  break;
                }

                case 'ArrowDown': {
                  e.preventDefault();
                  let nextIndex = Math.min(focusedIndex + 1, totalItems - 1);

                  if (areTokensGrouped && headerIndexes.includes(nextIndex)) {
                    nextIndex = nextIndex === 0 ? 1 : nextIndex + 1;
                  }

                  setFocusedIndex(nextIndex);
                  ref.current?.scrollToIndex(nextIndex, {
                    align: 'center',
                    smooth: true,
                  });

                  break;
                }

                case 'Enter': {
                  e.preventDefault();
                  const token = getTokenByTotalIndex(tokensList, focusedIndex);

                  if (token) {
                    onMsg({ type: 'on_select_token', token });
                  }

                  break;
                }

                default:
                  break;
              }
            }}>
            {tokensList.map(
              ({ label, count, tokens: tokensToDisplay }, groupIndex) => {
                const firstItemInGroupIndex = getFirstGroupItemTotalIndex(
                  tokensList,
                  groupIndex,
                );

                if (label !== undefined) {
                  if (!label) {
                    // must be rendered for calculations even if label is null
                    return <header key={groupIndex} />;
                  }

                  return (
                    <header
                      key={label}
                      className="pb-sw-lg pt-sw-sm flex flex-col">
                      <Hr />
                      <div className="flex items-center justify-between">
                        <span className="text-sw-label-sm pt-sw-xl text-sw-gray-100">{`${label} — ${count}`}</span>
                        <RefreshBalanceButton />
                      </div>
                    </header>
                  );
                }

                if (tokensToDisplay) {
                  return tokensToDisplay.map((token, tokenIndex) => {
                    const tokenBalanceKey = getTokenBalanceKey(token);

                    return (
                      <TokenItem
                        token={token}
                        variant={variant}
                        key={tokenBalanceKey}
                        showBalance={showBalances}
                        balance={mergedBalance[tokenBalanceKey]}
                        isFocused={
                          focusedIndex === firstItemInGroupIndex + tokenIndex
                        }
                        isNotSelectable={
                          chainIsNotSupported && !!ctx.walletAddress
                        }
                        onMsg={onMsg}
                      />
                    );
                  });
                }

                return null;
              },
            )}
          </VList>
        </div>
      );

    case 'NO_TOKENS':
    default:
      if (selectedChain === 'confidential') {
        return (
          <TokensListPlaceholder
            className="pt-sw-5xl pb-sw-5xl"
            subHeading={t(
              'tokens.list.noBalanceOnApp.subLabel',
              'Deposit funds to get started',
            )}
            heading={t(
              'tokens.list.noConfidentialBalance.label',
              'You have no balances on Confidential Intents',
            )}
          />
        );
      }

      // The "no balances on Near Intents" copy only makes sense for the Intents
      // view; any other chain filter gets a neutral empty state.
      return selectedChain === 'intents' ? (
        <TokensListPlaceholder
          className="pt-sw-5xl pb-sw-5xl"
          subHeading={t(
            'tokens.list.noBalanceOnApp.subLabel',
            'Deposit funds to get started',
          )}
          heading={t(
            'tokens.list.noBalanceOnApp.label',
            'You have no balances on Near Intents',
          )}
        />
      ) : (
        <TokensListPlaceholder
          className="pt-sw-5xl pb-sw-5xl"
          heading={t('tokens.list.noTokens.label', 'No tokens available')}
          subHeading={t(
            'tokens.list.noTokens.subLabel',
            'Try selecting a different network.',
          )}
        />
      );
  }
};

export const TokensList = (props: Props) =>
  props.selectedChain === 'confidential' ? (
    <ConfidentialAccessGate className="pt-sw-5xl pb-sw-5xl">
      <TokensListContent {...props} />
    </ConfidentialAccessGate>
  ) : (
    <TokensListContent {...props} />
  );
