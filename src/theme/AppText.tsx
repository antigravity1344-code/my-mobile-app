import { useState } from 'react';
import { Text as NativeText, StyleSheet, type TextProps } from 'react-native';
import { containsPersianText, getVisibleText, shouldJustifyPersianText, type TypographyRole } from './typography';

type AppTextProps = TextProps & { typographyRole: TypographyRole };

/**
 * Shared text primitive for customer and worker screens.
 * Persian copy is justified only after native layout confirms that it spans 3+ lines.
 * Headings, icon headings and non-prose data have explicit semantic roles.
 */
export function AppText({ children, style, onTextLayout, typographyRole, ...rest }: AppTextProps) {
  const visibleText = getVisibleText(children);
  const hasPersian = containsPersianText(children);
  const flattenedStyle = StyleSheet.flatten(style);
  const writingDirection = flattenedStyle?.writingDirection;
  const textAlign = flattenedStyle?.textAlign;
  const shouldMeasure = shouldJustifyPersianText(3, hasPersian, writingDirection, textAlign, typographyRole);
  const [justifiedText, setJustifiedText] = useState<string | null>(null);

  const handleTextLayout: NonNullable<TextProps['onTextLayout']> = event => {
    onTextLayout?.(event);
    if (!shouldMeasure) return;
    const shouldJustify = shouldJustifyPersianText(
      event.nativeEvent.lines.length,
      hasPersian,
      writingDirection,
      textAlign,
      typographyRole,
    );
    setJustifiedText(current => {
      const next = shouldJustify ? visibleText : null;
      return current === next ? current : next;
    });
  };

  const resolvedStyle = typographyRole === 'heading'
    ? [style, { textAlign: 'center' as const }]
    : shouldMeasure && justifiedText === visibleText
    ? [style, { textAlign: 'justify' as const, writingDirection: 'rtl' as const }]
    : style;

  return (
    <NativeText
      {...rest}
      style={resolvedStyle}
      onTextLayout={shouldMeasure || onTextLayout ? handleTextLayout : undefined}
    >
      {children}
    </NativeText>
  );
}