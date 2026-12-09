const fs = require('fs');
const path = require('path');

const locContent = fs.readFileSync(path.join(__dirname, '../../src/i18n/localization.ts'), 'utf8');
const addContent = fs.readFileSync(path.join(__dirname, '../../src/i18n/additionalLocales.ts'), 'utf8');

function extractObject(content, varName) {
  const regex = new RegExp(`(?:export\\s+)?const\\s+${varName}\\s*(?::[^=]+)?=\\s*\\{`);
  const match = regex.exec(content);
  if (!match) return null;
  const startIdx = match.index + match[0].length - 1; // pointing to '{'

  let braceCount = 0;
  let inString = false;
  let stringChar = '';
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = startIdx; i < content.length; i++) {
    const ch = content[i];
    const prev = content[i - 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (prev === '*' && ch === '/') inBlockComment = false;
      continue;
    }
    if (inString) {
      if (ch === stringChar && prev !== '\\') inString = false;
      continue;
    }

    if (ch === '/' && content[i + 1] === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && content[i + 1] === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inString = true;
      stringChar = ch;
      continue;
    }

    if (ch === '{') {
      braceCount++;
    } else if (ch === '}') {
      braceCount--;
      if (braceCount === 0) {
        const objStr = content.substring(startIdx, i + 1);
        try {
          const fn = new Function(`return (${objStr});`);
          return fn();
        } catch (e) {
          console.error(`Eval error for ${varName}:`, e.message);
          return null;
        }
      }
    }
  }
  return null;
}

const en = extractObject(locContent, 'en');
const vi = extractObject(locContent, 'vi');
const zhCore = extractObject(locContent, 'zhCore');
const zhCopier = extractObject(locContent, 'zhCopier');
const zh = { ...(zhCore || {}), ...(zhCopier || {}) };
const zhTw = extractObject(addContent, 'ZH_TW_TRANSLATIONS');
const ja = extractObject(addContent, 'JA_TRANSLATIONS');

console.log('=== Extracted Languages ===');
console.log('en keys:', en ? Object.keys(en).length : 0);
console.log('zh keys:', zh ? Object.keys(zh).length : 0);
console.log('vi keys:', vi ? Object.keys(vi).length : 0);
console.log('zh-TW keys:', zhTw ? Object.keys(zhTw).length : 0);
console.log('ja keys:', ja ? Object.keys(ja).length : 0);

const langs = { zh, 'zh-TW': zhTw, ja, vi };
const enKeys = Object.keys(en || {});

console.log('\n==========================================');
console.log('   DEEP ANALYSIS: KEY PARITY WITH EN');
console.log('==========================================');

Object.entries(langs).forEach(([lang, dict]) => {
  if (!dict) {
    console.log(`Failed to extract ${lang}`);
    return;
  }
  const dictKeys = new Set(Object.keys(dict));
  const missing = enKeys.filter(k => !dictKeys.has(k));
  const extra = Object.keys(dict).filter(k => en[k] === undefined);
  
  const untranslated = enKeys.filter(k => dictKeys.has(k) && dict[k] === en[k] && en[k].length > 3 && !/^[0-9\s:,\.\-_]+$/.test(en[k]));

  console.log(`\n--- [Language: ${lang}] ---`);
  console.log(`Total Keys: ${dictKeys.size} (EN has ${enKeys.length})`);
  console.log(`Missing Keys against EN: ${missing.length}`);
  if (missing.length > 0) {
    console.log('  Missing keys list:', missing);
  }
  console.log(`Extra Keys not in EN: ${extra.length}`);
  if (extra.length > 0) {
    console.log('  Extra keys sample:', extra.slice(0, 10));
  }
  console.log(`Keys identical to EN (potential untranslated): ${untranslated.length}`);
  if (untranslated.length > 0) {
    console.log('  Sample identical:', untranslated.slice(0, 10).map(k => `${k}: "${dict[k]}"`));
  }
});
