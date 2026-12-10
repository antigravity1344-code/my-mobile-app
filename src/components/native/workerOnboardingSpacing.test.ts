import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('preserves the approved worker onboarding layout with owner-approved centered field values', () => {
  const screen = readFileSync(join(__dirname, 'WorkerOnboardingScreen.tsx'), 'utf8');
  expect(screen).toContain('<View style={styles.financeDisclosure}>');
  expect(screen.match(/financeDisclosure: \{([^}]*)\}/)?.[1]).toContain('marginBottom: 16');
  expect(screen.indexOf('style={styles.financeDisclosure}')).toBeLessThan(screen.indexOf('style={styles.label}'));

  const header = screen.match(/header: \{([^}]*)\}/)?.[1] ?? '';
  expect(header).toContain("alignItems: 'center'");
  expect(screen).toContain('style={styles.headerIcon}');
  const title = screen.match(/title: \{([^}]*)\}/)?.[1] ?? '';
  expect(title).toContain("textAlign: 'center'");
  expect(title).toContain("width: '100%'");
  expect(title).toContain('fontSize: 16');

  const input = screen.match(/input: \{([^}]*)\}/)?.[1] ?? '';
  expect(input).toContain("textAlign: 'center'");
  const inputInner = screen.match(/inputInner: \{([^}]*)\}/)?.[1] ?? '';
  expect(inputInner).toContain("textAlign: 'center'");
  const sheba = screen.match(/shebaInput: \{([^}]*)\}/)?.[1] ?? '';
  expect(sheba).toContain("writingDirection: 'ltr'");
  expect(sheba).toContain("textAlign: 'left'");

  const rate = screen.match(/financeDisclosureRateText: \{([^}]*)\}/)?.[1] ?? '';
  expect(rate).toContain("writingDirection: 'rtl'");
  expect(rate).toContain("textAlign: 'center'");
  const paragraph = screen.match(/financeDisclosureText: \{([^}]*)\}/)?.[1] ?? '';
  expect(paragraph).toContain("writingDirection: 'rtl'");
  expect(paragraph).toContain("textAlign: 'justify'");
  const finalLine = screen.match(/financeDisclosureFinalLine: \{([^}]*)\}/)?.[1] ?? '';
  expect(finalLine).toContain("writingDirection: 'rtl'");
  expect(finalLine).toContain("textAlign: 'right'");
  expect(screen).toContain('style={styles.financeDisclosureFinalLine}');

  expect(screen).toContain("if (user.status === 'PENDING_VERIFICATION' && !editingDocuments)");
  expect(screen).toContain("user.status === 'REJECTED' && (");
});
