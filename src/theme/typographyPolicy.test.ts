import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const files: string[] = [];
function walk(directory: string) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (full.endsWith('.tsx') && !full.endsWith('.test.tsx')) files.push(full);
  }
}
walk(join(root, 'src'));
files.push(join(root, 'App.customer.tsx'), join(root, 'App.worker.tsx'));
const allowed = new Set(['heading', 'paragraph', 'iconHeading', 'preserve']);

describe('global customer and worker typography policy', () => {
  it('requires every screen Text to use AppText with an explicit semantic role', () => {
    const violations: string[] = [];
    let count = 0;
    for (const file of files) {
      if (file.endsWith('AppText.tsx')) continue;
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      let usesShared = false;
      let usesText = false;
      function visit(node: ts.Node) {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
          const b = node.importClause?.namedBindings;
          if (b && ts.isNamedImports(b)) {
            if (node.moduleSpecifier.text === 'react-native' && b.elements.some(e => (e.propertyName ?? e.name).text === 'Text')) violations.push(relative(root, file) + ': native Text import');
            if (node.moduleSpecifier.text.endsWith('/AppText') && b.elements.some(e => e.propertyName?.text === 'AppText' && e.name.text === 'Text')) usesShared = true;
          }
        }
        if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(source) === 'Text') {
          usesText = true;
          count++;
          const role = node.attributes.properties.find(a => ts.isJsxAttribute(a) && a.name.getText(source) === 'typographyRole');
          if (!role || !ts.isJsxAttribute(role) || !role.initializer || !ts.isStringLiteral(role.initializer) || !allowed.has(role.initializer.text)) violations.push(relative(root, file) + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1) + ': missing/invalid typography role');
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
      if (usesText && !usesShared) violations.push(relative(root, file) + ': Text not using AppText');
    }
    expect(count).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('applies center only to standalone headings and uses actual layout for prose', () => {
    const text = readFileSync(join(root, 'src/theme/AppText.tsx'), 'utf8');
    expect(text).toContain("typographyRole === 'heading'");
    expect(text).toContain("textAlign: 'center'");
    expect(text).toContain('event.nativeEvent.lines.length');
    expect(text).toContain("textAlign: 'justify'");
    expect(text).toContain('StyleSheet.flatten(style)');
    const p = readFileSync(join(root, 'src/theme/primitives.tsx'), 'utf8');
    expect(p.match(/typographyRole="heading"/g)).toHaveLength(2);
  });

  it('preserves icon headings, long centered descriptions and the IBAN input exception', () => {
    const compliance = readFileSync(join(root, 'src/components/native/WorkerComplianceScreen.tsx'), 'utf8');
    const onboarding = readFileSync(join(root, 'src/components/native/WorkerOnboardingScreen.tsx'), 'utf8');
    const bank = readFileSync(join(root, 'src/components/native/WorkerBankDetailsScreen.tsx'), 'utf8');
    expect(compliance).toMatch(/styles\.title[^\n]*typographyRole="iconHeading"/);
    expect(onboarding).toMatch(/styles\.statusDesc[^\n]*typographyRole="paragraph"/);
    expect(onboarding).toMatch(/styles\.financeDisclosureTitle[^\n]*typographyRole="heading"/);
    expect(bank).toContain("shebaInput: { textAlign: 'left', writingDirection: 'ltr' }");
    expect(bank).toContain('maxLength={26} style={[styles.input, styles.shebaInput]}');
  });
});
