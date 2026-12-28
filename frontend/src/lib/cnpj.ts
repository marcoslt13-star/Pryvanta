/**
 * The CNPJ check, numeric or alphanumeric. Same rule as
 * `backend/src/br-investments/cnpj.util.ts`, which has the source; the server
 * decides, this only lets the form say so before sending.
 */
export function normalizeCnpj(value: string): string {
  return value.replace(/[./\s-]/g, '').toUpperCase();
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

export function isValidCnpj(value: string): boolean {
  const normalized = normalizeCnpj(value);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(normalized)) return false;
  const base = normalized.slice(0, 12);
  const first = checkDigit(base);
  return normalized.slice(12) === `${first}${checkDigit(`${base}${first}`)}`;
}
