import { cn } from '@/utils';
import { TOKENS_DATA } from '@/constants/tokens';
import {
  ASSET_ICONS,
  CHAIN_ICONS,
  CONFIDENTIAL_INTENTS_ICON,
  UNKNOWN_ICON,
} from '@/icons';
import type { Token } from '@/types/token';
import { Icon } from './Icon';

type TokenItemProps = {
  token: Token;
  className?: string;
  size?: 'md' | 'lg';
  hideChainIcon?: boolean;
};

const BORDER_RADIUS = 4;

export const TokenIcon = ({
  token,
  className,
  size = 'md',
  hideChainIcon,
}: TokenItemProps) => {
  // A confidential token is badged with Confidential Intents in place of a
  // chain, so it can't be mistaken for its NEAR Intents counterpart.
  const showChainIcon =
    (!token.isIntent || !!token.isConfidential) && !hideChainIcon;

  const tokenSymbolLowerCase = token.symbol.toLowerCase();
  const chainIcon = token.isConfidential
    ? CONFIDENTIAL_INTENTS_ICON
    : (CHAIN_ICONS[token.blockchain] ?? UNKNOWN_ICON);

  const tokenIcon =
    ASSET_ICONS[tokenSymbolLowerCase] ??
    TOKENS_DATA[tokenSymbolLowerCase]?.icon;

  return (
    <div className="relative flex items-center">
      <Icon
        icon={tokenIcon}
        label={token.name}
        size={size === 'md' ? 28 : 40}
      />
      {showChainIcon && (
        <div
          className={cn(
            'absolute right-[-4px] h-[16px] w-[16px] flex items-center justify-center overflow-hidden border-2 border-sw-gray-800',
            size === 'md' ? 'top-[19px]' : 'top-[27px]',
            className,
          )}
          style={{ borderRadius: BORDER_RADIUS }}>
          <Icon
            size={16}
            radius={BORDER_RADIUS}
            icon={chainIcon}
            label={
              token.isConfidential ? 'Confidential Intents' : token.chainName
            }
          />
        </div>
      )}
    </div>
  );
};
