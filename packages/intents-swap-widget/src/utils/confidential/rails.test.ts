import { toConfidentialRail } from './rails';

describe('toConfidentialRail', () => {
  it('moves an intents type onto Confidential Intents for a confidential token', () => {
    expect(toConfidentialRail('INTENTS', true)).toBe('CONFIDENTIAL_INTENTS');
  });

  it('leaves an intents type alone for a public token', () => {
    expect(toConfidentialRail('INTENTS', false)).toBe('INTENTS');
  });

  it('never moves a chain type', () => {
    expect(toConfidentialRail('ORIGIN_CHAIN', true)).toBe('ORIGIN_CHAIN');
    expect(toConfidentialRail('DESTINATION_CHAIN', true)).toBe(
      'DESTINATION_CHAIN',
    );
  });
});
