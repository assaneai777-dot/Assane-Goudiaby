import React, { useMemo, useState } from "react";
import katex from "katex";
import { Check, Code2, Copy } from "lucide-react";

type Segment =
  | { kind: "text"; value: string }
  | { kind: "inline-math"; value: string }
  | { kind: "block-math"; value: string }
  | { kind: "code-block"; lang: string; value: string };

const CODE_BLOCK_REGEX = /```([a-zA-Z0-9_+#.-]*)[ \t]*\n?([\s\S]*?)```/g;

const MATH_TOKEN_REGEX =
  /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\\begin\{(?:cases|aligned|pmatrix|bmatrix|matrix)\}[\s\S]+?\\end\{(?:cases|aligned|pmatrix|bmatrix|matrix)\}|\$(?!\s)[^$\n]+?(?<!\s)\$)/g;

/**
 * Masque proprement tout délimiteur mathématique encore ouvert pendant le streaming SSE
 * ($$, \[, \( ou $) afin de ne jamais afficher de symboles bruts à l'élève.
 */
function maskUnclosedStreamingMath(raw: string): string {
  let text = raw;

  const openParen = text.lastIndexOf("\\(");
  const closeParen = text.lastIndexOf("\\)");
  if (openParen > closeParen) {
    text = text.slice(0, openParen) + " ...";
  }

  const openBracket = text.lastIndexOf("\\[");
  const closeBracket = text.lastIndexOf("\\]");
  if (openBracket > closeBracket) {
    text = text.slice(0, openBracket) + " ...";
  }

  const doubleDollarMatches = Array.from(text.matchAll(/(?<!\\)\$\$/g));
  if (doubleDollarMatches.length % 2 === 1) {
    const lastIdx = doubleDollarMatches[doubleDollarMatches.length - 1].index ?? -1;
    if (lastIdx >= 0) {
      text = text.slice(0, lastIdx) + " ...";
    }
  }

  const lastNewline = text.lastIndexOf("\n");
  const tailLine = text.slice(lastNewline + 1);
  const tailWithoutDouble = tailLine.replace(/(?<!\\)\$\$/g, "  ");
  const singleDollars = Array.from(tailWithoutDouble.matchAll(/(?<!\\)\$(?!\s)/g));
  const closingDollars = Array.from(tailWithoutDouble.matchAll(/(?<!\\)(?<!\s)\$/g));
  const allSingle = Array.from(tailWithoutDouble.matchAll(/(?<!\\)\$/g));
  if (allSingle.length % 2 === 1 && (singleDollars.length > 0 || closingDollars.length > 0)) {
    const lastSinglePos = allSingle[allSingle.length - 1].index ?? -1;
    if (lastSinglePos >= 0) {
      const globalPos = lastNewline + 1 + lastSinglePos;
      text = text.slice(0, globalPos) + " ...";
    }
  }

  return text;
}

function tokenizeNonCodeText(raw: string): Segment[] {
  if (!raw) return [];

  const safeText = maskUnclosedStreamingMath(raw);
  const segments: Segment[] = [];
  let lastIndex = 0;

  for (const match of safeText.matchAll(MATH_TOKEN_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      segments.push({ kind: "text", value: safeText.slice(lastIndex, idx) });
    }
    const token = match[0];
    if (token.startsWith("$$") && token.endsWith("$$")) {
      segments.push({ kind: "block-math", value: token.slice(2, -2).trim() });
    } else if (token.startsWith("\\[") && token.endsWith("\\]")) {
      segments.push({ kind: "block-math", value: token.slice(2, -2).trim() });
    } else if (token.startsWith("\\begin{")) {
      segments.push({ kind: "block-math", value: token.trim() });
    } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
      segments.push({ kind: "inline-math", value: token.slice(2, -2).trim() });
    } else if (token.startsWith("$") && token.endsWith("$")) {
      segments.push({ kind: "inline-math", value: token.slice(1, -1).trim() });
    } else {
      segments.push({ kind: "text", value: token });
    }
    lastIndex = idx + token.length;
  }

  if (lastIndex < safeText.length) {
    segments.push({ kind: "text", value: safeText.slice(lastIndex) });
  }

  return segments;
}

function tokenizeMathAndCode(raw: string): Segment[] {
  if (!raw) return [];
  const normalized = raw.replace(/\r\n/g, "\n");
  const segments: Segment[] = [];
  let lastIdx = 0;

  for (const match of normalized.matchAll(CODE_BLOCK_REGEX)) {
    const idx = match.index ?? 0;
    if (idx > lastIdx) {
      segments.push(...tokenizeNonCodeText(normalized.slice(lastIdx, idx)));
    }
    segments.push({
      kind: "code-block",
      lang: (match[1] || "code").trim(),
      value: (match[2] || "").replace(/^\n+|\n+$/g, ""),
    });
    lastIdx = idx + match[0].length;
  }

  if (lastIdx < normalized.length) {
    segments.push(...tokenizeNonCodeText(normalized.slice(lastIdx)));
  }

  return segments;
}

function renderKatexHtml(expr: string, displayMode: boolean): string {
  const sanitized = expr
    .replace(/[<>]/g, (ch) => (ch === "<" ? "\\lt " : "\\gt "))
    .replace(/\\IN\b/g, "\\mathbb{N}")
    .replace(/\\IR\b/g, "\\mathbb{R}");

  return katex.renderToString(sanitized, {
    displayMode,
    throwOnError: false,
    strict: false,
    trust: false,
  });
}

function renderStyledPlainLine(line: string, keyPrefix: string): React.ReactNode {
  const headingMatch = line.match(
    /^((?:Exercice(?:\s+\d+)?|Problème(?:\s+\d+)?|Devoir(?:\s+n°?\d+)?|Correction|Indications?|Méthode|Remarque|Rappel|Conclusion|Réponse|Questions?|Données|Application)\s*:?)(.*)$/i
  );
  if (headingMatch && headingMatch[1].includes(":")) {
    return (
      <span key={keyPrefix} className="inline">
        <span className="font-display font-bold underline decoration-sky-600/50 underline-offset-4 text-slate-900 dark:text-white">
          {headingMatch[1]}
        </span>
        {headingMatch[2]}
      </span>
    );
  }

  const numberedMatch = line.match(
    /^(\s*(?:\d+(?:-\d+)*[)-]|\d+\.|[a-z]\)|[IVX]+\.)\s+)(.*)$/
  );
  if (numberedMatch) {
    return (
      <span key={keyPrefix} className="inline">
        <span className="font-semibold text-slate-900 dark:text-white">
          {numberedMatch[1]}
        </span>
        {numberedMatch[2]}
      </span>
    );
  }

  return <React.Fragment key={keyPrefix}>{line}</React.Fragment>;
}

const CodeBlockView: React.FC<{ lang: string; code: string }> = ({ lang, code }) => {
  const [copied, setCopied] = useState(false);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  }

  return (
    <div className="my-2.5 rounded-xl overflow-hidden border border-slate-700 bg-slate-950 text-slate-100 shadow-sm">
      <div className="px-3.5 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-mono-tabular text-sky-400 uppercase tracking-wide">
          <Code2 className="w-3.5 h-3.5" />
          {lang || "code"}
        </span>
        <button
          type="button"
          onClick={copyCode}
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              Copié
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Copier le code
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono-tabular overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
};

export const MathText: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = "" }) => {
  const segments = useMemo(() => tokenizeMathAndCode(text), [text]);

  return (
    <div className={`math-prose leading-relaxed break-words ${className}`}>
      {segments.map((seg, i) => {
        if (seg.kind === "code-block") {
          return <CodeBlockView key={i} lang={seg.lang} code={seg.value} />;
        }
        if (seg.kind === "block-math") {
          const html = renderKatexHtml(seg.value, true);
          return (
            <div
              key={i}
              className="my-2.5 overflow-x-auto py-1 text-center"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        if (seg.kind === "inline-math") {
          const html = renderKatexHtml(seg.value, false);
          return (
            <span
              key={i}
              className="inline-block align-middle mx-0.5"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        const lines = seg.value.split("\n");
        return (
          <React.Fragment key={i}>
            {lines.map((ln, lIdx) => (
              <React.Fragment key={`${i}-${lIdx}`}>
                {renderStyledPlainLine(ln, `${i}-${lIdx}`)}
                {lIdx < lines.length - 1 && <br />}
              </React.Fragment>
            ))}
          </React.Fragment>
        );
      })}
    </div>
  );
};
