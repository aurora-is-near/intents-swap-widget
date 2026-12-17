import { describe, expect, it, vi } from 'vitest';
import type {
  ActionResolution,
  IntentsConnectActionsApi,
  ResolveActionRequest,
  Step,
  StepContext,
} from '@aurora-is-near/intents-connect';

import { nativeEth, usdc, weth } from '@/tests/fakeMarkets';

import { createAaveV3Adapter } from '..';
import { parseActionPin } from '../../config/actionPins';
import {
  AAVE_REPAY_INTENT,
  AAVE_SUPPLY_INTENT,
  AAVE_WITHDRAW_INTENT,
  aaveRepayTitle,
  aaveSupplyTitle,
  aaveWithdrawTitle,
} from '../config/manageActions';
import type { ActionPin } from '../../config/actionPins';
import type { LendingMarket } from '../../types';
import type { AaveReadClient } from '../reserves';

/**
 * The Aave adapter's repay, withdraw and supply recipes: the hosted
 * `aave-v3-repay`, `aave-v3-withdraw` and `aave-v3-supply` actions, present
 * only while pinned. These pin what
 * Borrow asks each action for; the steps they resolve are the actions' own.
 */

const BASE_WETH = '0x4200000000000000000000000000000000000006';
const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const BASE_CBBTC = '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf';
const BASE_GHO = '0x6Bb7a212910682DCFdbd5BCBb3e28FB4E8da10Ee';
const INTERMEDIARY = '0x00000000000000000000000000000000000000aa';
const RECIPIENT = '0x00000000000000000000000000000000000000bb';
const SOL = 'nep141:sol.omft.near';
const USDC_ID =
  'nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near';

const REPAY: ActionPin = {
  id: 'aave-v3-repay',
  version: 1,
  sha256Hash: 'a'.repeat(64),
};

const WITHDRAW: ActionPin = {
  id: 'aave-v3-withdraw',
  version: 1,
  sha256Hash: 'b'.repeat(64),
};

const SUPPLY: ActionPin = {
  id: 'aave-v3-supply',
  version: 1,
  sha256Hash: 'd'.repeat(64),
};

const ETH_ID = 'nep141:base.omft.near';
const CBBTC_ID = 'nep141:cbbtc';

const BASE: LendingMarket = {
  id: 'aave-v3:base',
  provider: 'aave-v3',
  name: 'Aave',
  chain: 'base',
  chainId: 8453,
  chainLabel: 'Base',
};

const RESOLVED_STEPS: Step[] = [
  {
    to: '0x0000000000000000000000000000000000000001',
    functionSignature: 'resolved()',
    parameters: [],
    value: '0',
  },
];

type Inputs = Record<string, string>;

/** What the supply action answers, shaped as the server would for its flow. */
const supplyResolution = (version: number, given: Inputs): ActionResolution => {
  const collateralId = given.collateral === 'ETH' ? ETH_ID : CBBTC_ID;

  return {
    actionId: SUPPLY.id,
    version,
    executionChain: 'base',
    actionSha256Hash: SUPPLY.sha256Hash,
    execution: {
      version: '1.0',
      type: 'evm',
      ...(given.originAsset
        ? {
            quote: {
              originAsset: given.originAsset,
              destinationAsset: collateralId,
              amount: given.amount!,
              swapType: 'EXACT_INPUT' as const,
              slippageTolerance: 100,
            },
            outOperation: false,
          }
        : { destinationAsset: collateralId }),
      dry: false,
      metadata: {
        intent: AAVE_SUPPLY_INTENT,
        title: aaveSupplyTitle(
          { chainLabel: 'Base' },
          { label: given.collateral! },
        ),
      },
      steps: RESOLVED_STEPS,
    },
  };
};

/** What a hosted action answers, shaped as the server would for its flow. */
const resolutionFor = (
  actionId: string,
  { version, inputs }: ResolveActionRequest,
): ActionResolution => {
  const given = inputs as Inputs;

  if (actionId === SUPPLY.id) {
    return supplyResolution(version, given);
  }

  const repay = actionId === REPAY.id;
  const pin = repay ? REPAY : WITHDRAW;
  const metadata = repay
    ? {
        intent: AAVE_REPAY_INTENT,
        title: aaveRepayTitle({ chainLabel: 'Base' }, { label: 'USDC' }),
      }
    : {
        intent: AAVE_WITHDRAW_INTENT,
        title: aaveWithdrawTitle(
          { chainLabel: 'Base' },
          { label: given.collateral! },
        ),
      };

  const shape = (() => {
    if (!repay) {
      return {
        quote: {
          originAsset:
            given.collateral === 'ETH'
              ? 'nep141:base.omft.near'
              : 'nep141:cbbtc',
          destinationAsset: given.destinationAsset!,
          amount: given.amount!,
          swapType: 'EXACT_INPUT' as const,
          slippageTolerance: 100,
          recipient: given.recipient,
        },
        outOperation: true,
      };
    }

    return given.originAsset
      ? {
          quote: {
            originAsset: given.originAsset,
            destinationAsset: USDC_ID,
            amount: given.amount!,
            swapType: 'EXACT_OUTPUT' as const,
            slippageTolerance: 100,
          },
          outOperation: false,
        }
      : { destinationAsset: USDC_ID };
  })();

  return {
    actionId,
    version,
    executionChain: 'base',
    actionSha256Hash: pin.sha256Hash,
    execution: {
      version: '1.0',
      type: 'evm',
      ...shape,
      dry: false,
      metadata,
      steps: RESOLVED_STEPS,
    },
  };
};

const client: AaveReadClient = {
  getBlockNumber: vi.fn(async () => 101n),
  readContract: vi.fn(),
  multicall: vi.fn(),
};

const resolveAction = vi.fn<IntentsConnectActionsApi['resolveAction']>(
  async (actionId, request) => resolutionFor(actionId, request),
);

const create = (actions?: {
  repay?: ActionPin;
  withdraw?: ActionPin;
  supply?: ActionPin;
}) =>
  createAaveV3Adapter({
    api: { listSupportedTokens: vi.fn() },
    getClient: () => client,
    actionsApi: { resolveAction },
    actions,
  });

const adapter = create({ repay: REPAY, withdraw: WITHDRAW, supply: SUPPLY });

const ctx: StepContext = {
  intermediary: INTERMEDIARY,
  userAddress: RECIPIENT,
  amount: '{MIN_AMOUNT_OUT}',
};

const debt = usdc({ asset: BASE_USDC, assetId: USDC_ID });

const lastRequest = () => resolveAction.mock.calls.at(-1);

describe('Aave V3 manage capabilities', () => {
  it('leaves a recipe out while its action is not pinned', () => {
    const bare = create({});

    expect(bare.repayRecipe).toBeUndefined();
    expect(bare.withdrawRecipe).toBeUndefined();
    expect(bare.supplyRecipe).toBeUndefined();
    expect(bare.readUserPosition).toBeTypeOf('function');
  });

  it('reads a pin from `id@version#sha256`, and nothing else', () => {
    expect(parseActionPin(`aave-v3-repay@2#${'c'.repeat(64)}`)).toEqual({
      id: 'aave-v3-repay',
      version: 2,
      sha256Hash: 'c'.repeat(64),
    });
    expect(parseActionPin('aave-v3-repay@2')).toBeUndefined();
    expect(parseActionPin(undefined)).toBeUndefined();
  });
});

describe('Aave V3 repayRecipe', () => {
  it('asks the pinned action to repay the debt token with what arrives', async () => {
    const recipe = adapter.repayRecipe!({
      market: BASE,
      borrow: debt,
      flow: 'bridge-in',
    });

    expect(recipe).toMatchObject({
      id: 'aave-repay:aave-v3:base:USDC',
      intent: AAVE_REPAY_INTENT,
      title: 'Repay USDC on Aave Base',
      flow: 'bridge-in',
      destination: { chain: 'base', assetId: USDC_ID, tokenAddress: BASE_USDC },
    });

    await expect(
      recipe.buildSteps(ctx, { originAsset: SOL, amount: '1200000000' }),
    ).resolves.toEqual(RESOLVED_STEPS);

    expect(lastRequest()).toEqual([
      REPAY.id,
      {
        version: REPAY.version,
        expectedSha256Hash: REPAY.sha256Hash,
        inputs: {
          chain: 'base',
          debtAsset: 'USDC',
          originAsset: SOL,
          amount: '1200000000',
          swapType: 'EXACT_OUTPUT',
        },
      },
    ]);
  });

  it('repays what waits at the intermediary on steps-only', async () => {
    const recipe = adapter.repayRecipe!({
      market: BASE,
      borrow: debt,
      flow: 'steps-only',
    });

    await recipe.buildSteps({ ...ctx, amount: '990000' }, {});

    expect(lastRequest()?.[1].inputs).toEqual({
      chain: 'base',
      debtAsset: 'USDC',
      amount: '990000',
    });
  });

  it('refuses a bridge-in built without the placeholder or the quote inputs', async () => {
    const recipe = adapter.repayRecipe!({
      market: BASE,
      borrow: debt,
      flow: 'bridge-in',
    });

    await expect(
      recipe.buildSteps(
        { ...ctx, amount: '1' },
        { originAsset: SOL, amount: '1' },
      ),
    ).rejects.toThrow(/placeholder fee strategy/);
    await expect(recipe.buildSteps(ctx, {})).rejects.toThrow(
      /params.originAsset and params.amount/,
    );
  });

  it('throws for a debt token the action does not cover', () => {
    expect(() =>
      adapter.repayRecipe!({
        market: BASE,
        borrow: usdc({ asset: BASE_GHO, symbol: 'GHO' }),
        flow: 'bridge-in',
      }),
    ).toThrow(/repay action does not cover GHO/);
  });
});

describe('Aave V3 withdrawRecipe', () => {
  it('withdraws native collateral as the gas token and pays it out', async () => {
    const recipe = adapter.withdrawRecipe!({
      market: BASE,
      collateral: nativeEth({
        asset: BASE_WETH,
        assetId: 'nep141:base.omft.near',
      }),
    });

    expect(recipe).toMatchObject({
      id: 'aave-withdraw:aave-v3:base:ETH',
      intent: AAVE_WITHDRAW_INTENT,
      title: 'Withdraw ETH from Aave Base',
      flow: 'out-operation',
      destination: {
        chain: 'base',
        assetId: 'nep141:base.omft.near',
        tokenAddress: undefined,
      },
    });

    await recipe.buildSteps(
      { ...ctx, amount: '250000000000000000' },
      { recipient: RECIPIENT, destinationAsset: 'nep141:base.omft.near' },
    );

    expect(lastRequest()?.[1].inputs).toEqual({
      chain: 'base',
      collateral: 'ETH',
      amount: '250000000000000000',
      destinationAsset: 'nep141:base.omft.near',
      recipient: RECIPIENT,
      payoutStep: false,
    });
  });

  it('withdraws an ERC-20 collateral as itself', () => {
    const recipe = adapter.withdrawRecipe!({
      market: BASE,
      collateral: weth({
        asset: BASE_CBBTC,
        symbol: 'cbBTC',
        assetId: 'nep141:cbbtc',
      }),
    });

    expect(recipe.destination).toEqual({
      chain: 'base',
      assetId: 'nep141:cbbtc',
      tokenAddress: BASE_CBBTC,
    });
  });

  it('throws for a collateral the action does not cover', () => {
    expect(() =>
      adapter.withdrawRecipe!({
        market: BASE,
        collateral: weth({ asset: BASE_GHO, symbol: 'GHO' }),
      }),
    ).toThrow(/withdraw action does not cover GHO/);
  });
});

describe('Aave V3 supplyRecipe', () => {
  const eth = nativeEth({ asset: BASE_WETH, assetId: ETH_ID });

  it('asks the pinned action to supply what arrives as native collateral', async () => {
    const recipe = adapter.supplyRecipe!({
      market: BASE,
      collateral: eth,
      flow: 'bridge-in',
    });

    expect(recipe).toMatchObject({
      id: 'aave-supply:aave-v3:base:ETH',
      intent: AAVE_SUPPLY_INTENT,
      title: 'Add ETH collateral on Aave Base',
      flow: 'bridge-in',
      destination: { chain: 'base', assetId: ETH_ID, tokenAddress: undefined },
    });

    await expect(
      recipe.buildSteps(ctx, { originAsset: SOL, amount: '5000000000' }),
    ).resolves.toEqual(RESOLVED_STEPS);

    expect(lastRequest()).toEqual([
      SUPPLY.id,
      {
        version: SUPPLY.version,
        expectedSha256Hash: SUPPLY.sha256Hash,
        inputs: {
          chain: 'base',
          collateral: 'ETH',
          originAsset: SOL,
          amount: '5000000000',
          swapType: 'EXACT_INPUT',
        },
      },
    ]);
  });

  it('supplies an ERC-20 collateral as itself, and what waits on steps-only', async () => {
    const recipe = adapter.supplyRecipe!({
      market: BASE,
      collateral: weth({
        asset: BASE_CBBTC,
        symbol: 'cbBTC',
        assetId: CBBTC_ID,
      }),
      flow: 'steps-only',
    });

    expect(recipe.destination).toEqual({
      chain: 'base',
      assetId: CBBTC_ID,
      tokenAddress: BASE_CBBTC,
    });

    await recipe.buildSteps({ ...ctx, amount: '1000' }, {});

    expect(lastRequest()?.[1].inputs).toEqual({
      chain: 'base',
      collateral: 'cbBTC',
      amount: '1000',
    });
  });

  it('refuses a bridge-in built without the placeholder or the quote inputs', async () => {
    const recipe = adapter.supplyRecipe!({
      market: BASE,
      collateral: eth,
      flow: 'bridge-in',
    });

    await expect(
      recipe.buildSteps(
        { ...ctx, amount: '1' },
        { originAsset: SOL, amount: '1' },
      ),
    ).rejects.toThrow(/placeholder fee strategy/);
    await expect(recipe.buildSteps(ctx, {})).rejects.toThrow(
      /params.originAsset and params.amount/,
    );
  });

  it('throws for a collateral the action does not cover', () => {
    expect(() =>
      adapter.supplyRecipe!({
        market: BASE,
        collateral: weth({ asset: BASE_GHO, symbol: 'GHO' }),
        flow: 'bridge-in',
      }),
    ).toThrow(/supply action does not cover GHO/);
  });
});

describe('Aave V3 readUserPosition', () => {
  it('reads supplied and variable debt per reserve at head − 1', async () => {
    vi.mocked(client.multicall).mockResolvedValueOnce([
      [250n, 0n, 0n, 0n, 0n, 0n, 0n, 0, true],
      [0n, 0n, 1_200_000_123n, 0n, 0n, 0n, 0n, 0, false],
    ]);

    await expect(
      adapter.readUserPosition!(BASE, INTERMEDIARY, [BASE_WETH, BASE_USDC]),
    ).resolves.toEqual({
      blockNumber: 100n,
      reserves: [
        { asset: BASE_WETH, supplied: 250n, variableDebt: 0n },
        { asset: BASE_USDC, supplied: 0n, variableDebt: 1_200_000_123n },
      ],
    });

    expect(client.multicall).toHaveBeenCalledWith(
      expect.objectContaining({ blockNumber: 100n, allowFailure: false }),
    );
  });

  it('throws on a missing value, naming the reserve', async () => {
    vi.mocked(client.multicall).mockResolvedValueOnce([[250n]]);

    await expect(
      adapter.readUserPosition!(BASE, INTERMEDIARY, [BASE_WETH]),
    ).rejects.toThrow(/missing currentVariableDebt .* for reserve 0x4200/);
  });
});
