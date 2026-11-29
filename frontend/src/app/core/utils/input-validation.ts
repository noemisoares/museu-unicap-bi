/**
 * Shared input normalisation and validation helpers.
 *
 * Phone rules follow the Brazilian numbering plan:
 * - DDD between 11 and 99;
 * - landlines: 10 digits (DDD + 8, starting with 2–5);
 * - mobiles: 11 digits (DDD + 9 + 8 digits).
 *
 * The helpers never invent data: they only strip formatting, validate and
 * re-apply the visual mask. Persistence still normalises on the server.
 */

/** Removes every non-digit character (and an optional +55 country prefix). */
export function normalizeBrazilianPhone(value: string): string {
  let digits = (value ?? '').replace(/\D+/g, '');
  // `+55` / `55` prefix is only stripped when the remaining number still
  // looks like a local number, so a DDD 55 is never mistaken for a country code.
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    digits = digits.slice(2);
  }
  return digits;
}

/** True when the value is a complete, plausibly valid Brazilian phone number. */
export function isValidBrazilianPhone(value: string): boolean {
  const digits = normalizeBrazilianPhone(value);
  if (digits.length !== 10 && digits.length !== 11) {
    return false;
  }

  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99) {
    return false;
  }

  const subscriberFirstDigit = digits[2];
  if (digits.length === 11) {
    // Mobile numbers always start with 9 after the DDD.
    return subscriberFirstDigit === '9';
  }
  // Landlines start with 2, 3, 4 or 5.
  return /^[2-5]$/.test(subscriberFirstDigit);
}

/**
 * Applies the progressive display mask used by the kiosk inputs:
 * `(81) 99999-9999` (mobile) or `(81) 3222-1234` (landline).
 */
export function formatBrazilianPhone(value: string): string {
  const digits = normalizeBrazilianPhone(value).slice(0, 11);
  if (digits.length === 0) {
    return '';
  }
  if (digits.length <= 2) {
    return `(${digits}`;
  }

  const areaCode = `(${digits.slice(0, 2)}) `;
  const subscriber = digits.slice(2);
  if (subscriber.length <= 4) {
    return `${areaCode}${subscriber}`;
  }
  if (digits.length === 11) {
    return `${areaCode}${subscriber.slice(0, 5)}-${subscriber.slice(5)}`;
  }
  return `${areaCode}${subscriber.slice(0, 4)}-${subscriber.slice(4)}`;
}

/**
 * Applies the progressive phone mask to a text input while keeping the caret
 * next to the digit the user was editing — correcting a number in the middle
 * must not jump the caret to the end.
 */
export function applyBrazilianPhoneMask(input: HTMLInputElement): void {
  const raw = input.value;
  const caret = input.selectionStart ?? raw.length;
  const digitsBeforeCaret = raw.slice(0, caret).replace(/\D+/g, '').length;
  const formatted = formatBrazilianPhone(raw);

  input.value = formatted;

  if (digitsBeforeCaret === 0) {
    input.setSelectionRange(0, 0);
    return;
  }
  let seen = 0;
  let position = formatted.length;
  for (let index = 0; index < formatted.length; index++) {
    if (/\d/.test(formatted[index])) {
      seen++;
    }
    if (seen === digitsBeforeCaret) {
      position = index + 1;
      break;
    }
  }
  input.setSelectionRange(position, position);
}

/**
 * Pragmatic e-mail check: one `@`, a domain with at least one dot and no
 * whitespace. Deliberately permissive — storage is limited to 254 characters.
 */
export function isValidEmail(value: string): boolean {
  const email = (value ?? '').trim();
  if (email.length === 0 || email.length > 254) {
    return false;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}
