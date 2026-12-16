import { cn } from '@/utils/cn';
import { useConfig } from '@/config';
import { useUnsafeSnapshot } from '@/machine/snap';
import { TokenIcon } from '@/components/TokenIcon';
import { TinyNumber } from '@/components/TinyNumber';
import { useBalancesUpdate } from '@/context/BalancesUpdateContext';
import { getTokenBalanceKey } from '@/utils/intents/getTokenBalanceKey';
import { getUsdDisplayBalance } from '@/utils/formatters/getUsdDisplayBalance';
import type { Token, TokenBalance } from '@/types/token';
import { ImmediatePrice } from './ImmediatePrice';
import { useSupportedChains } from '../../hooks/useSupportedChains';

type Msg = { type: 'on_select_token'; token: Token };

type Props = {
  token: Token;
  balance: TokenBalance;
  showBalance?: boolean;
  variant: 'source' | 'target';
  isNotSelectable?: boolean;
  isFocused?: boolean;
  className?: string;
  onMsg: (msg: Msg) => void;
};

export const TokenItem = ({
  token,
  balance,
  variant,
  showBalance = true,
  isNotSelectable,
  isFocused,
  className,
  onMsg,
}: Props) => {
  const { ctx } = useUnsafeSnapshot();
  const { showConversionPreview } = useConfig();

  const displayUsdBalance = getUsdDisplayBalance(balance, token);
  const { supportedChains } = useSupportedChains();
  const { pendingBalances } = useBalancesUpdate();

  const isTokenSupported =
    supportedChains.includes(token.blockchain) || token.isIntent;

  const hasBalance = balance !== '0' && balance !== 0 && balance !== undefined;

  return (
    <li className="list-none group">
      <div
        className={cn(
          'gap-sw-lg p-sw-lg flex justify-between rounded-sw-md transition-colors',
          {
            'cursor-not-allowed': isNotSelectable,
            'cursor-pointer hover:bg-sw-gray-800': !isNotSelectable,
            'bg-sw-gray-800': isFocused && !isNotSelectable,
          },
          className,
        )}
        onClick={() =>
          !isNotSelectable && onMsg({ type: 'on_select_token', token })
        }>
        <TokenIcon
          token={token}
          className={cn('group-hover:border-sw-gray-800 transition-colors', {
            'border-sw-gray-800': isFocused,
            'border-sw-gray-900': !isFocused,
          })}
        />

        <div className="gap-sw-xs mr-auto flex min-w-[0px] flex-col">
          <div className="flex min-w-[0px] items-center gap-sw-sm">
            <span className="text-sw-label-md text-sw-gray-50 truncate">
              {token.name}
            </span>
            {showConversionPreview && (
              <ImmediatePrice
                currentToken={token}
                variant={variant}
                className="hidden group-hover:block"
              />
            )}
          </div>
          {token.isIntent ? (
            <div className="flex min-w-[0px] items-center gap-sw-xs">
              <span className="text-sw-label-md text-sw-gray-300 shrink-0">
                {token.symbol}
              </span>{' '}
              <span className="text-sw-label-sm text-sw-gray-300 min-w-[0px] truncate">{`on ${token.isConfidential ? 'Confidential Intents' : 'Near Intents'} ${token.chainName.toLowerCase() !== 'near' && hasBalance ? `(${token.chainName})` : ''}`}</span>
            </div>
          ) : (
            <div className="flex min-w-[0px] items-center gap-sw-xs">
              <span className="text-sw-label-md text-sw-gray-300 shrink-0">
                {token.symbol}
              </span>{' '}
              <span className="text-sw-label-sm text-sw-gray-300 min-w-[0px] truncate">{`on ${token.chainName}`}</span>
            </div>
          )}
        </div>

        {isTokenSupported && !!ctx.walletAddress && showBalance && (
          <div className="gap-sw-xs flex flex-col items-end">
            {balance === undefined && !token.isIntent ? (
              <span className="h-[16px] w-[60px] animate-pulse rounded-full bg-sw-gray-700" />
            ) : (
              <span
                className={cn('h-[16px] text-sw-label-md text-sw-gray-50', {
                  'animate-pulse': Object.keys(pendingBalances).includes(
                    getTokenBalanceKey(token),
                  ),
                })}>
                {hasBalance && (
                  <TinyNumber
                    decimals={token.decimals}
                    value={balance === undefined ? '0' : `${balance}`}
                  />
                )}
              </span>
            )}
            {hasBalance && (
              <span className="text-sw-label-sm text-sw-gray-300">
                {displayUsdBalance}
              </span>
            )}
          </div>
        )}
      </div>
    </li>
  );
};
