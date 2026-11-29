import {
  formatBrazilianPhone,
  isValidBrazilianPhone,
  isValidEmail,
  normalizeBrazilianPhone,
} from './input-validation';

describe('input-validation', () => {
  describe('Brazilian phone numbers', () => {
    it('accepts mobiles and landlines with or without formatting', () => {
      expect(isValidBrazilianPhone('(81) 99999-8888')).toBe(true);
      expect(isValidBrazilianPhone('81999998888')).toBe(true);
      expect(isValidBrazilianPhone('(81) 3222-1234')).toBe(true);
      expect(isValidBrazilianPhone('+55 (81) 99999-8888')).toBe(true);
    });

    it('rejects incomplete, malformed and invalid DDD numbers', () => {
      expect(isValidBrazilianPhone('')).toBe(false);
      expect(isValidBrazilianPhone('1234')).toBe(false);
      expect(isValidBrazilianPhone('(81) 9999-888')).toBe(false);
      expect(isValidBrazilianPhone('(00) 99999-8888')).toBe(false);
      expect(isValidBrazilianPhone('(81) 89999-8888')).toBe(false);
      expect(isValidBrazilianPhone('(81) 1222-1234')).toBe(false);
    });

    it('normalises to local digits expected by the RPC', () => {
      expect(normalizeBrazilianPhone('+55 (81) 99999-8888')).toBe('81999998888');
      expect(normalizeBrazilianPhone('(81) 3222-1234')).toBe('8132221234');
    });

    it('applies the progressive visual mask', () => {
      expect(formatBrazilianPhone('81999998888')).toBe('(81) 99999-8888');
      expect(formatBrazilianPhone('8132221234')).toBe('(81) 3222-1234');
      expect(formatBrazilianPhone('81')).toBe('(81');
    });
  });

  describe('e-mail', () => {
    it('accepts well-formed addresses, trimming surrounding spaces', () => {
      expect(isValidEmail('visitante@exemplo.com.br')).toBe(true);
      expect(isValidEmail('  visitante@exemplo.com  ')).toBe(true);
    });

    it('rejects values without a valid structure', () => {
      expect(isValidEmail('')).toBe(false);
      expect(isValidEmail('visitante')).toBe(false);
      expect(isValidEmail('visitante@')).toBe(false);
      expect(isValidEmail('visitante@exemplo')).toBe(false);
      expect(isValidEmail('a b@exemplo.com')).toBe(false);
    });
  });
});
