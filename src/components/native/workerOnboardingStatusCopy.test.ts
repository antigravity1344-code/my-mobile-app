import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('uses the requested Persian pending-document status title', () => {
  const screen = readFileSync(join(__dirname, 'WorkerOnboardingScreen.tsx'), 'utf8');
  expect(screen).toMatch(/<Text[^>]*styles\.statusTitle[^>]*typographyRole="iconHeading"[^>]*>مدارک شما در حال بررسی است<\/Text>/);
  expect(screen).not.toContain('مدارک شما در انتظار بررسی قرار دارد');
});
