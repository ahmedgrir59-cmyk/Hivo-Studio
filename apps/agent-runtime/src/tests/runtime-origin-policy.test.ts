import assert from 'node:assert/strict';
import test from 'node:test';
import { allowedRuntimeOrigin } from '../runtime/RuntimeOriginPolicy.js';

test('desktop and configured development webview origins are permitted without wildcard CORS', () => {
  for (const origin of ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost', 'http://127.0.0.1:1420', 'http://localhost:1420']) {
    assert.equal(allowedRuntimeOrigin(origin), origin);
  }
  assert.equal(allowedRuntimeOrigin(undefined), undefined);
});

test('unrelated pages cannot create sessions through cross-origin browser requests', () => {
  for (const origin of ['https://attacker.example', 'http://127.0.0.1:9999', 'null', '*', 'http://localhost:1420.evil.test']) {
    assert.equal(allowedRuntimeOrigin(origin), null, origin);
  }
});
