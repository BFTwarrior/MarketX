import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from '@typescript/typescript6';

function client(env, origin) {
  const calls = [];
  const source = readFileSync(new URL('../../src/services/api/client.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const exports = {};
  const ky = { create: () => ({ get: (url) => ({ json: async () => { calls.push(url); return {}; } }) }) };
  class ApiError extends Error {
    constructor(status, code, message) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  const context = { exports, process: { env }, URL, require: (name) => name === 'ky' ? { __esModule: true, default: ky } : { ApiError } };
  if (origin) context.window = { location: new URL(origin) };
  vm.runInNewContext(outputText, context);
  return { ...exports, calls };
}

test('explicit development proxy uses the frontend HTTP and WebSocket origin', async () => {
  const api = client({ NODE_ENV: 'development', NEXT_PUBLIC_DEV_API_PROXY: 'true', NEXT_PUBLIC_API_BASE_URL: 'https://api.tradingterminal.io.vn' }, 'http://localhost:3000');
  await api.getJson('auth/me');
  assert.deepEqual(api.calls, ['http://localhost:3000/api/v1/auth/me']);
  assert.equal(api.apiWebSocketUrl('mt5/stream?symbols=EURUSD'), 'ws://localhost:3000/api/v1/mt5/stream?symbols=EURUSD');
  assert.equal(api.isBackendApiConfigured(), true);
});

test('dev server-side calls use explicit upstream', async () => {
  const api = client({ NODE_ENV: 'development', NEXT_PUBLIC_DEV_API_PROXY: 'true', NEXT_PUBLIC_API_BASE_URL: 'https://api.tradingterminal.io.vn' });
  await api.getJson('auth/me');
  assert.deepEqual(api.calls, ['https://api.tradingterminal.io.vn/api/v1/auth/me']);
});

test('development proxy flag cannot activate in production', () => {
  const api = client({ NODE_ENV: 'production', NEXT_PUBLIC_DEV_API_PROXY: 'true', NEXT_PUBLIC_API_BASE_URL: 'https://api.tradingterminal.io.vn' }, 'https://tradingterminal.io.vn');
  assert.equal(api.apiWebSocketUrl('mt5/stream'), 'wss://api.tradingterminal.io.vn/api/v1/mt5/stream');
});

const loopback = 'http://127.0.0.1:4173';

for (const mode of ['development', 'production']) {
  test(`${mode} on loopback leaves backend calls offline until configured`, async () => {
    const api = client({ NODE_ENV: mode }, loopback);
    assert.equal(api.isBackendApiConfigured(), false);
    await assert.rejects(api.getJson('indicator-runtime/catalog'), { code: 'backend_unconfigured' });
    await assert.rejects(api.postJson('pine-scripts', {}), { code: 'backend_unconfigured' });
    await assert.rejects(api.bootstrapGuestSession(), { code: 'backend_unconfigured' });
    assert.deepEqual(api.calls, []);
    for (const path of ['mt5/stream', 'replay/events']) {
      assert.throws(() => api.apiWebSocketUrl(path), { code: 'backend_unconfigured' });
    }
  });
}

test('explicit API base applies to a loopback preview without rewriting the port', async () => {
  const api = client({ NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: 'http://127.0.0.1:9393/' }, loopback);
  assert.equal(api.isBackendApiConfigured(), true);
  await api.getJson('indicator-runtime/catalog');
  assert.deepEqual(api.calls, ['http://127.0.0.1:9393/api/v1/indicator-runtime/catalog']);
  assert.equal(api.apiWebSocketUrl('replay/events'), 'ws://127.0.0.1:9393/api/v1/replay/events');
});
