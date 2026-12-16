import { describe, expect, it } from 'vitest';

import { amountForms, matchesQuery, normalize } from '../search';

describe('matchesQuery', () => {
  it('ignores case and accents', () => {
    expect(normalize('Première Visite Dentiste')).toBe('premiere visite dentiste');
    expect(matchesQuery(['première visite dentiste', 'Health'], 'DENTISTE')).toBe(true);
  });
  it('needs every word, in any field', () => {
    expect(matchesQuery(['visite', 'Cash (QAR)', '2026-11-21'], 'visite qar')).toBe(true);
    expect(matchesQuery(['visite', 'Cash (QAR)'], 'visite loyer')).toBe(false);
    expect(matchesQuery(['x'], '   ')).toBe(true);
  });
  it('finds amounts written with a dot or a comma', () => {
    const fields = amountForms(1025, 2);
    expect(matchesQuery(fields, '10,25')).toBe(true);
    expect(matchesQuery(fields, '10.25')).toBe(true);
    expect(matchesQuery(amountForms(15000, 2), '150')).toBe(true);
  });
});
