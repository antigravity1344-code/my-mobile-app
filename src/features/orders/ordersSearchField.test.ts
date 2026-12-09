import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('keeps the short Persian search hint vertically centered', () => {
  const src = readFileSync(join(__dirname, 'components', 'OrdersScreen.tsx'), 'utf8');
  expect(src).toContain('placeholder="جستجوی خدمت، محله یا..."');
  const inputStyle = src.match(/\n  searchInput: \{([^}]*)\}/)?.[1];
  expect(inputStyle).toContain("textAlignVertical: 'center'");
  expect(inputStyle).toContain('height: 42');
  expect(inputStyle).toContain('paddingVertical: 0');
  expect(src).toContain('onChangeText={setSearchQuery}');
});
