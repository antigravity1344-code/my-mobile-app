import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const sourceFiles: string[] = [];
function walk(directory: string) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!['node_modules', '.git', 'android', 'ios'].includes(entry.name)) walk(full);
    } else if (full.endsWith('.tsx') && !full.endsWith('.test.tsx')) sourceFiles.push(full);
  }
}
walk(join(root, 'src'));
sourceFiles.push(join(root, 'App.customer.tsx'), join(root, 'App.worker.tsx'));

const isCenteredHeading = (key: string) => /(?:title|heading)$/i.test(key) && !/subtitle$/i.test(key)
  || ['section', 'fieldLabel', 'inputLabel', 'formLabel'].includes(key);
function styleRefs(expression: ts.Expression): string[] {
  const refs: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) refs.push(node.expression.text + '|' + node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(expression);
  return refs;
}
function propertyName(name: ts.PropertyName, source: ts.SourceFile): string {
  return name.getText(source).replace(/^['"]|['"]$/g, '');
}

describe('global customer and worker typography policy', () => {
  it('routes all screen Text elements through the shared AppText primitive', () => {
    const violations: string[] = [];
    for (const file of sourceFiles) {
      const content = readFileSync(file, 'utf8');
      const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      let hasTextJsx = false;
      let hasSharedText = false;
      function visit(node: ts.Node) {
        if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName) && node.tagName.text === 'Text') hasTextJsx = true;
        if (ts.isImportDeclaration(node) && node.moduleSpecifier.text.endsWith('/AppText')) {
          const bindings = node.importClause?.namedBindings;
          if (bindings && ts.isNamedImports(bindings)) hasSharedText ||= bindings.elements.some(element => element.propertyName?.text === 'AppText' && element.name.text === 'Text');
        }
        if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === 'react-native') {
          const bindings = node.importClause?.namedBindings;
          if (bindings && ts.isNamedImports(bindings) && bindings.elements.some(element => element.name.text === 'Text' && !element.propertyName)) violations.push(relative(root, file) + ': direct React Native Text import');
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
      if (hasTextJsx && !hasSharedText) violations.push(relative(root, file) + ': JSX Text does not use AppText');
    }
    expect(violations).toEqual([]);
  });

  it('centers every semantic heading and form-label style used by Text', () => {
    const violations: string[] = [];
    for (const file of sourceFiles) {
      const content = readFileSync(file, 'utf8');
      const source = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const references = new Map<string, Set<string>>();
      const textExpressions = new Map<string, ts.Expression[]>();
      function visit(node: ts.Node) {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          const tag = ts.isIdentifier(node.tagName) ? node.tagName.text : 'other';
          const style = node.attributes.properties.find(attribute => ts.isJsxAttribute(attribute) && attribute.name.getText(source) === 'style');
          if (style && ts.isJsxAttribute(style) && style.initializer && ts.isJsxExpression(style.initializer) && style.initializer.expression) {
            const expression = style.initializer.expression;
            for (const ref of styleRefs(expression)) {
              const key = ref.slice(ref.indexOf('|') + 1);
              if (!isCenteredHeading(key)) continue;
              const tags = references.get(ref) ?? new Set<string>();
              tags.add(tag);
              references.set(ref, tags);
              if (tag === 'Text') {
                const items = textExpressions.get(ref) ?? [];
                items.push(expression);
                textExpressions.set(ref, items);
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
      function visitStyles(node: ts.Node) {
        if (ts.isCallExpression(node) && node.expression.getText(source) === 'StyleSheet.create' && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0]) && ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
          const variable = node.parent.name.text;
          for (const property of node.arguments[0].properties) {
            if (!ts.isPropertyAssignment(property) || !ts.isObjectLiteralExpression(property.initializer)) continue;
            const key = propertyName(property.name, source);
            const ref = variable + '|' + key;
            if (!isCenteredHeading(key) || !references.get(ref)?.has('Text')) continue;
            const tags = references.get(ref)!;
            const alignment = property.initializer.properties.find(item => ts.isPropertyAssignment(item) && item.name.getText(source) === 'textAlign');
            const styleIsCentered = !!alignment && ts.isPropertyAssignment(alignment) && alignment.initializer.getText(source).replace(/['"]/g, '') === 'center';
            if ([...tags].some(tag => tag !== 'Text')) {
              for (const expression of textExpressions.get(ref) ?? []) if (!styleIsCentered && !/textAlign\s*:\s*['"]center['"]/.test(expression.getText(source))) violations.push(relative(root, file) + ': mixed-use ' + ref + ' needs a centered Text override');
            } else if (!styleIsCentered) {
              violations.push(relative(root, file) + ': ' + ref + ' is not centered');
            }
          }
        }
        ts.forEachChild(node, visitStyles);
      }
      visitStyles(source);
    }
    expect(violations).toEqual([]);
  });

  it('keeps the shared page and section heading primitives centered', () => {
    const primitives = readFileSync(join(root, 'src/theme/primitives.tsx'), 'utf8');
    expect(primitives).toContain("fontSize: 22, color: colors.text, textAlign: 'center'");
    expect(primitives).toContain("fontSize: 16, color: colors.text, textAlign: 'center'");
  });
});