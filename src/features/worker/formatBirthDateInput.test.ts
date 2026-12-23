import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatBirthDateInput } from './formatBirthDateInput';

describe('specialist numeric birth date entry', () => {
  it.each([
    ['', ''],
    ['۱۳۶۸', '1368'],
    ['۱۳۶۸۰', '1368/0'],
    ['۱۳۶۸۰۵', '1368/05'],
    ['۱۳۶۸۰۵۱۲', '1368/05/12'],
    ['١٣٦٨/٠٥/١٢', '1368/05/12'],
    ['1368/05/1', '1368/05/1'],
    ['1368/', '1368/'],
    ['1368/05/', '1368/05/'],
    ['۱۳۶۸/۵/', '1368/05/'],
    ['۱۳۶۸/۵/۱۲', '1368/05/12'],
    ['۱۳۶۸∕۰۵∕۱۲', '1368/05/12'],
    ['۱۳۶۸／۰۵／', '1368/05/'],
    ['1368/05/123', '1368/05/12'],
  ])('formats %s as %s', (input, expected) => {
    expect(formatBirthDateInput(input)).toBe(expected);
  });

  it('uses the platform text keyboard and formatter on the actual field', () => {
    const screen = readFileSync(join(__dirname, '../../components/native/WorkerOnboardingScreen.tsx'), 'utf8');
    const field = screen.match(/value=\{birthDate\}[\s\S]*?\/>/)?.[0];
    expect(field).not.toMatch(/keyboardType=/);
    expect(field).toContain('setBirthDate(formatBirthDateInput(value))');
  });
});
