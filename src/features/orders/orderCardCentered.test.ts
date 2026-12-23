import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// UX (11 Oct 2026): order cards in «سفارش‌های من» are centre-aligned.
const src = readFileSync(join(__dirname, 'components', 'OrderCard.tsx'), 'utf8');
const style = (name: string) => {
  const m = src.match(new RegExp(`\\n  ${name}: \\{([^}]*)\\}`));
  expect(m, name).not.toBeNull();
  return m![1];
};

describe('OrderCard text is centred', () => {
  it('text lines use textAlign center', () => {
    for (const s of ['serviceTitle', 'serviceSubtitle', 'specText', 'cleanerName', 'cleanerRole', 'priceLabel', 'priceValue']) {
      expect(style(s), s).toContain("textAlign: 'center'");
    }
    expect(src).not.toContain("textAlign: 'right'");
  });
  it('icon+text groups and rows are centred as groups', () => {
    for (const s of ['headerRow', 'specsContainer', 'cleanerStrip']) expect(style(s), s).toContain("justifyContent: 'center'");
    for (const s of ['serviceRow', 'priceWrap']) expect(style(s), s).toContain("alignItems: 'center'");
  });
  it('shows the price above evenly sized actions', () => {
    expect(style('footerRow')).not.toContain('flexDirection');
    expect(style('actionBtn')).toContain('flex: 1');
    expect(style('actionsWrap')).toContain("flexDirection: 'row-reverse'");
  });
});

it('centres the orders screen heading while keeping refresh available', () => {
  const screen = readFileSync(join(__dirname, 'components', 'OrdersScreen.tsx'), 'utf8');
  expect(screen).toContain('<Text style={styles.title} typographyRole="heading">سفارش‌های من</Text>');
  expect(screen.match(/\n  title: \{([^}]*)\}/)?.[1]).toContain("textAlign: 'center'");
  expect(screen.match(/\n  headerTitleCol: \{([^}]*)\}/)?.[1]).toContain("alignItems: 'center'");
  expect(screen).toContain('<View pointerEvents="none" style={styles.headerSpacer} />');
  expect(screen).toContain('headerSpacer: { width: 44, flexShrink: 0 }');
  expect(screen.match(/\n  refreshBtn: \{([^}]*)\}/)?.[1]).toContain('width: 44');
  expect(screen).toContain('onPress={() => void refreshOrders()}');
});

it('places the full subtitle below the refresh row', () => {
  const screen = readFileSync(join(__dirname, 'components', 'OrdersScreen.tsx'), 'utf8');
  expect(screen).toMatch(/<\/Pressable>\s*<\/View>\s*<Text style=\{styles.subtitle\} typographyRole="paragraph">پیگیری وضعیت زنده، مشاهده فاکتورها و ارسال بازخورد<\/Text>/);
  expect(screen.match(/\n  header: \{([^}]*)\}/)?.[1]).not.toContain('flexDirection');
});
