import { describe, expect, it, vi } from 'vitest';
import { GuardError } from '@aurora-is-near/intents-connect';
import type { Recipe } from '@aurora-is-near/intents-connect';

import { dryExecution } from '@/tests/executionFixtures';
import { FAKE_BASE, nativeEth } from '@/tests/fakeMarkets';
import { fakeRepaidLoan } from '@/tests/fakePositions';

import { withdrawDialogContent } from '../../components/WithdrawDialog/withdrawDialogContent';
import { withdrawOperation } from '../../operation';
import { prepareWithdraw } from '../prepare';
import type { WithdrawInput } from '../prepare';
import type { WithdrawParams } from '../recipe';

const WETH = '0x0000000000000000000000000000000000000003' as const;
const USDC = '0x0000000000000000000000000000000000000002' as const;
const RECIPIENT = '0x00000000000000000000000000000000000000bb';

const recipe = {
  id: 'withdraw',
  flow: 'out-operation',
} as unknown as Recipe<WithdrawParams>;

const input = (supplied: bigint, debt = 0n): WithdrawInput => ({
  adapter: {
    withdrawRecipe: vi.fn(() => recipe),
    readUserPosition: vi.fn(async () => ({
      blockNumber: 1n,
      reserves: [
        { asset: WETH, supplied, variableDebt: 0n },
        { asset: USDC, supplied: 0n, variableDebt: debt },
      ],
    })),
  },
  market: FAKE_BASE,
  collateral: nativeEth({ asset: WETH }),
  debtAssets: [USDC],
  position: fakeRepaidLoan(),
  recipient: RECIPIENT,
});

describe('prepareWithdraw', () => {
  it('pays out everything supplied, as itself, to the recipient', async () => {
    const { plan, figures } = await prepareWithdraw(
      input(250_000_000_000_000_000n),
    );

    expect(plan).toMatchObject({
      recipe,
      amount: '250000000000000000',
      params: { recipient: RECIPIENT, destinationAsset: 'nep141:eth' },
      quote: {
        destinationAsset: 'nep141:eth',
        recipient: RECIPIENT,
        slippageTolerance: 100,
      },
      // 5% of the amount at most goes to the service's fee.
      maxNetworkFee: '12500000000000000',
    });
    expect(figures).toMatchObject({
      amount: 250_000_000_000_000_000n,
      symbol: 'WETH',
    });
  });

  it('refuses while debt is still owed, or with nothing supplied', async () => {
    await expect(prepareWithdraw(input(1n, 5n))).rejects.toEqual(
      expect.objectContaining({ reason: 'debtRemaining' }),
    );
    await expect(prepareWithdraw(input(0n))).rejects.toMatchObject({
      reason: 'nothingSupplied',
    });
  });

  it('refuses a real execution run as another intermediary', async () => {
    const { plan, figures } = await prepareWithdraw(input(1n));
    const execution = dryExecution();

    expect(() => plan.validateExecution?.(execution)).not.toThrow();

    const refused = await Promise.resolve()
      .then(() =>
        plan.validateExecution?.({
          ...execution,
          details: {
            ...execution.details,
            intermediaryAddress: '0x00000000000000000000000000000000000000dd',
          },
        }),
      )
      .catch((cause: unknown) => cause);

    const kind = withdrawOperation.classify(refused, 'CREATED');

    expect(kind).toBe('ownerMismatch');
    expect(withdrawOperation.recoveryOf(kind)).toBe('close');
    expect(
      withdrawDialogContent(figures, {
        amountLabel: '1 WETH',
        marketName: 'Aave V3',
        chainName: 'Base',
        recipientLabel: 'your wallet',
      }).errorCopy(kind, refused).title,
    ).toBe('This wallet doesn’t hold the loan');
  });

  it('says when the fee is too high, or the steps failed on-chain', () => {
    const tooSmall = withdrawOperation.classify(
      new GuardError('FEE_EXCEEDS_AMOUNT', 'fee'),
      undefined,
    );

    expect(tooSmall).toBe('amountTooSmall');
    expect(withdrawOperation.recoveryOf(tooSmall)).toBe('close');
    expect(
      withdrawOperation.classify(new Error('failed'), 'OPERATION_FAILED'),
    ).toBe('operationFailed');
  });

  it('names each refusal in the dialog, which then closes', async () => {
    const kindOf = async (refused: WithdrawInput) =>
      withdrawOperation.classify(
        await prepareWithdraw(refused).catch((cause: unknown) => cause),
        undefined,
      );

    const debtRemaining = await kindOf(input(1n, 5n));
    const nothingSupplied = await kindOf(input(0n));

    expect(debtRemaining).toBe('debtRemaining');
    expect(nothingSupplied).toBe('nothingSupplied');
    expect(withdrawOperation.recoveryOf(debtRemaining)).toBe('close');
    expect(withdrawOperation.recoveryOf(nothingSupplied)).toBe('close');
  });
});
