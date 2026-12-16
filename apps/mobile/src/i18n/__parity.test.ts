import { describe, expect, it } from 'vitest';

import { en } from './en';
import { fr } from './fr';
import { translate } from './index';

describe('i18n', () => {
  it('has the same keys and placeholders in every language', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(ph(fr[k]), k).toBe(ph(en[k]));
  });
  it('interpolates params', () => {
    expect(translate('en', 'home.inCurrency', { currency: 'EUR' })).toBe('Converted to EUR');
  });
});
