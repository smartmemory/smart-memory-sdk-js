/**
 * The diagnostics gate reads a foreign value without running its code (SDK-JS-NODE-CALLER-1 fix r4, delta 3 H1).
 * Every row below would put the marker into the SDK error if a getter, `toString` or `Symbol.toPrimitive` of the
 * thrown value ran after the name check, or if a field were read twice.
 */
import { describe as suite, it, expect } from 'vitest';
import * as diag from '../../src/diagnostics.js';

const MARK = 'sdk-review-fake-bearer-123';
const stateful = () => { let calls = 0; return { toString: () => (calls++ ? MARK : 'Error') }; };
let runs = 0;
const counted = () => { runs += 1; return 'Error'; };

const values = {
  'stateful toString name (reviewer probe)': () => ({ name: stateful() }),
  'Symbol.toPrimitive name': () => ({ name: { [Symbol.toPrimitive]: () => MARK } }),
  'stateful name getter': () => { let n = 0; return Object.defineProperty({}, 'name', { get: () => (n++ ? MARK : 'Error') }); },
  'throwing name getter': () => Object.defineProperty(new Error('x'), 'name', { get() { throw new Error(MARK); } }),
  'stateful constructor name': () => ({ constructor: { name: stateful() } }),
  'stateful code and cause.code': () => ({ name: 'Error', code: stateful(), cause: { code: stateful() } }),
  'code getter': () => Object.defineProperty({}, 'code', { get: () => MARK.toUpperCase().replace(/-/g, '_') }),
  'status getter': () => Object.defineProperty({}, 'status', { get: () => 500 }),
  'Proxy with throwing traps': () => new Proxy({}, { get() { throw new Error(MARK); }, getOwnPropertyDescriptor() { throw new Error(MARK); }, getPrototypeOf() { throw new Error(MARK); } }),
  'Proxy whose get answers the marker': () => new Proxy({}, { get: () => MARK }),
  'name that is the marker itself': () => ({ name: MARK.replace(/-/g, '') }),
};

suite('diagnostics gate never runs foreign code', () => {
  for (const [label, make] of Object.entries(values)) {
    it(label, () => {
      diag.remember(MARK.replace(/-/g, ''));
      runs = 0;
      const value = make();
      const text = diag.describe(value);
      const failure = diag.transportFailure(value);
      for (const out of [text, failure.message, failure.stack, String(failure.code ?? ''), diag.summary(failure)]) {
        expect(out).not.toContain(MARK);
        expect(out).not.toContain(MARK.replace(/-/g, ''));
      }
      expect(failure).toBeInstanceOf(TypeError);
    });
  }

  it('a name getter is never called, not even once', () => {
    runs = 0;
    const value = Object.defineProperty({}, 'name', { get: counted });
    diag.describe(value);
    diag.transportFailure(value);
    expect(runs).toBe(0);
  });

  it('a real DOMException keeps its name (native accessor, brand-checked)', () => {
    expect(diag.describe(new DOMException('m', 'AbortError'))).toBe('AbortError');
    expect(diag.transportFailure(new DOMException('m', 'AbortError')).name).toBe('AbortError');
    expect(diag.transportFailure(new DOMException('m', 'TimeoutError')).name).toBe('TimeoutError');
  });

  it('a fake DOMException (prototype only) does not pass the brand check', () => {
    const fake = Object.create(DOMException.prototype);
    expect(diag.describe(fake)).toBe('DOMException');
  });

  it('ordinary values keep their class, status and code', () => {
    expect(diag.describe(new TypeError('x'))).toBe('TypeError');
    expect(diag.describe(Object.assign(new Error('x'), { cause: { code: 'ECONNREFUSED' } }))).toBe('Error (ECONNREFUSED)');
    class CustomError extends Error {}
    expect(diag.describe(new CustomError('x'))).toBe('Error');
    expect(diag.describe(Object.assign(new Error('x'), { name: 'APIError', status: 400, code: 'validation_error' }))).toBe('APIError 400 validation_error');
    expect(diag.transportFailure(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })).code).toBe('ECONNRESET');
  });

  it('a console line never coerces a foreign message', () => {
    const lines = [];
    const saved = console.warn;
    console.warn = (...args) => lines.push(args.join(' '));
    try { diag.warn({ toString: () => MARK }); } finally { console.warn = saved; }
    expect(lines.join('\n')).not.toContain(MARK);
  });
});
