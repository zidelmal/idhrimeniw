import { describe, expect, it } from 'vitest';

import { groupByCurrency, sortAccounts } from '../account-order';

const acc = (name: string, currency: string, archived = false) => ({ name, currency, archived });

describe('sortAccounts', () => {
  it('groups by currency then sorts by name, ignoring case and accents', () => {
    const out = sortAccounts([acc('Zeta', 'EUR'), acc('épargne', 'EUR'), acc('Cash', 'USD'), acc('banque', 'EUR'), acc('Livret', 'DZD')]);
    expect(out.map((a) => `${a.currency} ${a.name}`)).toEqual(['DZD Livret', 'EUR banque', 'EUR épargne', 'EUR Zeta', 'USD Cash']);
  });

  it('puts archived accounts last, ordered the same way', () => {
    const out = sortAccounts([acc('B', 'EUR', true), acc('A', 'USD'), acc('A', 'EUR', true), acc('C', 'EUR')]);
    expect(out.map((a) => `${a.name}${a.archived ? '*' : ''}`)).toEqual(['C', 'A', 'A*', 'B*']);
  });

  it('keeps creation order for identical names and does not mutate the input', () => {
    const input = [{ ...acc('Same', 'EUR'), id: 1 }, { ...acc('same', 'EUR'), id: 2 }];
    expect(sortAccounts(input).map((a) => a.id)).toEqual([1, 2]);
    expect(input.map((a) => a.id)).toEqual([1, 2]);
  });
});

describe('groupByCurrency', () => {
  it('splits a sorted list into one group per currency', () => {
    const groups = groupByCurrency(sortAccounts([acc('b', 'EUR'), acc('a', 'USD'), acc('a', 'EUR')]));
    expect(groups.map((g) => [g.currency, g.accounts.length])).toEqual([['EUR', 2], ['USD', 1]]);
  });
});
