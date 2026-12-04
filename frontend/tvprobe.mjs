import { chromium } from "playwright";
const b = await chromium.connectOverCDP("http://127.0.0.1:9444");
const ctxs = b.contexts();
let page = null;
for (const c of ctxs) for (const p of c.pages()) {
  if (p.url().includes("tradingview")) { page = p; break; }
}
if (!page) { console.log("NO TV PAGE"); process.exit(1); }
console.log("TV PAGE:", page.url().slice(0, 90));

const out = await page.evaluate(() => {
  const res = { boxes: [], dupIconProbe: [] };
  const btn = document.querySelector('#header-toolbar-chart-styles > button');
  if (!btn) return { err: 'no button' };
  const r = btn.getBoundingClientRect();
  res.boxes.push({ what: 'chart-styles-button', x: r.x, y: r.y, w: r.width, h: r.height,
    aria: btn.getAttribute('aria-label'),
    hasArrow: !!btn.querySelector('.arrow-z2WPFNXn, [class*="arrow"]'),
    arrowSvg: btn.querySelector('svg[viewBox="0 0 16 8"]')?.outerHTML ?? null,
    glyphSvg: btn.querySelector('svg[viewBox="0 0 28 28"]')?.getAttribute('d') ? 'has 28x28' : null,
    allSvgs: [...btn.querySelectorAll('svg')].map(s => s.getAttribute('viewBox')),
    cls: btn.className,
  });
  return res;
});
console.log(JSON.stringify(out, null, 1));
await b.close();
