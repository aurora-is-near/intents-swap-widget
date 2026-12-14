/* eslint-disable import/extensions */
import { ReactElement, SVGAttributes } from 'react';
import type { Chains } from '@/types/chain';
import AbgIcon from './abg.svg';
import AdaIcon from './ada.svg';
import { AdiIcon } from './AdiIcon';
import ArbIcon from './arb.svg';
import { AsterIcon } from './AsterIcon';
import AuroraIcon from './aurora.svg';
import AvaxIcon from './avax.svg';
import BaseIcon from './base.svg';
import BeraIcon from './bera.svg';
import BnbIcon from './bnb.svg';
import BscIcon from './bsc.svg';
import BtcIcon from './btc.svg';
import CardanoIcon from './cardano.svg';
import DaiIcon from './dai.svg';
import DogeIcon from './doge.svg';
import EthIcon from './eth.svg';
import FraxIcon from './frax.svg';
import GnearIcon from './gnear.svg';
import GnosisIcon from './gnosis.svg';
import ItlxIcon from './itlx.svg';
import JamboIcon from './jambo.svg';
import KncIcon from './knc.svg';
import LoudIcon from './loud.svg';
import LtcIcon from './ltc.svg';
import MonIcon from './mon.svg';
import MpdaoIcon from './mpdao.svg';
import NearIcon from './near.svg';
import NoearIcon from './noear.svg';
import { NproIcon } from './NproIcon';
import OkbIcon from './okb.svg';
import OpIcon from './op.svg';
import PolIcon from './pol.svg';
import PublicIcon from './public.svg';
import PurgeIcon from './purge.svg';
import RheaIcon from './rhea.svg';
import { SolIcon } from './SolIcon';
import SuiIcon from './sui.svg';
import TonIcon from './ton.svg';
import TronIcon from './tron.svg';
import UnknownIcon from './unknown.svg';
import Usd1Icon from './usd1.svg';
import UsadIcon from './usad.svg';
import UsdcIcon from './usdc.svg';
import UsdfIcon from './usdf.svg';
import UsdtIcon from './usdt.svg';
import WbtcIcon from './wbtc.svg';
import WifIcon from './wif.svg';
import XbtcIcon from './xbtc.svg';
import XdaiIcon from './xdai.svg';
import XrpIcon from './xrp.svg';
import ZecIcon from './zec.svg';
import QtcIcon from './qtc.svg';
import StellarIcon from './stellar.svg';
import AleoIcon from './aleo.svg';
import BchIcon from './bch.svg';
import DashIcon from './dash.svg';
import PlasmaIcon from './plasma.svg';
import ScrollIcon from './scroll.svg';
import { StarknetIcon } from './StarknetIcon';
import XlayerIcon from './xlayer.svg';
import HypercoreIcon from './hypercore.svg';
import HoodIcon from './hood.svg';
import NearIntentsIcon from './intents.svg';
import { ConfidentialIntentsIcon } from './ConfidentialIntentsIcon';

export { MaskPrivacy } from './MaskPrivacy';
export type { MaskPrivacyProps } from './MaskPrivacy';

export const UNKNOWN_ICON: React.ReactElement = <UnknownIcon />;
export const NEAR_INTENTS_ICON: React.ReactElement = <NearIntentsIcon />;
export const CONFIDENTIAL_INTENTS_ICON: React.ReactElement = (
  <ConfidentialIntentsIcon />
);

export const CHAIN_ICONS: Record<
  Chains,
  ReactElement<SVGAttributes<SVGElement>>
> = {
  arb: <ArbIcon />,
  avax: <AvaxIcon />,
  base: <BaseIcon />,
  bera: <BeraIcon />,
  bsc: <BscIcon />,
  btc: <BtcIcon />,
  eth: <EthIcon />,
  gnosis: <GnosisIcon />,
  op: <OpIcon />,
  pol: <PolIcon />,
  sol: <SolIcon />,
  sui: <SuiIcon />,
  ton: <TonIcon />,
  tron: <TronIcon />,
  xrp: <XrpIcon />,
  zec: <ZecIcon />,
  doge: <DogeIcon />,
  near: <NearIcon />,
  ltc: <LtcIcon />,
  cardano: <CardanoIcon />,
  stellar: <StellarIcon />,
  monad: <MonIcon />,
  adi: <AdiIcon />,
  aleo: <AleoIcon />,
  bch: <BchIcon />,
  dash: <DashIcon />,
  plasma: <PlasmaIcon />,
  scroll: <ScrollIcon />,
  starknet: <StarknetIcon />,
  xlayer: <XlayerIcon />,
  hood: <HoodIcon />,
  aurora: <AuroraIcon />,
  hypercore: <HypercoreIcon />,
  qtc: <QtcIcon />,
};

export const ASSET_ICONS: Record<string, React.ReactElement> = {
  abg: <AbgIcon />,
  ada: <AdaIcon />,
  adi: <AdiIcon />,
  arb: <ArbIcon />,
  aster: <AsterIcon />,
  avax: <AvaxIcon />,
  base: <BaseIcon />,
  bera: <BeraIcon />,
  bnb: <BnbIcon />,
  bsc: <BscIcon />,
  btc: <BtcIcon />,
  cardano: <CardanoIcon />,
  dai: <DaiIcon />,
  doge: <DogeIcon />,
  eth: <EthIcon />,
  frax: <FraxIcon />,
  qtc: <QtcIcon />,
  gnear: <GnearIcon />,
  gnosis: <GnosisIcon />,
  itlx: <ItlxIcon />,
  jambo: <JamboIcon />,
  knc: <KncIcon />,
  loud: <LoudIcon />,
  ltc: <LtcIcon />,
  mon: <MonIcon />,
  mpdao: <MpdaoIcon />,
  near: <NearIcon />,
  noear: <NoearIcon />,
  npro: <NproIcon />,
  okb: <OkbIcon />,
  op: <OpIcon />,
  pol: <PolIcon />,
  public: <PublicIcon />,
  purge: <PurgeIcon />,
  rhea: <RheaIcon />,
  sol: <SolIcon />,
  sui: <SuiIcon />,
  ton: <TonIcon />,
  tron: <TronIcon />,
  usad: <UsadIcon />,
  usd1: <Usd1Icon />,
  usdc: <UsdcIcon />,
  usdcx: <UsdcIcon />,
  usdf: <UsdfIcon />,
  usdt: <UsdtIcon />,
  unknown: <UnknownIcon />,
  wbtc: <WbtcIcon />,
  wif: <WifIcon />,
  xbtc: <XbtcIcon />,
  xdai: <XdaiIcon />,
  xrp: <XrpIcon />,
  zec: <ZecIcon />,
  xlm: <StellarIcon />,
  aleo: <AleoIcon />,
  bch: <BchIcon />,
  dash: <DashIcon />,
  strk: <StarknetIcon />,
  xpl: <PlasmaIcon />,
};
