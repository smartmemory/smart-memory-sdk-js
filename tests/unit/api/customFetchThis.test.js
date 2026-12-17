import { describe, expect, it } from 'vitest';
import { AuthCore } from '../../../src/auth/AuthCore.js';
import { BaseAPI } from '../../../src/api/BaseAPI.js';

// BUG-SDK-JS-LOGOUT-CSRF-AND-LOGIN-ACTION-1 (N01): a native fetch refuses any `this` but the global object or undefined.
function nativeLikeFetch(_url, _init) {
  'use strict';
  if (this !== undefined && this !== globalThis) throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
  return Promise.resolve(new Response('{"ok":true}', { status: 200 }));
}

describe('BaseAPI calls a custom fetch without a receiver', () => {
  const api = () => new BaseAPI(new AuthCore({ mode: 'custom', apiBaseUrl: 'https://service.test', storage: 'memory' }), { fetchFn: nativeLikeFetch });
  it.each([
    ['get', a => a.get('/x')],
    ['post', a => a.post('/x', { a: 1 })],
    ['getConditional', a => a.getConditional('/x')],
    ['requestBinary', a => a.requestBinary('/x')],
    ['postForm', a => a.postForm('/x', new FormData())],
  ])('%s', async (_name, call) => {
    await expect(call(api())).resolves.toBeDefined();
  });
});
