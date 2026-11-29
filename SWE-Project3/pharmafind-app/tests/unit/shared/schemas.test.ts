import { describe, expect, it } from 'vitest';
import { codeSchema, credentialsSchema, emailSchema, passwordProblems, passwordSchema } from '@/shared/schemas/credentials';
import { decisionSchema, profileEditSchema, registrationFieldsSchema, revokeSchema } from '@/shared/schemas/pharmacy';

describe('password rule (data-model.md Account password rule)', () => {
  it('accepts a password meeting every rule at the 8-character boundary', () => {
    expect(passwordProblems('Abcdef1!')).toEqual([]);
  });
  it('rejects 7 characters', () => {
    expect(passwordProblems('Abcde1!')).toContain('Use at least 8 characters.');
  });
  it('accepts 128 characters and rejects 129', () => {
    const base = 'Aa1!';
    expect(passwordProblems(base + 'x'.repeat(124))).toEqual([]);
    expect(passwordProblems(base + 'x'.repeat(125))).toContain('Use at most 128 characters.');
  });
  it.each([
    ['abcdefg1!', 'Include an uppercase letter.'],
    ['Abcdefgh!', 'Include a number.'],
    ['Abcdefg12', 'Include a special character (not a letter or number).'],
  ])('rejects %s', (pw, problem) => {
    expect(passwordProblems(pw)).toContain(problem);
  });
  it('counts whitespace as a special character (not a letter or number)', () => {
    expect(passwordProblems('Abcdefg1 ')).toEqual([]);
  });
  it('schema reports each failing rule as an issue', () => {
    const r = passwordSchema.safeParse('abc');
    expect(r.success).toBe(false);
    expect(r.success ? [] : r.error.issues.length).toBeGreaterThanOrEqual(4);
  });
});

describe('email (data-model.md Account.email)', () => {
  it('lower-cases and trims', () => {
    expect(emailSchema.parse('  Staff@Example.COM ')).toBe('staff@example.com');
  });
  it('rejects malformed and over-long addresses', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    expect(emailSchema.safeParse(`${'a'.repeat(250)}@example.com`).success).toBe(false);
  });
  it('credentials schema rejects unknown fields such as a role', () => {
    expect(credentialsSchema.safeParse({ email: 'a@b.co', password: 'Abcdef1!', role: 'admin' }).success).toBe(false);
  });
});

describe('security code', () => {
  it('requires exactly six digits', () => {
    expect(codeSchema.safeParse('123456').success).toBe(true);
    for (const bad of ['12345', '1234567', 'abcdef', '12 456', '']) expect(codeSchema.safeParse(bad).success).toBe(false);
  });
});

describe('registration fields (data-model.md Pharmacy.*)', () => {
  const valid = {
    name: 'Maple Pharmacy',
    phone: '(214) 555-0199',
    address: { line1: '1 A St', city: 'Lakeside', state: 'TX', postalCode: '75001' },
    licenseNumber: 'PH-TX-100234',
  };
  it('defaults accessibility to unknown', () => {
    expect(registrationFieldsSchema.parse(valid).accessibility).toBe('unknown');
    expect(registrationFieldsSchema.parse({ ...valid, accessibility: '' }).accessibility).toBe('unknown');
  });
  it('accepts only yes, no or unknown', () => {
    expect(registrationFieldsSchema.safeParse({ ...valid, accessibility: 'maybe' }).success).toBe(false);
  });
  it('enforces name length 2 to 120', () => {
    expect(registrationFieldsSchema.safeParse({ ...valid, name: 'A' }).success).toBe(false);
    expect(registrationFieldsSchema.safeParse({ ...valid, name: 'A'.repeat(120) }).success).toBe(true);
    expect(registrationFieldsSchema.safeParse({ ...valid, name: 'A'.repeat(121) }).success).toBe(false);
  });
  it('requires a plausible phone and license number', () => {
    expect(registrationFieldsSchema.safeParse({ ...valid, phone: 'abc' }).success).toBe(false);
    expect(registrationFieldsSchema.safeParse({ ...valid, phone: '12' }).success).toBe(false);
    expect(registrationFieldsSchema.safeParse({ ...valid, licenseNumber: 'x' }).success).toBe(false);
  });
  it('requires every address part', () => {
    expect(registrationFieldsSchema.safeParse({ ...valid, address: { line1: '1 A St', city: '', state: 'TX', postalCode: '1' } }).success).toBe(false);
  });
});

describe('profile edit, decision and revoke payloads', () => {
  it('profile edit rejects name and license changes and empty edits', () => {
    expect(profileEditSchema.safeParse({ name: 'New' }).success).toBe(false);
    expect(profileEditSchema.safeParse({ licenseNumber: 'PH-TX-100234' }).success).toBe(false);
    expect(profileEditSchema.safeParse({}).success).toBe(false);
    expect(profileEditSchema.safeParse({ accessibility: 'yes' }).success).toBe(true);
  });
  it('reasons need 3 to 1000 characters', () => {
    expect(decisionSchema.safeParse({ decision: 'reject', reason: 'ab' }).success).toBe(false);
    expect(decisionSchema.safeParse({ decision: 'reject', reason: 'abc' }).success).toBe(true);
    expect(revokeSchema.safeParse({ reason: 'x'.repeat(1001) }).success).toBe(false);
    expect(revokeSchema.safeParse({ reason: 'x'.repeat(1000) }).success).toBe(true);
  });
});
