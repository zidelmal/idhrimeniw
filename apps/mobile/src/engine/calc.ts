/**
 * Tiny, safe arithmetic evaluator for the amount calculator (no eval).
 * Supports + - × ÷ (also * / x), parentheses, unary minus, "," or "." as decimal separator.
 * Returns null for anything invalid (incl. division by zero).
 */
export function evaluateExpression(input: string): number | null {
  const src = input.replace(/\s/g, '').replace(/,/g, '.').replace(/[×x*]/gi, '*').replace(/[÷/]/g, '/').replace(/[−–]/g, '-');
  if (!src) return null;
  let i = 0;
  let failed = false;

  const peek = () => src[i];
  const number = (): number => {
    const m = /^\d*\.?\d+|^\d+\.?/.exec(src.slice(i));
    if (!m) { failed = true; return 0; }
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const factor = (): number => {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '+') { i++; return factor(); }
    if (peek() === '(') {
      i++;
      const v = expr();
      if (peek() !== ')') failed = true; else i++;
      return v;
    }
    return number();
  };
  const term = (): number => {
    let v = factor();
    while (!failed && (peek() === '*' || peek() === '/')) {
      const op = src[i++];
      const r = factor();
      if (op === '*') v *= r;
      else if (r === 0) failed = true;
      else v /= r;
    }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (!failed && (peek() === '+' || peek() === '-')) {
      const op = src[i++];
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };

  const result = expr();
  if (failed || i !== src.length || !Number.isFinite(result)) return null;
  return result;
}

/** True when the text is an arithmetic expression rather than a plain number. */
export function isExpression(text: string): boolean {
  return /[+×÷*/()x−]|.-/i.test(text.trim().replace(/^-/, ''));
}

/** Result as a plain decimal string ("12.5"), rounded to `decimals`, ready for parseAmount. */
export function formatResult(value: number, decimals: number): string {
  const rounded = Math.round((Math.abs(value) + Number.EPSILON) * 10 ** decimals) / 10 ** decimals;
  const s = rounded.toFixed(decimals);
  const trimmed = decimals > 0 ? s.replace(/\.?0+$/, '') : s;
  return (value < 0 && rounded !== 0 ? '-' : '') + trimmed;
}
