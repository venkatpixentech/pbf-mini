// Test pseudo-language `xx`: accented, bracketed and ~30% longer English, so untranslated text stands out
// and layouts are checked against longer strings.

const MAP: Record<string, string> = {
  a: 'á',
  e: 'é',
  i: 'í',
  o: 'ó',
  u: 'ú',
  y: 'ý',
  c: 'ç',
  n: 'ñ',
  A: 'Á',
  E: 'É',
  I: 'Í',
  O: 'Ó',
  U: 'Ú',
  Y: 'Ý',
  C: 'Ç',
  N: 'Ñ',
};

export function pseudo(text: string): string {
  const out = text
    .split(/(\{[A-Za-z0-9_]+\})/)
    .map((part) => (part.startsWith('{') ? part : part.replace(/[A-Za-z]/g, (ch) => MAP[ch] ?? ch)))
    .join('');
  const pad = '~'.repeat(Math.ceil(text.replace(/\{[A-Za-z0-9_]+\}/g, '').length * 0.3));
  return `[${out}${pad}]`;
}

export function pseudoDictionary(dictionary: Readonly<Record<string, string>>): Record<string, string> {
  return Object.fromEntries(Object.entries(dictionary).map(([key, value]) => [key, pseudo(value)]));
}
