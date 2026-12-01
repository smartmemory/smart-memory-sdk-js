/**
 * Source census for the diagnostics door (SDK-JS-NODE-CALLER-1 fix r2).
 *
 * Every diagnostic in `src/` goes through `src/diagnostics.js`. This test reads every source file and fails on:
 *   R1 a console call outside the door;
 *   R2 a caught value used in a catch block other than through the door, a property test, or a reviewed
 *      internal handler, unless the line carries `// diag-door: <slug>`;
 *   R3 a `.message` read or a `cause` attachment outside the door, unless annotated;
 *   R4 a call into a transport or a response body reader that is not wrapped by `diag.guard`/`readBody`,
 *      unless annotated.
 * Annotations are the named allowlist: the exact (file, slug) multiset is pinned below, so a new skip of the
 * door turns this test red until someone reviews it and adds it here.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const SRC = join(ROOT, 'src');
const DOOR = 'src/diagnostics.js';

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
  'src/api/BaseAPI.js guarded-by-recovery': 2,
  'src/api/BaseAPI.js scrubbed-service-text': 2,
  'src/api/BaseAPI.js sdk-made-or-caller-reason': 6,
  'src/api/BaseAPI.js throw-discarded': 2,
  'src/api/DecisionAPI.js scrubbed-service-text': 2,
  'src/api/DecisionAPI.js sdk-made-or-caller-reason': 1,
  'src/api/LockAPI.js sdk-made-or-caller-reason': 3,
  'src/api/MemoryAPI.js sdk-made-or-caller-reason': 1,
  'src/api/PipelineAPI.js scrubbed-service-text': 1,
  'src/api/PipelineAPI.js sdk-error-field': 2,
  'src/api/PipelineAPI.js sdk-made-or-caller-reason': 1,
  'src/api/SequenceAPI.js sdk-made-or-caller-reason': 1,
  'src/api/SummaryAPI.js sdk-made-or-caller-reason': 4,
  'src/api/VectorAPI.js sdk-error-field': 1,
  'src/api/VectorAPI.js sdk-made-or-caller-reason': 2,
  'src/api/awaitReceipt.js sdk-made-or-caller-reason': 2,
  'src/api/submit.js sdk-made-or-caller-reason': 4,
  'src/auth/AuthCore.js throw-discarded': 4,
  'src/auth/RefreshManager.js sdk-made-only': 2,
  'src/auth/clerkWeb.js throw-discarded': 1,
  'src/errors/APIError.js scrubbed-service-text': 1,
  'src/fetch/authFetch.js caller-transport-untrusted': 1,
  'src/fetch/authFetch.js guarded-by-recovery': 1,
  'src/fetch/interceptor.js caller-transport-untrusted': 1,
  'src/fetch/recovery.js sdk-made-or-caller-reason': 2,
  'src/progress.ts sdk-made-only': 1,
  'src/react/analytics/client.js sanitizer-deletes': 1,
  'src/react/recovery/chunkReload.js classify-only': 2,
  'src/react/recovery/classify.js classify-only': 1,
  'src/react/recovery/install.js app-error-text': 1,
  'src/react/recovery/versionCheck.js no-credential-request': 2,
};

// Internal handlers a caught value may be passed to; each was read and uses the door or reads status fields only.
const HANDLERS = ['isRetryable', 'recover', 'terminal', 'attachKey', 'mapAdmissionError', 'mapStageError',
  'nameRefusal', 'networkMessage', 'isAbortError', 'isCallerReason', 'reportError', 'classify', 'isChunkLoadError', 'shouldRecover'];
const PROPERTY_TEST = /^(\?\.|\.)(status|name|recoverable|retryAfterMs|code|detail\?\.detail\?\.reason|detail\.detail\.reason)\b|^\s*(instanceof|===|!==)/;

function files(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : [];
  });
}

function code(line) {
  const trimmed = line.trim();
  if (trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('//')) return '';
  return line.replace(/\/\/ diag-door:.*$/, '').replace(/\/\/.*$/, '').replace(/'(?:[^'\\]|\\.)*'/g, "''");
}

function annotation(line) {
  return /\/\/ diag-door: ([a-z-]+)/.exec(line)?.[1];
}

/** Each catch: the caught identifier and the line range of its block. */
function catches(lines) {
  const out = [];
  lines.forEach((raw, index) => {
    const line = code(raw);
    const found = /\bcatch\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*\{|\.catch\(\s*\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>/.exec(line);
    if (!found) return;
    const id = found[1] || found[2];
    let depth = 0;
    let started = false;
    let end = index;
    const startCol = found.index;
    for (let i = index; i < lines.length; i += 1) {
      const text = i === index ? code(lines[i]).slice(startCol) : code(lines[i]);
      for (const ch of text) {
        if (ch === '{' || ch === '(') { depth += 1; started = true; }
        if (ch === '}' || ch === ')') depth -= 1;
      }
      end = i;
      if (started && depth <= 0) break;
    }
    out.push({ id, start: index, end });
  });
  return out;
}

/** True when `before` ends inside the argument list of a `diag.<fn>(` call. */
function insideDoorCall(before) {
  const at = before.lastIndexOf('diag.');
  if (at < 0) return false;
  let depth = 0;
  for (const ch of before.slice(at)) depth += ch === '(' ? 1 : ch === ')' ? -1 : 0;
  return depth > 0;
}

function census() {
  const violations = [];
  const annotations = {};
  for (const path of files(SRC)) {
    const file = relative(ROOT, path);
    if (file === DOOR) continue;
    const lines = readFileSync(path, 'utf8').split('\n');
    const flagged = new Set();
    const flag = (i, rule) => {
      const slug = annotation(lines[i]);
      if (slug) { flagged.add(i); return; }
      violations.push(`${file}:${i + 1} ${rule}: ${lines[i].trim().slice(0, 120)}`);
    };
    lines.forEach((raw, i) => {
      const line = code(raw);
      if (/\bconsole\.\w+/.test(line)) violations.push(`${file}:${i + 1} R1 console outside the door: ${raw.trim().slice(0, 120)}`);
      if (/\.message\b/.test(line.replace(/diag\.\w+\([^)]*\)/g, ''))) flag(i, 'R3 .message read');
      if (/\bcause\s*[:=](?!=)/.test(line)) flag(i, 'R3 cause attached');
      if (/(?<![\w.])fetch\(|(?<!get )fetchFn\(|transport\(|\.json\(\)|\.text\(\)|\.arrayBuffer\(\)/.test(line) && !/diag\.guard|readBody/.test(line)) flag(i, 'R4 unguarded transport or body read');
    });
    for (const { id, start, end } of catches(lines)) {
      for (let i = start; i <= end; i += 1) {
        const line = code(lines[i]);
        const uses = [...line.matchAll(new RegExp(`(?<![\\w$.])${id.replace('$', '\\$')}(?![\\w$])`, 'g'))];
        for (const use of uses) {
          if (i === start && line.slice(0, use.index).match(/catch\s*\(\s*\(?\s*$/)) continue; // the binding itself
          const before = line.slice(0, use.index);
          const after = line.slice(use.index + id.length);
          if (insideDoorCall(before)) continue;
          if (PROPERTY_TEST.test(after)) continue;
          if (new RegExp(`\\b(${HANDLERS.join('|')})\\([^)]*$`).test(before)) continue;
          if (/(===|!==)\s*$/.test(before)) continue;
          flag(i, `R2 caught '${id}' used outside the door`);
          break;
        }
      }
    }
    for (const i of flagged) {
      const key = `${file} ${annotation(lines[i])}`;
      annotations[key] = (annotations[key] || 0) + 1;
    }
  }
  return { violations, annotations };
}

describe('diagnostics door source census', () => {
  const result = census();

  it('finds no console call, catch use, message read, cause or transport call outside the door', () => {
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
