export interface PineEditorSettings {
  syntaxHighlight: boolean;
  minimap: boolean;
  lineGuide: boolean;
  wordWrap: boolean;
}

export const DEFAULT_PINE_EDITOR_SETTINGS: PineEditorSettings = {
  syntaxHighlight: true,
  minimap: true,
  lineGuide: false,
  wordWrap: false,
};

export type PineTokenKind =
  | "comment"
  | "string"
  | "keyword"
  | "builtin"
  | "number"
  | "plain";

export interface PineToken {
  text: string;
  kind: PineTokenKind;
}

const PINE_KEYWORDS = new Set([
  "indicator",
  "strategy",
  "library",
  "study",
  "plot",
  "plotshape",
  "plotchar",
  "plotcandle",
  "plotbar",
  "hline",
  "fill",
  "bgcolor",
  "barcolor",
  "if",
  "else",
  "for",
  "to",
  "by",
  "in",
  "while",
  "switch",
  "var",
  "varip",
  "const",
  "export",
  "import",
  "type",
  "method",
  "and",
  "or",
  "not",
  "int",
  "float",
  "bool",
  "string",
  "color",
  "series",
  "simple",
  "input",
  "ta",
  "math",
  "str",
  "array",
  "matrix",
  "map",
  "line",
  "label",
  "box",
  "table",
  "request",
  "alertcondition",
  "alert",
]);

const PINE_BUILTINS = new Set([
  "open",
  "high",
  "low",
  "close",
  "volume",
  "time",
  "timenow",
  "hl2",
  "hlc3",
  "ohlc4",
  "hlcc4",
  "bar_index",
  "na",
  "true",
  "false",
  "overlay",
  "title",
  "shorttitle",
  "linewidth",
  "linestyle",
]);

const TOKEN_PATTERN =
  /\/\/.*$|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[^A-Za-z0-9_"'/\s]+|\s+|\//g;

/** Tokenize a single Pine Script line with TradingView-aligned syntax classes. */
export function tokenizePineLine(line: string): PineToken[] {
  if (!line) return [];
  const tokens: PineToken[] = [];
  const matches = line.match(TOKEN_PATTERN);
  if (!matches) return [{ text: line, kind: "plain" }];
  for (const part of matches) {
    if (part.startsWith("//")) {
      tokens.push({ text: part, kind: "comment" });
    } else if (
      (part.startsWith("\"") && part.endsWith("\"")) ||
      (part.startsWith("'") && part.endsWith("'"))
    ) {
      tokens.push({ text: part, kind: "string" });
    } else if (/^\d/.test(part)) {
      tokens.push({ text: part, kind: "number" });
    } else if (PINE_KEYWORDS.has(part)) {
      tokens.push({ text: part, kind: "keyword" });
    } else if (PINE_BUILTINS.has(part)) {
      tokens.push({ text: part, kind: "builtin" });
    } else {
      tokens.push({ text: part, kind: "plain" });
    }
  }
  return tokens;
}
