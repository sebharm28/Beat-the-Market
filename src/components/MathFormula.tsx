import katex from 'katex';
import { Fragment, useMemo } from 'react';

interface MathFormulaProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

export function MathFormula({ latex, displayMode = false, className = '' }: MathFormulaProps) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return latex;
    }
  }, [latex, displayMode]);

  return (
    <span className={className} dangerouslySetInnerHTML={{ __html: html }} aria-label={latex} />
  );
}

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Renders text containing inline `$...$` LaTeX segments via KaTeX.
 */
export function MathText({ text, className }: MathTextProps) {
  const segments = useMemo(() => {
    const parts: { type: 'text' | 'math'; value: string }[] = [];
    const regex = /\$([^$]+)\$/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null = regex.exec(text);

    while (match !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: 'text', value: text.slice(lastIndex, match.index) });
      }
      parts.push({ type: 'math', value: match[1]! });
      lastIndex = match.index + match[0].length;
      match = regex.exec(text);
    }

    if (lastIndex < text.length) {
      parts.push({ type: 'text', value: text.slice(lastIndex) });
    }
    return parts;
  }, [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.type === 'math' ? (
          <MathFormula key={idx} latex={seg.value} />
        ) : (
          <Fragment key={idx}>{seg.value}</Fragment>
        ),
      )}
    </span>
  );
}
