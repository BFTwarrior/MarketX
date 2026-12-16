import { createRequire } from "node:module";

const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const ts = require("@typescript/typescript6");

function literal(node) {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return literal(node.expression);
  if (ts.isStringLiteralLike(node)) return true;
  if (ts.isArrayLiteralExpression(node)) return node.elements.every(literal);
  return ts.isObjectLiteralExpression(node) && node.properties.every(property =>
    ts.isPropertyAssignment(property) && !ts.isComputedPropertyName(property.name) && literal(property.initializer));
}

function languagePack(unit) {
  let messages = false;
  for (const item of unit.statements) {
    if (ts.isImportDeclaration(item) && item.importClause?.isTypeOnly) continue;
    if (ts.isExportAssignment(item) && ts.isIdentifier(item.expression)) continue;
    if (!ts.isVariableStatement(item) || !(item.declarationList.flags & ts.NodeFlags.Const)) return false;
    for (const decl of item.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || !decl.initializer || !literal(decl.initializer)) return false;
      messages = true;
    }
  }
  return messages;
}

function hasRegisteredTest(unit) {
  // Resolve aliases and shadowing inside suites without loading the project.
  const options = { noLib: true, noResolve: true, allowJs: true };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = () => unit;
  const checker = ts.createProgram([unit.fileName], options, host).getTypeChecker();

  function binding(id) {
    const declarations = checker.getSymbolAtLocation(id)?.declarations;
    if (declarations?.length !== 1) return undefined;
    const decl = declarations[0];
    if (ts.isImportClause(decl) && !decl.isTypeOnly &&
        decl.parent.moduleSpecifier.text === "node:test") return "test";
    if (!ts.isImportSpecifier(decl) || decl.isTypeOnly) return undefined;
    const clause = decl.parent.parent;
    const runner = clause.parent.moduleSpecifier.text;
    if (clause.isTypeOnly || !["node:test", "vitest", "@playwright/test"].includes(runner)) return undefined;
    return (decl.propertyName ?? decl.name).text;
  }

  function registration(statement) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) return false;
    const call = statement.expression;
    let id = call.expression;
    if (ts.isPropertyAccessExpression(id) && ["skip", "only", "concurrent"].includes(id.name.text)) {
      id = id.expression;
    }
    const kind = ts.isIdentifier(id) && binding(id);
    const fn = call.arguments.find(arg => ts.isFunctionExpression(arg) || ts.isArrowFunction(arg));
    if (!fn) return false;
    if (kind === "describe") return ts.isBlock(fn.body) && fn.body.statements.some(registration);
    return kind === "test" || kind === "it";
  }
  return unit.statements.some(registration);
}

export function classify(path, source, policy) {
  const locale = policy.localePacks.includes(path);
  const testCandidate = /(?:\.test|\.spec)\.[cm]?[jt]sx?$/.test(path);
  if (path.endsWith(".rs")) {
    return { test: /(?:^|\/)tests\/[^/]+\.rs$/.test(path) && /^\s*#\[test\]\s*fn\s+/m.test(rustCode(source)), exempt: false };
  }
  if (!locale && !testCandidate) return { test: false, exempt: false };
  const unit = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const valid = !unit.parseDiagnostics.length;
  return {
    test: valid && testCandidate && hasRegisteredTest(unit) &&
      !unit.statements.some(item => item.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword)),
    exempt: valid && locale && languagePack(unit),
  };
}

export function longFunctions(path, source, target) {
  if (path.endsWith(".rs")) return rustFunctions(source, target);
  if (!/\.[cm]?[jt]sx?$/.test(path)) return [];
  const unit = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const line = pos => unit.getLineAndCharacterOfPosition(pos).line + 1;
  const results = [];
  function visit(node) {
    if (ts.isFunctionLike(node) && node.body) {
      const start = line(node.getStart(unit));
      const length = line(node.end - 1) - start + 1;
      if (length > target) results.push({ start, length, text: node.getText(unit) });
    }
    ts.forEachChild(node, visit);
  }
  visit(unit);
  return results;
}

// Strip non-code Rust tokens before balancing nested blocks.
function rustCode(source) {
  const tokens = /\/\/[^\n]*|\/\*|r(#*)"[\s\S]*?"\1|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])'/g;
  const result = source.split("");
  for (let match; (match = tokens.exec(source));) {
    if (match[0] === "/*") {
      let depth = 1;
      while (depth && tokens.lastIndex < source.length) {
        const offset = tokens.lastIndex;
        if (source.startsWith("/*", offset)) depth++;
        else if (source.startsWith("*/", offset)) depth--;
        else {
          tokens.lastIndex++;
          continue;
        }
        tokens.lastIndex += 2;
      }
    }
    for (let i = match.index; i < tokens.lastIndex; i++) if (result[i] !== "\n") result[i] = " ";
  }
  return result.join("");
}

function rustFunctions(source, target) {
  const masked = rustCode(source);
  const results = [];
  for (const match of masked.matchAll(/\bfn\s+\w+[^;{]*\{/g)) {
    let depth = 1;
    let end = match.index + match[0].length;
    while (end < masked.length && depth) {
      const token = masked[end++];
      if (token === "{") depth++;
      if (token === "}") depth--;
    }
    const text = source.slice(match.index, end);
    const length = text.split("\n").length;
    if (length > target) results.push({ start: source.slice(0, match.index).split("\n").length, length, text });
  }
  return results;
}
