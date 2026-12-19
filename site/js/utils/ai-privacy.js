// What a request to the AI carries and what it must never carry. Used by the "what is sent" screen and by the check before sending.
// The patterns are deliberately plain: they catch the usual personal data and keys, not every possible secret.
const LUHN_MIN = 13;
const luhn = (digits) => {
  let sum = 0;
  [...digits].reverse().forEach((char, at) => {
    let value = Number(char);
    if (at % 2 === 1) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
  });
  return sum % 10 === 0;
};

/** @type {[string, (text: string) => boolean][]} */
const CHECKS = [
  ['email', (text) => /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,5}/.test(text)],
  ['key', (text) => /\b(sk-[\w-]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,})/.test(text)],
  [
    'card',
    (text) =>
      (text.match(/\b\d(?:[ -]?\d){12,18}\b/g) ?? []).some((found) => {
        const digits = found.replace(/\D/g, '');
        return digits.length >= LUHN_MIN && luhn(digits);
      }),
  ],
  ['phone', (text) => /(?:^|[^\d])\+\d[\d\s().-]{8,16}\d/.test(text)],
  ['iban', (text) => /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}\b/.test(text)],
];

// The kinds of personal data found in the text, in a fixed order; an empty list when there are none.
export const findPersonalData = (text) => CHECKS.filter(([, check]) => check(String(text ?? ''))).map(([kind]) => kind);

// The fields of a request, as the user will see them: { name, size } for each one that leaves the computer.
export const describeRequest = ({ mode, text = '', notation = 'auto', imageBytes = 0 }) => {
  /** @type {{ name: string, value?: string, size?: number }[]} */
  const fields = [{ name: 'mode', value: mode }];
  if (mode !== 'image' || text !== '') fields.push({ name: 'text', size: text.length });
  if (mode === 'image') fields.push({ name: 'image', size: imageBytes });
  fields.push({ name: 'notation', value: notation }, { name: 'lang' });
  return fields;
};
