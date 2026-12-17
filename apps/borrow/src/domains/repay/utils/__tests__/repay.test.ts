import { describe, expect, it, vi } from 'vitest';
import { IntentsApiError } from '@aurora-is-near/intents-connect';
import type { ExecutionPlan, Recipe } from '@aurora-is-near/intents-connect';

import { dryExecution, dryPreview } from '@/tests/executionFixtures';
import { FAKE_BASE, usdc } from '@/tests/fakeMarkets';
import { fakeAsset, fakeLoan, INTERMEDIARY } from '@/tests/fakePositions';
import { ManageError } from '@/domains/manage/utils/manageError';
import type { FundingAsset } from '@/domains/wallet/types';

import { repayDialogContent } from '../../components/RepayDialog/repayDialogContent';
import { projectedRisk, repayCta } from '../../model/repayForm';
import { repayOperation } from '../../operation';
import { classifyRepayError, repayRecoveryAction } from '../classifyRepayError';
import { precheckRepay, quoteRepay } from '../quote';
import { repayBySharesTarget, repayTarget } from '../sizing';
import type { RepayInput } from '../quote';
import type { RepayParams } from '../recipe';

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

const recipe = {
  id: 'repay',
  flow: 'bridge-in',
} as unknown as Recipe<RepayParams>;

const input = (
  debt: bigint,
  overrides: Partial<RepayInput> = {},
): RepayInput => ({
  adapter: {
    repayRecipe: vi.fn(() => recipe),
    readUserPosition: vi.fn(async () => ({
      blockNumber: 1n,
      reserves: [
        {
          asset: '0x0000000000000000000000000000000000000002' as const,
          supplied: 0n,
          variableDebt: debt,
        },
      ],
    })),
  },
  market: FAKE_BASE,
  borrow: usdc(),
  position: fakeLoan({ debt: [fakeAsset('USDC', 1200, 1200)] }),
  origin: USDC_BASE,
  pct: 100,
  fundingRows: undefined,
  ...overrides,
});

/** A preview that echoes the plan, with the fee and quote given. */
const previewing = (
  minAmountOut: (amount: bigint) => bigint,
  {
    fee = '10000',
    amountInUsd,
  }: { fee?: string | null; amountInUsd?: string } = {},
) =>
  vi.fn(async (plan: ExecutionPlan<RepayParams>) => {
    const amount = BigInt(plan.quote.amount);
    const execution = dryExecution(
      {
        amountIn: amount.toString(),
        minAmountOut: minAmountOut(amount).toString(),
      },
      { networkFee: fee ?? undefined },
    );

    return dryPreview(plan, {
      ...execution,
      quote: { ...execution.quote, ...(amountInUsd && { amountInUsd }) },
    });
  });

describe('repayTarget', () => {
  it('asks for a share of the debt, rounded down', () => {
    expect(
      repayTarget({ debt: 1_000_001n, pct: 50, variableBorrowApr: 0.05 }),
    ).toEqual({
      target: 500_000n,
      full: false,
    });
  });

  it('asks for the debt plus two hours of interest, and one unit, in full', () => {
    // 1,200 USDC at 5%: 2 h of interest is ~0.0137 USDC.
    const { target, full } = repayTarget({
      debt: 1_200_000_000n,
      pct: 100,
      variableBorrowApr: 0.05,
    });

    expect(full).toBe(true);
    expect(target - 1_200_000_000n).toBe(13_699n + 1n);
  });
});

describe('repayBySharesTarget', () => {
  it('clears the debt by all its shares, with the interest buffer on top', () => {
    const sized = repayBySharesTarget({
      debt: 1_000_000_000n,
      borrowShares: 987_654_321_000_000n,
      pct: 100,
      variableBorrowApr: 0.05,
    });

    expect(sized).toMatchObject({
      full: true,
      shares: 987_654_321_000_000n,
      owed: 1_000_000_000n,
    });
    expect(sized.target).toBe(
      repayTarget({ debt: 1_000_000_000n, pct: 100, variableBorrowApr: 0.05 })
        .target,
    );
  });

  it('repays a share of the shares, sized to what they owe, never above the debt', () => {
    const sized = repayBySharesTarget({
      debt: 1_000_000_001n,
      borrowShares: 1_000_000_000_000_000n,
      pct: 99,
      variableBorrowApr: 0.05,
    });

    expect(sized.full).toBe(false);
    expect(sized.shares).toBe(990_000_000_000_000n);
    // 99% of the debt, rounded up.
    expect(sized.owed).toBe(990_000_001n);
    // The shares' value grows until the run, so the buffer is asked for
    // on top: what is left over stays at the intermediary.
    expect(sized.target).toBeGreaterThan(sized.owed);
    expect(sized.target).toBeLessThan(1_000_000_001n);
  });
});

describe('quoteRepay', () => {
  it('reads the debt, sizes the target, then asks for it plus the fee', async () => {
    const preview = previewing((amount) => amount - 10_000n);
    const { figures, preview: previewed } = await quoteRepay(
      input(1_200_000_000n, { pct: 50 }),
      preview,
    );

    expect(preview).toHaveBeenCalledTimes(2);
    expect(preview.mock.calls[0]?.[0]).toMatchObject({
      params: { originAsset: 'nep141:usdc', amount: '600000000' },
      quote: {
        originAsset: 'nep141:usdc',
        destinationAsset: 'nep141:usdc',
        amount: '600000000',
        swapType: 'EXACT_OUTPUT',
        slippageTolerance: 100,
      },
      originChain: 'base',
      originToken: {
        contractAddress: USDC_BASE.contractAddress,
        decimals: 6,
      },
      depositViaWallet: true,
    });
    // The 10,000 fee and its 20% reserve on top.
    expect(previewed.requested).toBe(600_012_000n);
    expect(figures).toMatchObject({
      full: false,
      conversion: false,
      applied: { amount: 600_000_000n, usd: 600 },
      pay: { amount: 600_012_000n, max: 603_012_060n, symbol: 'USDC' },
    });
    expect(figures.ltv).toBeCloseTo(0.2);
  });

  it('figures from the debt on-chain, not from the stale loan', async () => {
    // My positions still says $1,200; $600 is owed.
    const { figures } = await quoteRepay(
      input(600_000_000n, { pct: 50 }),
      previewing((amount) => amount - 10_000n),
    );

    expect(figures.applied.usd).toBeCloseTo(300);
    // $300 left against $3,000.
    expect(figures.ltv).toBeCloseTo(0.1);
  });

  it('refuses a real execution past what was confirmed', async () => {
    const { preview, figures } = await quoteRepay(
      input(1_200_000_000n, { pct: 50 }),
      previewing((amount) => amount - 10_000n),
    );

    const { max } = figures.pay;
    const { target } = figures;
    const validate =
      (amountIn: bigint, minAmountOut: bigint, networkFee?: string) => () =>
        preview.preview.plan.validateExecution?.(
          dryExecution(
            {
              amountIn: amountIn.toString(),
              minAmountOut: minAmountOut.toString(),
            },
            { networkFee },
          ),
        );

    expect(validate(max, target, '1')).not.toThrow();
    expect(validate(max + 1n, target, '1')).toThrow(ManageError);
    expect(validate(max, target - 1n, '1')).toThrow(ManageError);
    expect(validate(max, target)).toThrow(ManageError);
  });

  it('never promises to pay more than the wallet holds', async () => {
    const { figures } = await quoteRepay(
      input(1_200_000_000n, {
        pct: 50,
        origin: { ...USDC_BASE, amount: 601_000_000n },
      }),
      previewing((amount) => amount - 10_000n),
    );

    expect(figures.pay.max).toBe(601_000_000n);
  });

  it('marks a conversion when paying with another token', async () => {
    const { figures } = await quoteRepay(
      input(1_200_000_000n, { origin: ETH_BASE }),
      previewing(() => 2_000_000_000n),
    );

    expect(figures).toMatchObject({ full: true, conversion: true, ltv: null });
  });

  it('refuses a loan with no debt left on-chain', async () => {
    await expect(
      quoteRepay(
        input(0n),
        previewing((a) => a),
      ),
    ).rejects.toMatchObject({
      reason: 'nothingOwed',
    });
  });

  it('refuses a dry run with no fee, or one that would repay less', async () => {
    await expect(
      quoteRepay(
        input(1_000_000n),
        previewing((a) => a, { fee: null }),
      ),
    ).rejects.toMatchObject({ reason: 'feeNotEstimated' });

    await expect(
      quoteRepay(
        input(1_000_000n),
        previewing(() => 1n),
      ),
    ).rejects.toMatchObject({ reason: 'quoteMoved' });
  });

  it('refuses when paying costs more than the wallet holds', async () => {
    await expect(
      quoteRepay(
        input(1_200_000_000n, { origin: { ...USDC_BASE, amount: 1_000_000n } }),
        previewing((a) => a - 10_000n),
      ),
    ).rejects.toMatchObject({ reason: 'insufficient' });
  });

  it('refuses a dry run run as another intermediary', async () => {
    await expect(
      quoteRepay(
        input(1_000_000n, {
          position: fakeLoan({
            owner: '0x00000000000000000000000000000000000000dd',
          }),
        }),
        previewing((a) => a - 10_000n),
      ),
    ).rejects.toMatchObject({ reason: 'ownerMismatch' });
    expect(INTERMEDIARY).toBe(dryExecution().details.intermediaryAddress);
  });
});

describe('precheckRepay', () => {
  const figures = {
    pay: { amount: 1n, max: 1n, decimals: 6, symbol: 'USDC' },
    applied: { amount: 1_000_000n, usd: 1 },
    debt: 1_000_000n,
    target: 1_000_100n,
    full: true,
    conversion: false,
    ltv: null,
    health: null,
  };

  it('runs a retry unconfirmed only within the accepted terms', () => {
    const { withinTerms } = repayOperation;
    const paying = (amount: bigint, max: bigint) => ({
      ...figures,
      pay: { ...figures.pay, amount, max },
    });

    expect(withinTerms(paying(10n, 12n), paying(10n, 12n))).toBe(true);
    expect(withinTerms(paying(10n, 12n), paying(9n, 11n))).toBe(true);
    expect(withinTerms(paying(10n, 12n), paying(11n, 12n))).toBe(false);
    expect(withinTerms(paying(10n, 12n), paying(10n, 13n))).toBe(false);
    expect(withinTerms(figures, { ...figures, target: 1n })).toBe(false);
  });

  it('lets a full repay run while the buffer covers the debt', async () => {
    await expect(
      precheckRepay(input(1_000_050n), figures),
    ).resolves.toBeUndefined();
  });

  it('refuses once the debt outgrew the quoted payoff, with the payoff now', async () => {
    await expect(
      precheckRepay(input(1_000_100n), figures),
    ).rejects.toMatchObject({
      reason: 'debtChanged',
    });
  });

  it('tells the dialog the payoff now, and to refresh', async () => {
    const error: unknown = await precheckRepay(
      input(1_320_000_000n),
      figures,
    ).catch((cause: unknown) => cause);

    const { errorCopy } = repayDialogContent(undefined, {
      paySymbol: 'USDC',
      debtSymbol: 'USDC',
      marketName: 'Aave V3',
      chainName: 'Base',
    });

    const kind = classifyRepayError(error, undefined);

    expect(repayRecoveryAction(kind)).toBe('refresh');
    expect(errorCopy(kind, error).text).toContain(
      'the full payoff is now about $1,320.00.',
    );
  });

  it('never checks a partial repay', async () => {
    const partial = input(5_000_000n);

    await precheckRepay(partial, { ...figures, full: false });

    expect(partial.adapter.readUserPosition).not.toHaveBeenCalled();
  });
});

describe('classifyRepayError', () => {
  it('names each repay failure, and its button', () => {
    const cases: [unknown, string, string][] = [
      [new ManageError('debtChanged', ''), 'debtChanged', 'refresh'],
      [new ManageError('insufficient', ''), 'insufficient', 'close'],
      [new ManageError('noGas', ''), 'noGas', 'close'],
      [new ManageError('ownerMismatch', ''), 'ownerMismatch', 'close'],
      [new ManageError('quoteMoved', ''), 'quoteMoved', 'refresh'],
      [new ManageError('nothingOwed', ''), 'nothingOwed', 'close'],
      [new ManageError('repayTooSmall', ''), 'repayTooSmall', 'close'],
      [new ManageError('feeNotEstimated', ''), 'unknown', 'close'],
      // Another operation's: no state here to name it.
      [new ManageError('debtRemaining', ''), 'unknown', 'close'],
      [
        new IntentsApiError('No liquidity available', 400, {
          message: 'No liquidity available',
        }),
        'conversionLiquidity',
        'close',
      ],
      [
        Object.assign(new Error('rejected'), { code: 4001 }),
        'rejected',
        'retry',
      ],
      [new Error('boom'), 'unknown', 'close'],
    ];

    cases.forEach(([error, kind, action]) => {
      const classified = classifyRepayError(error, undefined);

      expect(classified).toBe(kind);
      expect(repayRecoveryAction(classified)).toBe(action);
    });
  });
});

describe('repay form', () => {
  const loan = fakeLoan({
    debtUsd: 1200,
    collateralUsd: 3000,
    liquidationLtv: 0.83,
  });

  it('projects the LTV and health after a share, none once repaid', () => {
    expect(projectedRisk(loan, 50).ltv).toBeCloseTo(0.2);
    expect(projectedRisk(loan, 50).health).toBeCloseTo(4.15);
    expect(projectedRisk(loan, 100)).toEqual({ ltv: null, health: null });
  });

  it('words the button by state', () => {
    const base = { connected: true, pct: 50, origin: USDC_BASE };

    expect(
      repayCta({ ...base, connected: false, estimate: { status: 'unknown' } }),
    ).toEqual({ kind: 'connect' });
    expect(
      repayCta({ ...base, pct: 0, estimate: { status: 'unknown' } }),
    ).toEqual({ kind: 'selectAmount' });
    expect(
      repayCta({ ...base, origin: undefined, estimate: { status: 'unknown' } }),
    ).toEqual({ kind: 'noToken' });
    expect(repayCta({ ...base, estimate: { status: 'none' } })).toEqual({
      kind: 'noRoute',
      symbol: 'USDC',
    });
    expect(
      repayCta({ ...base, estimate: { status: 'ok', amount: 10n ** 12n } }),
    ).toEqual({
      kind: 'insufficient',
      symbol: 'USDC',
    });
    expect(repayCta({ ...base, estimate: { status: 'pending' } })).toEqual({
      kind: 'loading',
    });
    expect(
      repayCta({ ...base, pct: 100, estimate: { status: 'ok', amount: 1n } }),
    ).toEqual({
      kind: 'repay',
      full: true,
    });
  });
});

describe('quoteRepay by borrow shares', () => {
  const sharesInput = (pct: number, borrowShares = 1_150_000_000_000_000n) =>
    input(1_200_000_000n, {
      pct,
      adapter: {
        repayRecipe: vi.fn(() => recipe),
        readUserPosition: vi.fn(async () => ({
          blockNumber: 1n,
          reserves: [
            {
              asset: '0x0000000000000000000000000000000000000002' as const,
              supplied: 0n,
              variableDebt: 1_200_000_000n,
              borrowShares,
            },
          ],
        })),
      },
    });

  it('refuses a share that repays no whole borrow share', async () => {
    await expect(
      quoteRepay(
        sharesInput(1, 99n),
        previewing((a) => a),
      ),
    ).rejects.toMatchObject({ reason: 'repayTooSmall' });
  });

  it("passes the debt's shares on a full repay", async () => {
    const preview = previewing((amount) => amount - 10_000n);
    const { figures } = await quoteRepay(sharesInput(100), preview);

    expect(preview.mock.calls[1]?.[0].params).toMatchObject({
      shares: '1150000000000000',
    });
    expect(figures).toMatchObject({
      full: true,
      applied: { amount: 1_200_000_000n },
    });
  });

  it('passes that share of the shares on a partial repay', async () => {
    const preview = previewing((amount) => amount - 10_000n);
    const { figures } = await quoteRepay(sharesInput(50), preview);

    expect(preview.mock.calls[0]?.[0].params).toMatchObject({
      shares: '575000000000000',
    });
    expect(figures.full).toBe(false);
    expect(figures.applied.amount).toBe(600_000_000n);
    expect(figures.target).toBeGreaterThan(600_000_000n);
  });
});
