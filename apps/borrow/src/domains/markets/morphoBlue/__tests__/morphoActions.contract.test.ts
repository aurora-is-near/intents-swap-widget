import { describe, expect, it } from 'vitest';
import { createIntentsConnectActionsApi } from '@aurora-is-near/intents-connect';
import type { ActionResolution } from '@aurora-is-near/intents-connect';

import {
  MORPHO_BORROW_ACTION,
  MORPHO_REPAY_ACTION,
  MORPHO_SUPPLY_ACTION,
  MORPHO_WITHDRAW_ACTION,
} from '../config/actions';
import { MORPHO_BLUE_MARKETS } from '../config/registry';
import golden from './morphoActions.golden.json';
import type { ActionPin } from '../../config/actionPins';

/**
 * The contract between Borrow and the hosted `morpho-blue-*` actions, live
 * (`BORROW_ACTIONS_LIVE=1`, against `INTENTS_CONNECT_ACTIONS_API_URL`,
 * default the demo deployment):
 * - the catalog serves each pinned action at its hash, on the registry's
 *   chains;
 * - each script's `MARKETS` table is the registry's: the Morpho singleton,
 *   the tokens (address, decimals, native, 1Click asset id) and, per pair,
 *   the market id, oracle, rate model and LLTV the app reads;
 * - every recorded input in `morphoActions.golden.json` still resolves to the
 *   recorded execution. Re-record it when a pin moves.
 *
 * Offline, `index.test.ts` checks the recipes against those recordings.
 */

type ScriptToken = {
  label: string;
  address: string;
  decimals: number;
  native: boolean;
  assetId: string;
};

type ScriptMarket = {
  chainLabel: string;
  morpho: string;
  borrow: Record<string, ScriptToken>;
  collateral: Record<string, ScriptToken>;
  markets: Record<
    string,
    { id: string; oracle: string; irm: string; lltv: string }
  >;
};

type GoldenEntry = {
  key: string;
  inputs: Record<string, unknown>;
  resolution: ActionResolution;
};

const ENTRIES = golden as GoldenEntry[];

const ACTIONS_API_URL =
  process.env.INTENTS_CONNECT_ACTIONS_API_URL ??
  'https://intents-connect-actions-demo.aurora.dev';

const PINS: ActionPin[] = [
  MORPHO_BORROW_ACTION,
  MORPHO_REPAY_ACTION,
  MORPHO_WITHDRAW_ACTION,
  MORPHO_SUPPLY_ACTION,
];

/** The script's `MARKETS` literal as JSON (double quotes, no comments). */
const marketsOf = (script: string): Record<string, ScriptMarket> => {
  const literal = /^MARKETS = (\{\n[\s\S]*?\n\})\n/m.exec(script)?.[1];

  if (literal === undefined) {
    throw new Error('the served script has no top-level MARKETS = {...}');
  }

  return JSON.parse(
    literal
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/,(\s*[}\]])/g, '$1'),
  );
};

const tokenOf = ({
  label,
  address,
  decimals,
  native,
  assetId,
}: ScriptToken | (typeof MORPHO_BLUE_MARKETS)[number]['loan']) => ({
  label,
  address: address.toLowerCase(),
  decimals,
  native,
  assetId,
});

/** The registry as the scripts' tables lay it out, by chain. */
const registryTables = () => {
  const tables: Record<string, unknown> = {};

  MORPHO_BLUE_MARKETS.forEach((market) => {
    const table = (tables[market.chain] ??= {
      chainLabel: market.chainLabel,
      morpho: market.morpho.toLowerCase(),
      borrow: {},
      collateral: {},
      markets: {},
    }) as {
      borrow: Record<string, unknown>;
      collateral: Record<string, unknown>;
      markets: Record<string, unknown>;
    };

    table.borrow[market.loan.input] = tokenOf(market.loan);
    table.collateral[market.collateral.input] = tokenOf(market.collateral);
    table.markets[`${market.collateral.input}/${market.loan.input}`] = {
      id: market.id.toLowerCase(),
      oracle: market.oracle.toLowerCase(),
      irm: market.irm.toLowerCase(),
      lltv: market.lltv.toString(),
    };
  });

  return tables;
};

/** A served table in the registry's layout, addresses in lower case. */
const servedTables = (markets: Record<string, ScriptMarket>) =>
  Object.fromEntries(
    Object.entries(markets).map(([chain, market]) => [
      chain,
      {
        chainLabel: market.chainLabel,
        morpho: market.morpho.toLowerCase(),
        borrow: Object.fromEntries(
          Object.entries(market.borrow).map(([key, token]) => [
            key,
            tokenOf(token),
          ]),
        ),
        collateral: Object.fromEntries(
          Object.entries(market.collateral).map(([key, token]) => [
            key,
            tokenOf(token),
          ]),
        ),
        markets: Object.fromEntries(
          Object.entries(market.markets).map(([pair, entry]) => [
            pair,
            {
              id: entry.id.toLowerCase(),
              oracle: entry.oracle.toLowerCase(),
              irm: entry.irm.toLowerCase(),
              lltv: entry.lltv,
            },
          ]),
        ),
      },
    ]),
  );

describe.skipIf(!process.env.BORROW_ACTIONS_LIVE)(
  'the hosted Morpho Blue actions contract (live)',
  () => {
    const api = createIntentsConnectActionsApi({ baseUrl: ACTIONS_API_URL });
    const chains = [...new Set(MORPHO_BLUE_MARKETS.map(({ chain }) => chain))];

    it.each(PINS.map((pin) => [pin.id, pin] as const))(
      '%s is served at the pinned hash, with the registry’s markets',
      async (_, pin) => {
        const served = (await api.listActions()).find(
          ({ id, version }) => id === pin.id && version === pin.version,
        );

        expect(served?.sha256Hash).toBe(pin.sha256Hash);
        expect(served?.supportedChains).toEqual(chains);
        expect(servedTables(marketsOf(served?.script ?? ''))).toEqual(
          registryTables(),
        );
      },
    );

    it.each(ENTRIES.map((entry) => [entry.key, entry] as const))(
      '%s: still resolves to the recorded execution',
      async (_, { inputs, resolution }) => {
        await expect(
          api.resolveAction(resolution.actionId, {
            version: resolution.version,
            expectedSha256Hash: resolution.actionSha256Hash,
            inputs,
          }),
        ).resolves.toEqual(resolution);
      },
    );
  },
);
