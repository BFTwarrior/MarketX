const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const Module = require('node:module');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
for (const key of ['window','document','navigator','HTMLElement','Element','Node','Event','MouseEvent']) Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, 'innerWidth', { value: 1400, configurable: true });
Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
window.matchMedia = () => ({ matches: false });
class PointerEvent extends dom.window.MouseEvent { constructor(type, init = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; } }
window.PointerEvent = globalThis.PointerEvent = PointerEvent;
HTMLElement.prototype.setPointerCapture = () => {};
HTMLElement.prototype.hasPointerCapture = () => true;
HTMLElement.prototype.releasePointerCapture = () => {};
HTMLElement.prototype.getBoundingClientRect = function () {
  const left = parseFloat(this.style.left) || 300, top = parseFloat(this.style.top) || 100;
  return { left, top, width: 500, height: 400, right: left + 500, bottom: top + 400, x: left, y: top, toJSON() {} };
};
const root = path.resolve(__dirname, '../..');
const originalResolve = Module._resolveFilename;
const originalLoad = Module._load;
const mocks = {
  'lucide-react': { X: () => null, ChevronDown: () => null },
  '@/hooks/useI18n': { useI18n: () => ({ t: key => key, locale: 'en' }) },
  '@/components/ui/PlatformDialog': { useDialogLifecycle: () => {} },
  '@/store/chartSettingsStore': { CHART_SETTINGS_TAB_IDS: ['symbol'] },
  './SettingsReferenceIcon': { SettingsReferenceIcon: () => null },
  './savedLayoutList': { layoutSortModes: [], selectLayoutRows: rows => rows },
  '@/utils/cn': { cn: (...items) => items.filter(Boolean).join(' ') },
};
Module._resolveFilename = function(request, parent, ...rest) { return originalResolve.call(this, request.startsWith('@/') ? path.join(root, 'src', request.slice(2)) : request, parent, ...rest); };
Module._load = function(request, parent, main) { return Object.hasOwn(mocks, request) ? mocks[request] : originalLoad.call(this, request, parent, main); };
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (mod, filename) => mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText, filename);
require.extensions['.css'] = mod => { mod.exports = new Proxy({}, { get: (_, key) => key === '__esModule' ? false : key }); };
const React = require('react');
const { render, fireEvent, cleanup } = require('@testing-library/react');
const { ChartSettingsDialogShell } = require('../../src/components/chart/settings/ChartSettingsDialogShell.tsx');
const { SavedLayoutListDialog } = require('../../src/components/toolbar/SavedLayoutListDialog.tsx');
afterEach(cleanup);
const noop = () => {};
const cases = [
  ['settings', ChartSettingsDialogShell, { activeTab: 'symbol', setActiveTab: noop, content: React.createElement('input', { 'aria-label': 'setting input' }), templateMenuOpen: false, hasTemplate: false, onToggleTemplateMenu: noop, onResetToDefault: noop, onLoadTemplate: noop, onSaveTemplate: noop, onClose: noop, onApply: noop, copy: text => text }],
  ['layouts', SavedLayoutListDialog, { rows: [], favorites: [], sort: 'nameAsc', onSort: noop, onFavorite: noop, onOpen: noop, onClose: noop }],
];
for (const [name, Component, props] of cases) test(`${name} header drag moves and clamps the dialog, controls remain usable, and reopening resets`, () => {
  let closes = 0;
  const renderDialog = () => render(React.createElement(Component, { ...props, onClose: () => closes++ }));
  let view = renderDialog();
  let dialog = view.getByRole('dialog');
  let header = dialog.querySelector('header');
  assert.equal(dialog.getBoundingClientRect().left, 300);
  fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 400, clientY: 120 });
  fireEvent.pointerMove(header, { pointerId: 1, clientX: 500, clientY: 170 });
  fireEvent.pointerUp(header, { pointerId: 1 });
  assert.equal(dialog.style.left, '400px');
  assert.equal(dialog.style.top, '150px');
  fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 500, clientY: 170 });
  fireEvent.pointerMove(header, { pointerId: 1, clientX: 5000, clientY: 5000 });
  fireEvent.pointerUp(header, { pointerId: 1 });
  assert.equal(dialog.style.left, '892px');
  assert.equal(dialog.style.top, '492px');
  fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 500, clientY: 170 });
  fireEvent.pointerMove(header, { pointerId: 1, clientX: -5000, clientY: -5000 });
  fireEvent.pointerUp(header, { pointerId: 1 });
  assert.equal(dialog.style.left, '8px');
  assert.equal(dialog.style.top, '8px');
  const input = dialog.querySelector('input');
  fireEvent.change(input, { target: { value: 'BTC' } });
  assert.equal(input.value, 'BTC');
  const close = header.querySelector('button');
  fireEvent.pointerDown(close, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
  fireEvent.pointerMove(close, { pointerId: 1, clientX: 20, clientY: 20 });
  assert.equal(dialog.style.left, '8px');
  fireEvent.click(close);
  assert.equal(closes, 1);
  view.unmount();
  view = renderDialog();
  dialog = view.getByRole('dialog');
  assert.equal(dialog.style.left, '300px');
  assert.equal(dialog.style.top, '100px');
});

