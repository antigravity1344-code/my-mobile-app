import { useState } from 'react';
import { Text as NativeText, type TextProps, type TextStyle } from 'react-native';
import { containsPersianText, getVisibleText, shouldJustifyPersianText } from './typography';

function flattenTextStyle(style: unknown): TextStyle | undefined {
  if (Array.isArray(style)) {
    return style.reduce<TextStyle>((result, item) => Object.assign(result, flattenTextStyle(item)), {});
  }
  return style && typeof style === 'object' ? style as TextStyle : undefined;
}

/**
 * Shared text primitive for customer and worker screens.
 * Persian copy is justified only after native layout confirms that it spans 3+ lines.
 * Explicit centered and LTR text styles are always preserved.
 */
export function AppText({ children, style, onTextLayout, ...rest }: TextProps) {
  const visibleText = getVisibleText(children);
  const hasPersian = containsPersianText(children);
  const flattenedStyle = flattenTextStyle(style);
  const writingDirection = flattenedStyle?.writingDirection;
  const textAlign = flattenedStyle?.textAlign;
  const shouldMeasure = shouldJustifyPersianText(3, hasPersian, writingDirection, textAlign);
  const [justifiedText, setJustifiedText] = useState<string | null>(null);

  const handleTextLayout: NonNullable<TextProps['onTextLayout']> = event => {
    onTextLayout?.(event);
    if (!shouldMeasure) return;
    const shouldJustify = shouldJustifyPersianText(
      event.nativeEvent.lines.length,
      hasPersian,
      writingDirection,
      textAlign,
    );
    setJustifiedText(current => {
      const next = shouldJustify ? visibleText : null;
      return current === next ? current : next;
    });
  };

  const resolvedStyle = shouldMeasure && justifiedText === visibleText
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