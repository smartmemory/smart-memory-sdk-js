/**
 * Source census for the diagnostics door (SDK-JS-NODE-CALLER-1 fix r2; parser-based since fix r4, delta 3 M3).
 *
 * The rules (R1 console, R2 caught values, R3 message/cause, R4 transport calls) and the parser live in
 * `./diagnosticsCensus.mjs`. Annotations are the named allowlist: the exact (file, slug) multiset is pinned below,
 * so a new skip of the door turns this test red until someone reviews it and adds it here. The negative controls
 * pin that every syntax form the delta reviews used to slip past the old line-based census is now caught.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { censusOf, DOOR } from './diagnosticsCensus.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const SRC = join(ROOT, 'src');

// Slugs (what each means is checked by a reviewer once, then pinned):
//   sdk-made-or-caller-reason  only an SDK-built error (from the door or a scrubbed service body) or the caller's
//                              own abort reason can reach this rethrow
//   sdk-made-only              only an SDK-built error can reach this rethrow
//   scrubbed-service-text      reads a field of a service body that already passed `diag.scrubValue`
//   sdk-error-field            reads a field of an SDK-built error
//   guarded-by-recovery        the transport call runs inside `fetchWithRecovery`'s `diag.guard`
//   throw-discarded            a body read or request whose throw is dropped by a bare `catch {}` around it
//   sanitizer-deletes          the analytics sanitizer deleting the message (prior art for allow-only)
//   classify-only              react recovery reads an app error's message to classify it, never emits it
//   no-credential-request      react version check: same-origin `/index.html`, no SDK credential attached
//   app-error-text             react recovery: the host app's own error, logged through the door's deny layer
//   caller-transport-untrusted authFetch on a URL the SDK does not authenticate: the caller's own request
const ALLOWED = {
  'src/api/BaseAPI.js guarded-by-recovery': 3, // request, getConditional (GRAPH-REFRESH-NOT-FULL-1), requestBinary
  'src/api/BaseAPI.js scrubbed-service-text': 2,
  'src/api/BaseAPI.js sdk-made-or-caller-reason': 9, // 3 each: request, getConditional, requestBinary
  'src/api/BaseAPI.js throw-discarded': 2,
  'src/api/DecisionAPI.js scrubbed-service-text': 2,
  'src/api/DecisionAPI.js sdk-made-or-caller-reason': 1,
  'src/api/LockAPI.js sdk-made-or-caller-reason': 3,
  'src/api/MemoryAPI.js sdk-made-or-caller-reason': 2, // _save, saveCheckpoint (an error this.api built)
  'src/api/OntologyAPI.js sdk-error-field': 1, // sets a fixed sentence on an unconfirmed write, reads none
  'src/api/OntologyAPI.js sdk-made-or-caller-reason': 2, // reviewRead, reviewWrite (an error this.api built)
  'src/api/PipelineAPI.js scrubbed-service-text': 1,
  'src/api/PipelineAPI.js sdk-error-field': 2,
  'src/api/PipelineAPI.js sdk-made-or-caller-reason': 1,
  'src/api/SequenceAPI.js sdk-made-or-caller-reason': 1,
  'src/api/SummaryAPI.js sdk-made-or-caller-reason': 4,
  'src/api/VectorAPI.js sdk-error-field': 1,
  'src/api/VectorAPI.js sdk-made-or-caller-reason': 2,
  'src/api/awaitReceipt.js sdk-made-or-caller-reason': 2,
  'src/api/submit.js sdk-made-or-caller-reason': 4,
  'src/api/receipt.js classify-only': 1, // typeof only: a failed receipt must carry an error message
  'src/auth/AuthCore.js sdk-made-only': 2, // the fixed `detail` of a refresh stopped for an account change
  'src/auth/AuthCore.js throw-discarded': 5, // the 5th: bootstrapSession asks who the cookies name after an account change
  'src/auth/RefreshManager.js sdk-made-only': 2,
  'src/auth/clerkWeb.js throw-discarded': 1,
  'src/errors/APIError.js scrubbed-service-text': 1,
  'src/fetch/authFetch.js caller-transport-untrusted': 1,
  'src/fetch/authFetch.js guarded-by-recovery': 1,
  'src/fetch/interceptor.js caller-transport-untrusted': 1,
  'src/fetch/recovery.js sdk-made-or-caller-reason': 2,
  'src/fetch/recovery.js sdk-made-only': 1,
  'src/progress.ts sdk-made-only': 1,
  'src/react/analytics/client.js sanitizer-deletes': 1,
  'src/react/recovery/chunkReload.js classify-only': 2,
  'src/react/recovery/classify.js classify-only': 1,
  'src/react/recovery/install.js app-error-text': 1,
  'src/react/recovery/versionCheck.js no-credential-request': 2,
};

function files(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : [];
  });
}

function census() {
  return censusOf(files(SRC).map(path => ({ file: relative(ROOT, path), text: readFileSync(path, 'utf8') })));
}

/** Violations of one synthetic source file (as if it were `src/probe.js`). */
const scan = (text, file = 'src/probe.js') => censusOf([{ file, text }]).violations;

// Each must fail, with the named rule. Delta 3 M3: the first two console forms and the multi-line catch.
const MUST_FAIL = {
  'console dot call': ['console.warn("raw");', 'R1'],
  'console bracket call (delta 3)': ['console["warn"]("raw");', 'R1'],
  'console template-key call': ['console[`warn`]("raw");', 'R1'],
  'console call split over lines': ['console\n  .warn("raw");', 'R1'],
  'console alias': ['const c = console;\nc.warn("raw");', 'R1'],
  'console destructure': ['const { warn } = console;\nwarn("raw");', 'R1'],
  'globalThis.console': ['globalThis.console.log("raw");', 'R1'],
  'globalThis["console"]': ['globalThis["console"].log("raw");', 'R1'],
  'Reflect.get of console': ['Reflect.get(globalThis, "console").log("raw");', 'R1'],
  'computed global read': ['const k = "con" + "sole";\nglobalThis[k].log("raw");', 'R1'],
  'window.console': ['window.console.error("raw");', 'R1'],
  'catch rethrow on one line': ['try { f(); } catch (error) { throw error; }', 'R2'],
  'catch binding over lines (delta 3)': ['try { f(); } catch (\nerror\n) { throw error; }', 'R2'],
  'catch binding after a comment': ['try { f(); } catch (/* why */\n  e) {\n  throw e;\n}', 'R2'],
  'catch binding destructured': ['try { f(); } catch ({ message }) { g(); }', 'R2'],
  'catch value aliased': ['try { f(); } catch (e) { const x = e; g(x); }', 'R2'],
  'catch value in an object': ['try { f(); } catch (e) { g({ e }); }', 'R2'],
  'catch value in a template inside the door': ['try { f(); } catch (e) { diag.warn(`${e}`); }', 'R2'],
  'catch value spread into the door': ['try { f(); } catch (e) { diag.warn("x", ...[e].map(String)); }', 'R2'],
  '.catch arrow rethrow': ['p.catch(e => { throw e; });', 'R2'],
  '.catch arrow over lines': ['p.catch(\n  e\n  =>\n  g(e));', 'R2'],
  '.catch bracket form': ['p["catch"](e => g(e));', 'R2'],
  '.then rejection handler': ['p.then(v => v, e => g(e));', 'R2'],
  '.catch handler by reference': ['p.catch(g);', 'R2'],
  'message bracket read': ['const m = x["message"];', 'R3'],
  'message destructure': ['const { message } = x;', 'R3'],
  'cause in an object literal': ['new Error("x", { cause: e });', 'R3'],
  'cause shorthand': ['const cause = e;\nnew Error("x", { cause });', 'R3'],
  'cause assigned': ['err.cause = e;', 'R3'],
  'cause assigned by bracket': ['err["cause"] = e;', 'R3'],
  'bare fetch': ['await fetch(url);', 'R4'],
  'fetchFn member': ['await this.fetchFn(url);', 'R4'],
  'body read by bracket': ['await res["json"]();', 'R4'],
  'body read over lines': ['await res\n  .text();', 'R4'],
};

// Each must pass: the door's own shapes.
const MUST_PASS = {
  'caught value into the door': 'try { f(); } catch (error) { diag.warn("x", error); }',
  'property tests': 'try { f(); } catch (error) { if (error?.status === 401 || error.name === "AbortError") return; throw new Error("x"); }',
  'instanceof and identity': 'try { f(); } catch (error) { if (error instanceof APIError || error === reason) return; }',
  'reviewed handler': 'try { f(); } catch (error) { throw mapAdmissionError(error); }',
  'typeof': 'try { f(); } catch (error) { if (typeof error === "string") return; }',
  'bare catch': 'try { f(); } catch { g(); }',
  'guarded transport': 'await diag.guard(() => fetch(url), signal);',
  'reader through readBody': 'await readBody(res, "json");',
  'message inside the door': 'diag.scrubText(body.message);',
  'parameter named message': 'function commit({ message = "" }) { return message; }',
  'shadowing catch is its own scope': 'try { f(); } catch (e) { diag.warn("x", e); p.catch(() => {}); }',
};

describe('diagnostics door source census', () => {
  const result = census();

  it('finds no console reference, caught-value use, message read, cause or transport call outside the door', () => {
    expect(result.violations).toEqual([]);
  });

  it('pins every annotated exception (the named allowlist)', () => {
    expect(result.annotations).toEqual(ALLOWED);
  });

  it('the door itself is the only console user and has no depth cutoff', () => {
    const door = readFileSync(join(ROOT, DOOR), 'utf8');
    expect(door).toMatch(/console\.warn/);
    expect(door).not.toMatch(/MAX_DEPTH|depth\s*>=/);
  });
});

describe('census negative controls (every form fails)', () => {
  for (const [label, [text, rule]] of Object.entries(MUST_FAIL)) {
    it(label, () => {
      const found = scan(text);
      expect(found.length, `no violation for: ${text}`).toBeGreaterThan(0);
      expect(found.some(v => v.includes(` ${rule} `))).toBe(true);
    });
  }

  it('an annotation lets an R2-R4 hit through and is counted; R1 is never annotatable', () => {
    const annotated = censusOf([{ file: 'src/probe.js', text: 'try { f(); } catch (e) {\n  throw e; // diag-door: sdk-made-only\n}' }]);
    expect(annotated).toEqual({ violations: [], annotations: { 'src/probe.js sdk-made-only': 1 } });
    expect(scan('console.warn("raw"); // diag-door: sdk-made-only').length).toBe(1);
  });

  it('.ts and .tsx files are parsed as TypeScript', () => {
    expect(scan('const x: number = 1;\nconsole.log(x as number);', 'src/probe.ts').length).toBe(1);
    expect(scan('const e = <div>{console.log("x")}</div>;', 'src/probe.tsx').length).toBe(1);
  });
});

describe('census positive controls (the door shapes pass)', () => {
  for (const [label, text] of Object.entries(MUST_PASS)) {
    it(label, () => expect(scan(text)).toEqual([]));
  }
});
