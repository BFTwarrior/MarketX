import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { countLines, getLinePolicy, inspectSourceFile } from "../rules.mjs";

const config = JSON.parse(readFileSync(new URL("../config.json", import.meta.url), "utf8"));

test("counts physical lines with or without a final newline", () => {
  assert.equal(countLines(""), 0);
  assert.equal(countLines("one"), 1);
  assert.equal(countLines("one\n"), 1);
  assert.equal(countLines("one\ntwo\n"), 2);
  assert.equal(countLines("one\r\ntwo"), 2);
});

test("uses the hard limit for source and the relaxed limit for tests", () => {
  assert.deepEqual(getLinePolicy("frontend/src/chart.ts", config), {
    exempt: false,
    test: false,
    target: 400,
    maximum: 800,
  });
  assert.equal(getLinePolicy("frontend/tests/chart.test.ts", config, 'import test from "node:test"; test("chart", () => {});').maximum, 1200);
  assert.equal(getLinePolicy("crates/marketx-core/tests/chart_test.rs", config, "#[test] fn sample() {}").maximum, 1200);
});

test("only registered static language packs qualify for size exclusions", () => {
  const path = "frontend/src/i18n/locales/zh.ts";
  assert.equal(getLinePolicy(path, config, 'const labels = { title: "title" };').exempt, true);
  assert.equal(getLinePolicy(path, config, "const labels = load();").exempt, false);
  assert.equal(getLinePolicy("app.generated.ts", config).exempt, false);
});

test("warns above the target and rejects source past the hard limit", () => {
  const targetFindings = inspectSourceFile(
    "frontend/src/chart.ts",
    Array(401).fill("const chartValue = 1;").join("\n"),
    config,
  );
  assert.ok(targetFindings.some((finding) => finding.code === "line-target" && finding.severity === "warning"));

  const hardFindings = inspectSourceFile(
    "frontend/src/chart.ts",
    Array(801).fill("const chartValue = 1;").join("\n"),
    config,
  );
  assert.ok(hardFindings.some((finding) => finding.code === "line-hard" && finding.severity === "error"));
});

test("rejects non-English paths and MarketLens residue in source text", () => {
  const findings = inspectSourceFile(
    "frontend/src/图表.ts",
    'const label = "MarketLens";',
    config,
  );
  assert.ok(findings.some((finding) => finding.code === "path-name"));
  assert.ok(findings.some((finding) => finding.code === "banned-term"));
});

test("rejects CJK identifiers and comments but allows localized string values", () => {
  const findings = inspectSourceFile(
    "frontend/src/chart.ts",
    'const 价格 = "价格"; // 中文注释\n',
    config,
  );
  assert.ok(findings.some((finding) => finding.code === "identifier-language"));
  assert.ok(findings.some((finding) => finding.code === "comment-language"));

  const localizedUi = inspectSourceFile(
    "frontend/src/i18n/zh.ts",
    'export const labels = { price: "价格" };\n',
    config,
  );
  assert.equal(localizedUi.length, 0);
});

test("scans template literal expressions while allowing localized template text", () => {
  const localizedTemplate = inspectSourceFile(
    "frontend/src/chart.ts",
    'const label = `价格 ${lastPrice}`;\n',
    config,
  );
  assert.equal(localizedTemplate.length, 0);

  const nonEnglishIdentifier = inspectSourceFile(
    "frontend/src/chart.ts",
    'const label = `价格 ${价格}`;\n',
    config,
  );
  assert.ok(nonEnglishIdentifier.some((finding) => finding.code === "identifier-language"));

  const nestedTemplateIdentifier = inspectSourceFile(
    "frontend/src/chart.ts",
    'const label = `outer ${`价格 ${价格}`}`;\n',
    config,
  );
  assert.ok(nestedTemplateIdentifier.some((finding) => finding.code === "identifier-language"));
});

test("finds non-English JSX attribute names while allowing JSX display text", () => {
  const findings = inspectSourceFile(
    "frontend/src/chart.tsx",
    'const chart = <Chart 价格={lastPrice}>价格 {price}</Chart>;\n',
    config,
  );
  assert.ok(findings.some((finding) => finding.code === "identifier-language"));

  const localizedUi = inspectSourceFile(
    "frontend/src/chart.tsx",
    'const chart = <span>价格</span>;\n',
    config,
  );
  assert.equal(localizedUi.length, 0);
});

test("ignores JSX display text after self-closing children while scanning attributes and expressions", () => {
  const localizedText = inspectSourceFile(
    "frontend/src/chart.tsx",
    'const chart = <div><Icon />新增数据源 <span>图表正在使用</span></div>;\n',
    config,
  );
  assert.equal(localizedText.length, 0);

  const nonEnglishAttribute = inspectSourceFile(
    "frontend/src/chart.tsx",
    'const chart = <div><Icon /> <span 标题={price} /></div>;\n',
    config,
  );
  assert.ok(nonEnglishAttribute.some((finding) => finding.code === "identifier-language"));

  const nonEnglishExpression = inspectSourceFile(
    "frontend/src/chart.tsx",
    'const chart = <div><Icon />{名称}</div>;\n',
    config,
  );
  assert.ok(nonEnglishExpression.some((finding) => finding.code === "identifier-language"));

  const localizedNestedText = inspectSourceFile(
    "frontend/src/chart.tsx",
    'const chart = <div>{condition ? <span>中文</span> : <span>English</span>}</div>;\n',
    config,
  );
  assert.equal(localizedNestedText.length, 0);

  const localizedRenderPropText = inspectSourceFile(
    "frontend/src/chart.tsx",
    'const chart = <Dialog footer={<button>中文文案</button>} />;\n',
    config,
  );
  assert.equal(localizedRenderPropText.length, 0);

  const nonEnglishRenderPropIdentifier = inspectSourceFile(
    "frontend/src/chart.tsx",
    'const chart = <Dialog footer={<button>{名称}</button>} />;\n',
    config,
  );
  assert.ok(nonEnglishRenderPropIdentifier.some((finding) => finding.code === "identifier-language"));
});

test("ignores regular expression contents while scanning nearby identifiers", () => {
  const localizedRegex = inspectSourceFile(
    "frontend/src/chart.ts",
    'const precisionPattern = /^(\\d+)小数$/u;\nfunction match(value) { return /价格/.test(value); }\nif (ready) /通知/.test(value);\n',
    config,
  );
  assert.equal(localizedRegex.length, 0);

  const templateSource = "const label = " + String.fromCharCode(96) +
    "Result: $" + "{/[}价格]/.test(value) ? result : fallback}" +
    String.fromCharCode(96) + ";\n";
  const regexInTemplateExpression = inspectSourceFile(
    "frontend/src/chart.ts",
    templateSource,
    config,
  );
  assert.equal(regexInTemplateExpression.length, 0);

  const divisionWithNonEnglishIdentifier = inspectSourceFile(
    "frontend/src/chart.ts",
    "const ratio = numerator / 价格;\n",
    config,
  );
  assert.ok(divisionWithNonEnglishIdentifier.some((finding) => finding.code === "identifier-language"));
});

test("grandfathers only exact approved legacy file hashes", () => {
  const source = [
    'const legacyKey = "MarketLens";',
    ...Array(400).fill("const chartValue = 1;"),
  ].join("\n");
  const digest = createHash("sha256").update(source, "utf8").digest("hex");
  const baseline = {
    schemaVersion: 1,
    entries: [{
      path: "frontend/src/legacy.ts",
      sha256: digest,
      suppress: ["banned-term", "line-target", "path-name"],
    }],
  };

  const exactMatch = inspectSourceFile("frontend/src/legacy.ts", source, config, baseline);
  assert.equal(exactMatch.some((finding) => finding.code === "banned-term"), false);
  assert.equal(exactMatch.some((finding) => finding.code === "line-target"), true);

  const changedSource = inspectSourceFile("frontend/src/legacy.ts", source + "\n", config, baseline);
  assert.ok(changedSource.some((finding) => finding.code === "banned-term"));
  assert.ok(changedSource.some((finding) => finding.code === "line-target"));

  const movedFile = inspectSourceFile("frontend/src/new.ts", source, config, baseline);
  assert.ok(movedFile.some((finding) => finding.code === "banned-term"));
  assert.ok(movedFile.some((finding) => finding.code === "line-target"));

  const sourcePath = 'const legacyKey = "MarketLens";';
  const invalidPath = inspectSourceFile(
    "frontend/src/图表.ts",
    sourcePath,
    config,
    {
      schemaVersion: 1,
      entries: [{
        path: "frontend/src/图表.ts",
        sha256: createHash("sha256").update(sourcePath, "utf8").digest("hex"),
        suppress: ["banned-term", "path-name"],
      }],
    },
  );
  assert.equal(invalidPath.some((finding) => finding.code === "banned-term"), false);
  assert.ok(invalidPath.some((finding) => finding.code === "path-name"));
});

test("applies exact owner-authored test-file hash exemptions", () => {
  const source = 'const fixtureName = "MarketLens fixture";\n';
  const digest = createHash("sha256").update(source, "utf8").digest("hex");
  const baseline = {
    schemaVersion: 1,
    entries: [{
      path: "frontend/tests/legacy.test.ts",
      sha256: digest,
      suppress: ["banned-term"],
    }],
  };

  const exactMatch = inspectSourceFile("frontend/tests/legacy.test.ts", source, config, baseline);
  assert.equal(exactMatch.some((finding) => finding.code === "banned-term"), false);

  const changedSource = inspectSourceFile(
    "frontend/tests/legacy.test.ts",
    source + " ",
    config,
    baseline,
  );
  assert.ok(changedSource.some((finding) => finding.code === "banned-term"));
});

test("rejects non-English Rust identifiers but allows raw string content", () => {
  const findings = inspectSourceFile(
    "crates/marketx-core/src/chart.rs",
    'fn 价格() { let label = r#"价格"#; }\n',
    config,
  );
  assert.ok(findings.some((finding) => finding.code === "identifier-language"));
});

test("preserves Rust lifetime names while scanning identifiers", () => {
  const findings = inspectSourceFile(
    "crates/marketx-core/src/references.rs",
    "fn quote<'价格>() {}\n",
    config,
  );
  assert.ok(findings.some((finding) => finding.code === "identifier-language"));
});

test("checks CSS comments while allowing user-facing stylesheet strings", () => {
  const findings = inspectSourceFile(
    "frontend/src/chart.css",
    '/* 中文注释 */\n.chart::after { content: "价格"; }\n',
    config,
  );
  assert.ok(findings.some((finding) => finding.code === "comment-language"));

  const style = inspectSourceFile(
    "frontend/src/chart.css",
    '.chart::after { content: "价格"; }\n',
    config,
  );
  assert.equal(style.length, 0);
});

test("an exact legacy hash cannot suppress a hard size failure", () => {
  const source = Array(801).fill("const chartValue = 1;").join("\n");
  const path = "frontend/src/oversized.ts";
  const sha256 = createHash("sha256").update(source, "utf8").digest("hex");
  const entries = [{ path, sha256, suppress: ["line-hard"] }];
  const result = inspectSourceFile(path, source, config, { schemaVersion: 1, entries });
  assert.ok(result.some(issue => issue.code === "line-hard" && issue.severity === "error"));
});
