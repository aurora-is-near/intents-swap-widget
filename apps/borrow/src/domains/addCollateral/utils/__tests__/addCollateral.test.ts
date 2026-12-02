import { describe, expect, it, vi } from 'vitest';
import { IntentsApiError } from '@aurora-is-near/intents-connect';
import type { ExecutionPlan, Recipe } from '@aurora-is-near/intents-connect';

import { dryExecution, dryPreview } from '@/tests/executionFixtures';
import { FAKE_BASE, weth } from '@/tests/fakeMarkets';
import { fakeLoan, INTERMEDIARY } from '@/tests/fakePositions';
import { ManageError } from '@/domains/manage/utils/manageError';
import type { FundingAsset } from '@/domains/wallet/types';

import {
  addCollateralCta,
  collateralUsdOf,
  projectedRiskAfterAdd,
} from '../../model/addCollateralForm';
import {
  addCollateralRecoveryAction,
  classifyAddCollateralError,
} from '../classifyAddCollateralError';
import { buildSupplyPlan } from '../plan';
import { quoteAddCollateral } from '../quote';
import type { AddCollateralInput } from '../quote';
import type { SupplyParams } from '../recipe';

const USDC_BASE: FundingAsset = {
  assetId: 'nep141:usdc',
  symbol: 'USDC',
  chain: 'base',
  decimals: 6,
  contractAddress: '0x0000000000000000000000000000000000000002',
  amount: 5_000_000_000n,
};

const ETH_BASE: FundingAsset = {
  assetId: 'nep141:base.omft.near',
  symbol: 'ETH',
  chain: 'base',
  decimals: 18,
  amount: 10n ** 18n,
};

const WETH_BASE: FundingAsset = {
  assetId: 'nep141:weth',
  symbol: 'WETH',
  chain: 'base',
  decimals: 18,
  contractAddress: '0x0000000000000000000000000000000000000001',
  amount: 2n * 10n ** 18n,
};

const recipe = {
  id: 'supply',
  flow: 'bridge-in',
} as unknown as Recipe<SupplyParams>;

const supplyRecipe = vi.fn(() => recipe);

const input = (
  overrides: Partial<AddCollateralInput> = {},
): AddCollateralInput => ({
  adapter: { supplyRecipe },
  market: FAKE_BASE,
  collateral: weth(),
  // 1 WETH ($3,000) against 1,200 USDC.
  position: fakeLoan(),
  origin: USDC_BASE,
  amount: 3_000_000_000n,
  fundingRows: undefined,
  ...overrides,
});

/** A preview that echoes the plan, with the quote and fee given. */
const previewing = ({
  minAmountOut = '990000000000000000',
  fee = '10000000000000000',
  amountInUsd,
}: {
  minAmountOut?: string;
  fee?: string | null;
  amountInUsd?: string;
} = {}) =>
  vi.fn(async (plan: ExecutionPlan<SupplyParams>) => {
    const execution = dryExecution(
      { amountIn: plan.quote.amount, minAmountOut },
      { networkFee: fee ?? undefined },
    );

    return dryPreview(plan, {
      ...execution,
      quote: { ...execution.quote, ...(amountInUsd && { amountInUsd }) },
    });
  });

describe('buildSupplyPlan', () => {
  it('bridges the paid amount into the collateral, EXACT_INPUT', () => {
    const plan = buildSupplyPlan({
      adapter: { supplyRecipe },
      market: FAKE_BASE,
      collateral: weth(),
      origin: USDC_BASE,
      amount: 3_000_000_000n,
    });

    expect(supplyRecipe).toHaveBeenLastCalledWith({
      market: FAKE_BASE,
      collateral: weth(),
      flow: 'bridge-in',
    });
    expect(plan).toMatchObject({
      params: { originAsset: 'nep141:usdc', amount: '3000000000' },
      quote: {
        originAsset: 'nep141:usdc',
        destinationAsset: 'nep141:weth',
        amount: '3000000000',
        swapType: 'EXACT_INPUT',
        slippageTolerance: 100,
      },
      originChain: 'base',
      originToken: {
        contractAddress: USDC_BASE.contractAddress,
        decimals: 6,
      },
      depositViaWallet: true,
    });
  });

  it('throws when the adapter cannot add collateral', () => {
    expect(() =>
      buildSupplyPlan({
        adapter: {},
        market: FAKE_BASE,
        collateral: weth(),
        origin: USDC_BASE,
        amount: 1n,
      }),
    ).toThrow(/adding collateral is not available/);
  });
});

describe('quoteAddCollateral', () => {
  it('dry-runs once and figures the loan against the minimum added', async () => {
    const preview = previewing({ amountInUsd: '3000' });
    const { figures } = await quoteAddCollateral(input(), preview);

    expect(preview).toHaveBeenCalledTimes(1);
    expect(figures).toMatchObject({
      pay: { amount: 3_000_000_000n, symbol: 'USDC', usd: 3000 },
      // 0.99 less 0.5%, and 20% of the 0.01 fee.
      added: { amount: 983_050_000_000_000_000n, decimals: 18, symbol: 'WETH' },
      conversion: true,
    });
    // $3,000 + 0.98305 × $3,000 of collateral against $1,200.
    expect(figures.added.usd).toBeCloseTo(2949.15);
    expect(figures.ltv).toBeCloseTo(1200 / 5949.15);
    expect(figures.health).toBeCloseTo(0.83 / (1200 / 5949.15));
  });

  it('refuses a real execution that adds less than promised', async () => {
    const { preview, figures } = await quoteAddCollateral(
      input(),
      previewing(),
    );

    const validate = (minAmountOut: bigint, networkFee?: string) => () =>
      preview.plan.validateExecution?.(
        dryExecution({ minAmountOut: minAmountOut.toString() }, { networkFee }),
      );

    expect(validate(figures.added.amount, '1')).not.toThrow();
    expect(validate(figures.added.amount - 1n, '1')).toThrow(ManageError);
    expect(validate(figures.added.amount)).toThrow(ManageError);
  });

  it('marks no conversion when paying with the collateral itself', async () => {
    const { figures } = await quoteAddCollateral(
      input({ origin: WETH_BASE, amount: 10n ** 18n }),
      previewing(),
    );

    expect(figures.conversion).toBe(false);
  });

  it('refuses more than the wallet holds, before any dry run', async () => {
    const preview = previewing();

    await expect(
      quoteAddCollateral(input({ amount: 6_000_000_000n }), preview),
    ).rejects.toMatchObject({ reason: 'insufficient' });
    expect(preview).not.toHaveBeenCalled();
  });

  it('refuses paying the gas token without gas left for the deposit', async () => {
    await expect(
      quoteAddCollateral(
        input({
          origin: ETH_BASE,
          amount: ETH_BASE.amount,
          fundingRows: [ETH_BASE],
        }),
        previewing(),
      ),
    ).rejects.toMatchObject({ reason: 'noGas' });
  });

  it('refuses a dry run with no fee', async () => {
    await expect(
      quoteAddCollateral(input(), previewing({ fee: null })),
    ).rejects.toMatchObject({ reason: 'feeNotEstimated' });
  });

  it('refuses a dry run run as another intermediary', async () => {
    await expect(
      quoteAddCollateral(
        input({
          position: fakeLoan({
            owner: '0x00000000000000000000000000000000000000dd',
          }),
        }),
        previewing(),
      ),
    ).rejects.toMatchObject({ reason: 'ownerMismatch' });
    expect(INTERMEDIARY).toBe(dryExecution().details.intermediaryAddress);
  });
});

describe('addCollateralForm', () => {
  it('projects LTV and health with more collateral', () => {
    const risk = projectedRiskAfterAdd(fakeLoan(), 1000);

    expect(risk.ltv).toBeCloseTo(0.3);
    expect(risk.health).toBeCloseTo(0.83 / 0.3);
    expect(projectedRiskAfterAdd(fakeLoan({ debtUsd: 0 }), 1000)).toEqual({
      ltv: null,
      health: null,
    });
  });

  it('projects nothing when what is added has no price', () => {
    expect(projectedRiskAfterAdd(fakeLoan(), undefined)).toEqual({
      ltv: null,
      health: null,
    });
  });

  it('prices collateral at the loan’s read price', () => {
    expect(collateralUsdOf(fakeLoan(), 5n * 10n ** 17n, 18)).toBeCloseTo(1500);
    expect(
      collateralUsdOf(
        fakeLoan({ collateral: [{ ...fakeLoan().collateral[0]!, usd: null }] }),
        1n,
        18,
      ),
    ).toBeUndefined();
  });

  it('words the button by state', () => {
    const base = {
      connected: true,
      capReached: false,
      origin: USDC_BASE,
      amount: 1_000_000n,
      estimate: { status: 'ok', amount: 1n } as const,
    };

    expect(addCollateralCta({ ...base, connected: false }).kind).toBe(
      'connect',
    );
    expect(addCollateralCta({ ...base, capReached: true }).kind).toBe(
      'capReached',
    );
    expect(addCollateralCta({ ...base, origin: undefined }).kind).toBe(
      'noToken',
    );
    expect(addCollateralCta({ ...base, amount: 0n }).kind).toBe('enterAmount');
    expect(addCollateralCta({ ...base, amount: 10n ** 12n })).toEqual({
      kind: 'insufficient',
      symbol: 'USDC',
    });
    expect(
      addCollateralCta({ ...base, estimate: { status: 'none' } }).kind,
    ).toBe('noRoute');
    expect(
      addCollateralCta({ ...base, estimate: { status: 'pending' } }).kind,
    ).toBe('loading');
    expect(addCollateralCta(base).kind).toBe('add');
  });
});

describe('classifyAddCollateralError', () => {
  it('maps its own refusals, and a fee estimate failure to unknown', () => {
    expect(
      classifyAddCollateralError(
        new ManageError('insufficient', ''),
        undefined,
      ),
    ).toBe('insufficient');
    expect(
      classifyAddCollateralError(new ManageError('noGas', ''), undefined),
    ).toBe('noGas');
    expect(
      classifyAddCollateralError(
        new ManageError('ownerMismatch', ''),
        undefined,
      ),
    ).toBe('ownerMismatch');
    expect(
      classifyAddCollateralError(
        new ManageError('feeNotEstimated', ''),
        undefined,
      ),
    ).toBe('unknown');
  });

  it('reads a missing 1Click route as no conversion liquidity', () => {
    const noRoute = new IntentsApiError('No liquidity available', 400, {
      message: 'No liquidity available',
    });

    expect(classifyAddCollateralError(noRoute, undefined)).toBe(
      'conversionLiquidity',
    );
  });

  it('closes on its own states, and on missing gas', () => {
    expect(addCollateralRecoveryAction('ownerMismatch')).toBe('close');
    expect(addCollateralRecoveryAction('conversionLiquidity')).toBe('close');
    expect(addCollateralRecoveryAction('noGas')).toBe('close');
  });
});
