import arbIcon from '@/assets/icons/arb.svg';
import avaxIcon from '@/assets/icons/avax.svg';
import baseIcon from '@/assets/icons/base.svg';
import bscIcon from '@/assets/icons/bsc.svg';
import btcIcon from '@/assets/icons/btc.svg';
import ethIcon from '@/assets/icons/eth.svg';
import gnosisIcon from '@/assets/icons/gnosis.svg';
import nearIcon from '@/assets/icons/near.svg';
import opIcon from '@/assets/icons/op.svg';
import polIcon from '@/assets/icons/pol.svg';
import solIcon from '@/assets/icons/sol.svg';
import stellarIcon from '@/assets/icons/stellar.svg';

/** "All chains" (line 1165). */
export const ALL_CHAINS_COLOR = '#8A928C';

/**
 * Chain names, dots and icons by 1Click slug: the artboard's `CH`
 * (Web-Borrow.dc.html line 1099) for the four it draws, and Polygon's brand
 * colour for its Aave market; other chains get their slug's name and the
 * "All chains" grey. Icons are the swap widget's (`src/assets/icons`).
 */
const CHAINS: Record<string, { name: string; color: string; icon?: string }> = {
  eth: { name: 'Ethereum', color: '#5B74D6', icon: ethIcon },
  base: { name: 'Base', color: '#2E6BFF', icon: baseIcon },
  arb: { name: 'Arbitrum', color: '#1F8FD6', icon: arbIcon },
  op: { name: 'Optimism', color: '#D9341F', icon: opIcon },
  pol: { name: 'Polygon', color: '#8247E5', icon: polIcon },
  avax: { name: 'Avalanche', color: ALL_CHAINS_COLOR, icon: avaxIcon },
  bsc: { name: 'BNB Chain', color: ALL_CHAINS_COLOR, icon: bscIcon },
  gnosis: { name: 'Gnosis', color: ALL_CHAINS_COLOR, icon: gnosisIcon },
  btc: { name: 'Bitcoin', color: ALL_CHAINS_COLOR, icon: btcIcon },
  sol: { name: 'Solana', color: ALL_CHAINS_COLOR, icon: solIcon },
  near: { name: 'NEAR', color: ALL_CHAINS_COLOR, icon: nearIcon },
  stellar: { name: 'Stellar', color: ALL_CHAINS_COLOR, icon: stellarIcon },
};

/** A chain's name, dot colour and icon (if any) by its 1Click slug. */
export const chainOf = (
  slug: string,
): { name: string; color: string; icon?: string } =>
  CHAINS[slug] ?? {
    name: slug.charAt(0).toUpperCase() + slug.slice(1),
    color: ALL_CHAINS_COLOR,
  };
