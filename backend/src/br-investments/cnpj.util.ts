/**
 * The CNPJ, numeric or alphanumeric: twelve characters `0-9A-Z` and two numeric
 * check digits. The rule is Serpro's "Calculo dos digitos verificadores de CNPJ
 * alfanumerico", published by Receita Federal: a character is worth its ASCII
 * code minus 48, the weights run 2 to 9 from the right, and a remainder of 0 or
 * 1 on division by 11 gives the digit 0, otherwise 11 minus the remainder.
 */
const CNPJ_SHAPE = /^[0-9A-Z]{12}[0-9]{2}$/;

/** Upper-cased, without the dots, slash, dash and spaces it is written with. */
export function normalizeCnpj(value: string): string {
  return value.replace(/[./\s-]/g, "").toUpperCase();
}

function checkDigit(characters: string): number {
  let sum = 0;
  for (let index = 0; index < characters.length; index += 1) {
    const weight = 2 + ((characters.length - 1 - index) % 8);
    sum += (characters.charCodeAt(index) - 48) * weight;
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

/** `value` is already normalized. */
export function isValidCnpj(value: string): boolean {
  if (!CNPJ_SHAPE.test(value)) return false;
  const base = value.slice(0, 12);
  const first = checkDigit(base);
  const second = checkDigit(`${base}${first}`);
  return value.slice(12) === `${first}${second}`;
}
