import { createHash } from "node:crypto";

const CJK_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f]/u;
const NON_ASCII_PATTERN = /[^\x00-\x7f]/u;
const IDENTIFIER_PATTERN = /[$_\p{ID_Start}][$_\p{ID_Continue}]*/gu;
const LEGACY_BASELINE_FINDING_CODES = new Set([
  "banned-term",
  "comment-language",
  "line-hard",
  "line-target",
]);

export function countLines(source) {
  if (source.length === 0) return 0;
  const newlineCount = (source.match(/\n/g) ?? []).length;
  return source.endsWith("\n") ? newlineCount : newlineCount + 1;
}

function normalizedPath(relativePath) {
  return relativePath.replaceAll("\\", "/").replace(/^\.\//, "");
}

function pathSegments(relativePath) {
  return normalizedPath(relativePath).split("/").filter(Boolean);
}

function isTestPath(relativePath, policy) {
  const segments = pathSegments(relativePath).map((segment) => segment.toLowerCase());
  const fileName = segments.at(-1) ?? "";
  return segments.some((segment) => policy.testDirectories.includes(segment)) ||
    policy.testFileMarkers.some((marker) => fileName.includes(marker));
}

function isExemptPath(relativePath, policy) {
  const segments = pathSegments(relativePath).map((segment) => segment.toLowerCase());
  const fileName = segments.at(-1) ?? "";
  return segments.some((segment) => policy.exemptDirectories.includes(segment)) ||
    policy.generatedFileMarkers.some((marker) => fileName.includes(marker));
}

export function getLinePolicy(relativePath, config) {
  const policy = config.lineCount;
  const exempt = isExemptPath(relativePath, policy);
  const test = isTestPath(relativePath, policy);
  return {
    exempt,
    test,
    target: policy.target,
    maximum: exempt ? null : test ? policy.testHard : policy.hard,
  };
}

function rawRustStringEnd(source, start) {
  const match = /^(?:br|r)(#{0,16})"/.exec(source.slice(start));
  if (!match) return null;
  const closing = `"${match[1]}`;
  const contentStart = start + match[0].length;
  const closeAt = source.indexOf(closing, contentStart);
  return closeAt < 0 ? source.length : closeAt + closing.length;
}

function skipQuotedString(source, start, quote) {
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === "\\") {
      index += 2;
      continue;
    }
    if (source[index] === quote) return index + 1;
    index += 1;
  }
  return source.length;
}

const REGEX_PRECEDER_KEYWORDS = new Set([
  "await",
  "case",
  "delete",
  "do",
  "else",
  "in",
  "instanceof",
  "new",
  "of",
  "return",
  "throw",
  "typeof",
  "void",
  "yield",
]);
const REGEX_CONTROL_PAREN_KEYWORDS = new Set(["catch", "for", "if", "switch", "while", "with"]);

function isRegexLiteralStart(source, start) {
  let previous = start - 1;
  while (previous >= 0 && /\s/.test(source[previous])) previous -= 1;
  if (previous < 0) return true;

  if ("([{=,:;!&|?+-*%^~<>".includes(source[previous])) return true;
  if (source[previous] === ")") {
    let parenDepth = 0;
    for (let index = previous; index >= 0; index -= 1) {
      if (source[index] === ")") parenDepth += 1;
      else if (source[index] === "(") {
        parenDepth -= 1;
        if (parenDepth === 0) {
          const controlWord = /([$_\p{ID_Start}][$_\p{ID_Continue}]*)\s*$/u
            .exec(source.slice(0, index))?.[1];
          if (REGEX_CONTROL_PAREN_KEYWORDS.has(controlWord)) return true;
          break;
        }
      }
    }
  }
  const previousWord = /([$_\p{ID_Start}][$_\p{ID_Continue}]*)\s*$/u
    .exec(source.slice(0, start))?.[1];
  return REGEX_PRECEDER_KEYWORDS.has(previousWord);
}

function findRegexLiteralEnd(source, start) {
  let inCharacterClass = false;
  let escaped = false;

  for (let index = start + 1; index < source.length; index += 1) {
    const character = source[index];
    if (character === "\n" || character === "\r") return null;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      continue;
    }
    if (character === "[") {
      inCharacterClass = true;
      continue;
    }
    if (character === "]") {
      inCharacterClass = false;
      continue;
    }
    if (character === "/" && !inCharacterClass) {
      let end = index + 1;
      while (/[A-Za-z]/.test(source[end] ?? "")) end += 1;
      return end;
    }
  }

  return null;
}

function findTemplateExpressionEnd(source, start) {
  let braceDepth = 0;
  let index = start;

  while (index < source.length) {
    const character = source[index];
    const next = source[index + 1];

    if (character === "'" || character === "\"") {
      index = skipQuotedString(source, index, character);
      continue;
    }
    if (character === "`") {
      index = readTemplateLiteral(source, index).end;
      continue;
    }
    if (character === "/" && next === "/") {
      const newline = source.indexOf("\n", index + 2);
      index = newline < 0 ? source.length : newline + 1;
      continue;
    }
    if (character === "/" && next === "*") {
      const close = source.indexOf("*/", index + 2);
      index = close < 0 ? source.length : close + 2;
      continue;
    }
    if (character === "/" && isRegexLiteralStart(source, index)) {
      const regexEnd = findRegexLiteralEnd(source, index);
      if (regexEnd !== null) {
        index = regexEnd;
        continue;
      }
    }
    if (character === "{") braceDepth += 1;
    else if (character === "}") {
      if (braceDepth === 0) return index;
      braceDepth -= 1;
    }
    index += 1;
  }

  return -1;
}

function readTemplateLiteral(source, start) {
  const expressions = [];
  let index = start + 1;

  while (index < source.length) {
    if (source[index] === "\\") {
      index += 2;
      continue;
    }
    if (source[index] === "`") return { end: index + 1, expressions };
    if (source[index] === "$" && source[index + 1] === "{") {
      const expressionStart = index + 2;
      const expressionEnd = findTemplateExpressionEnd(source, expressionStart);
      if (expressionEnd < 0) return { end: source.length, expressions };
      expressions.push({ start: expressionStart, end: expressionEnd });
      index = expressionEnd + 1;
      continue;
    }
    index += 1;
  }

  return { end: source.length, expressions };
}

function rustCharLiteralEnd(source, start) {
  if (source[start + 1] === "\\") {
    let escaped = false;
    for (let index = start + 2; index < Math.min(source.length, start + 24); index += 1) {
      const character = source[index];
      if (character === "\n") return null;
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === "'") return index + 1;
    }
    return null;
  }

  const codePoint = source.codePointAt(start + 1);
  if (codePoint === undefined) return null;
  const width = codePoint > 0xffff ? 2 : 1;
  return source[start + 1 + width] === "'" ? start + 2 + width : null;
}

function analyzeCommentsAndCode(source, extension) {
  const comments = [];
  const code = source.split("").map((character) => character === "\n" ? "\n" : " ");
  const isRust = extension === ".rs";
  let index = 0;
  let line = 1;

  while (index < source.length) {
    const character = source[index];
    const next = source[index + 1];

    if (character === "\n") {
      line += 1;
      index += 1;
      continue;
    }

    if (isRust && (character === "r" || (character === "b" && next === "r"))) {
      const end = rawRustStringEnd(source, index);
      if (end !== null) {
        for (; index < end; index += 1) {
          if (source[index] === "\n") line += 1;
        }
        continue;
      }
    }

    if (character === "`" && /\.(?:[cm]?js|[cm]?ts|jsx|tsx)$/.test(extension)) {
      const template = readTemplateLiteral(source, index);
      for (const expression of template.expressions) {
        const expressionSource = source.slice(expression.start, expression.end);
        const analyzed = analyzeCommentsAndCode(expressionSource, extension);
        for (let offset = 0; offset < analyzed.code.length; offset += 1) {
          code[expression.start + offset] = analyzed.code[offset];
        }
        const lineOffset = (source.slice(0, expression.start).match(/\n/g) ?? []).length;
        comments.push(...analyzed.comments.map((comment) => ({
          ...comment,
          line: comment.line + lineOffset,
        })));
      }
      line += (source.slice(index, template.end).match(/\n/g) ?? []).length;
      index = template.end;
      continue;
    }

    if (character === "/" && next === "/") {
      const commentLine = line;
      index += 2;
      const start = index;
      while (index < source.length && source[index] !== "\n") index += 1;
      comments.push({ line: commentLine, text: source.slice(start, index) });
      continue;
    }

    if (character === "/" && next === "*") {
      const commentLine = line;
      index += 2;
      const start = index;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        if (source[index] === "\n") line += 1;
        index += 1;
      }
      comments.push({ line: commentLine, text: source.slice(start, index) });
      index = Math.min(source.length, index + 2);
      continue;
    }

    if (!isRust && character === "/" && isRegexLiteralStart(source, index)) {
      const regexEnd = findRegexLiteralEnd(source, index);
      if (regexEnd !== null) {
        for (; index < regexEnd; index += 1) {
          if (source[index] === "\n") line += 1;
        }
        continue;
      }
    }

    if (character === "'" && isRust) {
      const end = rustCharLiteralEnd(source, index);
      if (end !== null) {
        index = end;
        continue;
      }
      code[index] = character;
      index += 1;
      continue;
    }

    if (character === "'" || character === "\"" || character === "`") {
      const quote = character;
      index += 1;
      let escaped = false;
      while (index < source.length) {
        const stringCharacter = source[index];
        if (stringCharacter === "\n") line += 1;
        if (escaped) {
          escaped = false;
        } else if (stringCharacter === "\\") {
          escaped = true;
        } else if (stringCharacter === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      continue;
    }

    code[index] = character;
    index += 1;
  }

  return { comments, code: code.join("") };
}

function isJsxTagStart(source, index) {
  if (source[index] !== "<") return false;
  const next = source[index + 1];
  if (next === ">") return true;
  if (next === "/") return source[index + 2] === ">" || /[$_\p{ID_Start}]/u.test(source[index + 2] ?? "");
  return /[$_\p{ID_Start}]/u.test(next ?? "");
}

function findJsxTagEnd(source, start) {
  let braceDepth = 0;
  for (let index = start + 1; index < source.length; index += 1) {
    if (source[index] === "{") braceDepth += 1;
    else if (source[index] === "}") braceDepth = Math.max(0, braceDepth - 1);
    else if (source[index] === ">" && braceDepth === 0) return index;
  }
  return -1;
}

function findJsxExpressionEnd(source, start) {
  let braceDepth = 0;
  for (let index = start + 1; index < source.length; index += 1) {
    if (source[index] === "{") braceDepth += 1;
    else if (source[index] === "}") {
      if (braceDepth === 0) return index;
      braceDepth -= 1;
    }
  }
  return -1;
}

function maskJsxTagExpressions(source, tagStart, tagEnd, masked) {
  let index = tagStart + 1;
  while (index < tagEnd) {
    if (source[index] !== "{") {
      index += 1;
      continue;
    }

    const expressionEnd = findJsxExpressionEnd(source, index);
    if (expressionEnd < 0 || expressionEnd > tagEnd) {
      index += 1;
      continue;
    }

    const expression = source.slice(index + 1, expressionEnd);
    const maskedExpression = maskJsxDisplayText(expression);
    for (let offset = 0; offset < maskedExpression.length; offset += 1) {
      masked[index + 1 + offset] = maskedExpression[offset];
    }
    index = expressionEnd + 1;
  }
}

function maskJsxDisplayText(source) {
  const masked = source.split("");
  let index = 0;
  let jsxDepth = 0;

  while (index < source.length) {
    if (jsxDepth === 0) {
      if (!isJsxTagStart(source, index)) {
        index += 1;
        continue;
      }

      const tagEnd = findJsxTagEnd(source, index);
      if (tagEnd < 0) {
        index += 1;
        continue;
      }
      const closingTag = source[index + 1] === "/";
      const selfClosingTag = source.slice(index, tagEnd).trimEnd().endsWith("/");
      if (!closingTag) maskJsxTagExpressions(source, index, tagEnd, masked);
      if (!closingTag && !selfClosingTag) jsxDepth = 1;
      index = tagEnd + 1;
      continue;
    }

    const character = source[index];
    if (character === "{") {
      const expressionEnd = findJsxExpressionEnd(source, index);
      if (expressionEnd < 0) {
        index += 1;
        continue;
      }

      const expression = source.slice(index + 1, expressionEnd);
      const maskedExpression = maskJsxDisplayText(expression);
      for (let offset = 0; offset < maskedExpression.length; offset += 1) {
        masked[index + 1 + offset] = maskedExpression[offset];
      }
      index = expressionEnd + 1;
      continue;
    }

    if (character === "<") {
      if (!isJsxTagStart(source, index)) {
        masked[index] = " ";
        index += 1;
        continue;
      }

      const tagEnd = findJsxTagEnd(source, index);
      if (tagEnd < 0) {
        masked[index] = " ";
        index += 1;
        continue;
      }
      const closingTag = source[index + 1] === "/";
      const selfClosingTag = source.slice(index, tagEnd).trimEnd().endsWith("/");
      if (!closingTag) maskJsxTagExpressions(source, index, tagEnd, masked);
      if (closingTag) jsxDepth = Math.max(0, jsxDepth - 1);
      else if (!selfClosingTag) jsxDepth += 1;
      index = tagEnd + 1;
      continue;
    }

    if (character !== "\n") masked[index] = " ";
    index += 1;
  }

  return masked.join("");
}

function hasNonAsciiIdentifier(code, extension) {
  const scanSource = extension === ".tsx" || extension === ".jsx" ? maskJsxDisplayText(code) : code;
  for (const match of scanSource.matchAll(IDENTIFIER_PATTERN)) {
    if (NON_ASCII_PATTERN.test(match[0])) return true;
  }
  return false;
}

function escapeRegExp(value) {
  return value.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
}

function finding(code, severity, message, line) {
  return line === undefined ? { code, severity, message } : { code, severity, message, line };
}

function exactBaselineSuppressions(relativePath, source, baseline) {
  if (baseline?.schemaVersion !== 1 || !Array.isArray(baseline.entries)) return new Set();
  const entries = baseline.entries.filter((entry) => entry.path === relativePath);
  if (entries.length !== 1) return new Set();

  const [entry] = entries;
  if (!/^[0-9a-f]{64}$/.test(entry.sha256 ?? "") || !Array.isArray(entry.suppress)) return new Set();
  const digest = createHash("sha256").update(source, "utf8").digest("hex");
  if (digest !== entry.sha256) return new Set();

  return new Set(entry.suppress.filter((code) => LEGACY_BASELINE_FINDING_CODES.has(code)));
}

export function inspectSourceFile(relativePath, source, config, baseline = undefined) {
  const findings = [];
  const path = normalizedPath(relativePath);
  const naming = config.naming;
  const allowedPath = new RegExp(naming.allowedPathPattern);

  if (!allowedPath.test(path)) {
    findings.push(finding("path-name", "error", "Source paths must use English ASCII names."));
  }

  for (const bannedTerm of naming.bannedTerms) {
    const banned = new RegExp(escapeRegExp(bannedTerm), "i");
    if (banned.test(path) || banned.test(source)) {
      findings.push(finding("banned-term", "error", `Source contains forbidden project naming: ${bannedTerm}.`));
    }
  }

  const extension = path.slice(path.lastIndexOf(".")).toLowerCase();
  const { comments, code } = analyzeCommentsAndCode(source, extension);
  if (naming.scanCommentsForCjk) {
    for (const comment of comments) {
      if (CJK_PATTERN.test(comment.text)) {
        findings.push(finding("comment-language", "error", "Source comments must be written in English.", comment.line));
      }
    }
  }

  if (naming.scanIdentifiersForNonAscii && hasNonAsciiIdentifier(code, extension)) {
    findings.push(finding("identifier-language", "error", "Code identifiers must use English ASCII names."));
  }

  const linePolicy = getLinePolicy(path, config);
  if (!linePolicy.exempt) {
    const lines = countLines(source);
    if (lines > linePolicy.maximum) {
      findings.push(finding(
        "line-hard",
        "error",
        `File has ${lines} lines; the hard limit is ${linePolicy.maximum}.`,
      ));
    } else if (lines > linePolicy.target) {
      findings.push(finding(
        "line-target",
        "warning",
        `File has ${lines} lines; split by responsibility before it approaches the hard limit of ${linePolicy.maximum}.`,
      ));
    }
  }

  const suppressedCodes = exactBaselineSuppressions(path, source, baseline);
  return findings.filter((item) => !suppressedCodes.has(item.code));
}
