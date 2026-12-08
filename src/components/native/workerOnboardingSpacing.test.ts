import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('separates the finance disclosure card from the specialist registration fields', () => {
  const screen = readFileSync(join(__dirname, 'WorkerOnboardingScreen.tsx'), 'utf8');
  expect(screen).toContain('<View style={styles.financeDisclosure}>');
  expect(screen.match(/financeDisclosure: \{([^}]*)\}/)?.[1]).toContain('marginBottom: 16');
  expect(screen.indexOf('style={styles.financeDisclosure}')).toBeLessThan(screen.indexOf('نام و نام خانوادگی کامل:'));
});
