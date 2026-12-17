import { describe, expect, it } from 'vitest';

import { type IntentsAccountFamily, isWalletAddress } from '@/index';

const VALID: Record<IntentsAccountFamily, string[]> = {
  evm: [
    '0xCA67c1bb3fD69857E5EdAF6aA1C65371bF46A464',
    '0xca67c1bb3fd69857e5edaf6aa1c65371bf46a464',
  ],
  near: ['alice.near', 'Alice.near', 'a'.repeat(64)],
  sol: ['CuieVDEDtLo7FypA9SbLM9saXFdb1dsshEkyErMqkRQq'],
  stellar: ['GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR'],
  tron: ['TNXoiAJ3dct8Fjg4M9fkLFh9S2v9TXc32G'],
  ton: [
    // TON USDT's jetton master, user-friendly and raw.
    'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs',
    '0:B113A994B5024A16719F69139328EB759596C38A25F59028B146FECDC3621DFE',
  ],
};

const INVALID: Record<IntentsAccountFamily, string[]> = {
  evm: ['0x12', '0xca67c1bb3fd69857e5edaf6aa1c65371bf46a46z'],
  near: ['bad..near', 'a', 'a'.repeat(65)],
  sol: ['not-base58!', '11111111111111111111'],
  stellar: [
    'GABC',
    // Bad checksum.
    'GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJA',
    // A secret seed is not an account.
    'SBCQUX3GUSB4ZKLTRWALQCEFSOXAX5R7IP2X3OUJ5D2CJWEO3S3YSULU',
  ],
  tron: ['TABC', '4189cbcb2372e1c2fbc00f24895a406a0c722c89f3'],
  ton: ['EQABC', '0:abc', 'not an address'],
};

const FAMILIES = Object.keys(VALID) as IntentsAccountFamily[];

describe('isWalletAddress', () => {
  it.each(FAMILIES)('accepts a valid %s address', (family) => {
    VALID[family].forEach((address) => {
      expect(isWalletAddress(family, address)).toBe(true);
    });
  });

  it.each(FAMILIES)('rejects an invalid %s address', (family) => {
    INVALID[family].forEach((address) => {
      expect(isWalletAddress(family, address)).toBe(false);
    });
  });

  it.each(FAMILIES)('rejects an empty %s address', (family) => {
    expect(isWalletAddress(family, '')).toBe(false);
  });

  it('rejects an address of one family checked against another', () => {
    expect(isWalletAddress('sol', VALID.evm[0])).toBe(false);
    expect(isWalletAddress('evm', VALID.sol[0])).toBe(false);
    expect(isWalletAddress('tron', VALID.sol[0])).toBe(false);
    expect(isWalletAddress('stellar', VALID.tron[0])).toBe(false);
    expect(isWalletAddress('ton', VALID.evm[0])).toBe(false);
    expect(isWalletAddress('near', VALID.ton[1])).toBe(false);
    expect(isWalletAddress('sol', VALID.stellar[0])).toBe(false);
  });
});
