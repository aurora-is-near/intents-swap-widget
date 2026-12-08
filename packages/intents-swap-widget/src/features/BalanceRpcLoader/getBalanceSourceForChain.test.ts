import { getBalanceSourceForChain } from './getBalanceSourceForChain';

const rpcs = { eth: ['https://eth.example'] };

describe('getBalanceSourceForChain', () => {
  it('reads an Alchemy chain through Alchemy with a key', () => {
    expect(
      getBalanceSourceForChain({ alchemyApiKey: 'key', chain: 'eth', rpcs }),
    ).toBe('alchemy');
  });

  it('reads it over RPC while the Alchemy query fails', () => {
    expect(
      getBalanceSourceForChain({
        alchemyApiKey: 'key',
        alchemyFailed: true,
        chain: 'eth',
        rpcs,
      }),
    ).toBe('rpc');
  });

  it('has no source while Alchemy fails and no RPC is configured', () => {
    expect(
      getBalanceSourceForChain({
        alchemyApiKey: 'key',
        alchemyFailed: true,
        chain: 'eth',
        rpcs: {},
      }),
    ).toBe('none');
  });
});
