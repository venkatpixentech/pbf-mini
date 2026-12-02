// Money helpers: amounts in currency units, compared and rounded here rather than as raw floats or strings.

// Shifts via the printed decimal digits, so no binary error creeps in.
const shift = (value: number, places: number): number => {
  const [digits, exponent = '0'] = String(value).split('e');
  return Number(`${digits}e${Number(exponent) + places}`);
};

/** Half away from zero on the printed digits (1.005 becomes 1.01); never returns -0. */
export const roundMoney = (amount: number): number => {
  if (!Number.isFinite(amount)) return amount;
  const cents = Math.round(shift(Math.abs(amount), 2)); // Math.round on a non-negative value: half away from zero
  return cents === 0 ? 0 : Math.sign(amount) * shift(cents, -2);
};

/** -1, 0 or 1 after rounding both sides, so 0.1 + 0.2 equals 0.3. */
export const compareMoney = (a: number, b: number): number => Math.sign(roundMoney(a) - roundMoney(b));

let defaultLocale = 'en-GB';

/** Set by the translation system on language change. */
export const setMoneyLocale = (locale: string) => {
  defaultLocale = locale;
};

const warned = new Set<string>();

/** Never throws: a code Intl rejects (e.g. USDT) is shown as text after the number, warning once per code. */
export function formatMoney(amount: number, currency = 'GBP', locale = defaultLocale): string {
  const value = roundMoney(amount);
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
  } catch {
    if (!warned.has(currency)) {
      warned.add(currency);
      console.warn(`[money] "${currency}" is not a currency code Intl can format; showing it as text`);
    }
    const number = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    return `${number} ${currency}`.trim();
  }
}
