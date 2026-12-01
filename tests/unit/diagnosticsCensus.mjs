/**
 * Structural source census for the diagnostics door (SDK-JS-NODE-CALLER-1 fix r2, parser-based since fix r4).
 *
 * Every diagnostic in `src/` goes through `src/diagnostics.js`. Each source file is parsed with the TypeScript
 * parser (a syntax tree, so line breaks, bracket access and aliasing do not hide anything) and the census fails on:
 *   R1 any reference to `console` outside the door: the identifier itself (a call, `console['warn']`, an alias
 *      `const c = console`, a destructure `const { warn } = console`, `globalThis.console`), the string 'console'
 *      (`globalThis['console']`, `Reflect.get(globalThis, 'console')`), and a computed read of a global object
 *      (`globalThis[name]`). Never annotatable.
 *   R2 a caught value used other than as a direct argument of a `diag.*` call, a property test
 *      (`.status/.name/.recoverable/.retryAfterMs/.code`, `.detail.detail.reason`), an `instanceof`/equality
 *      operand, a `typeof` operand, or a direct argument of a reviewed internal handler. Caught values are the
 *      binding of every `catch (...)` clause, however it is formatted, and the first parameter of every function
 *      passed to `.catch(fn)` or as the second argument of `.then(ok, fn)`. A destructured binding is a use.
 *      A function passed by reference to `.catch`/`.then` is a use too.
 *   R3 a `message` read (`.message`, `['message']`, `{ message }` destructure) or a `cause` attachment
 *      (`cause:` / `{ cause }` in an object literal, `x.cause = ...`, `x['cause'] = ...`).
 *   R4 a call into a transport (`fetch`, `fetchFn`, `transport`) or a body reader (`.json()`, `.text()`,
 *      `.arrayBuffer()`, dot or bracket) with no `diag.guard(...)` or `readBody(...)` call around it.
 * R2-R4 hits pass only with `// diag-door: <slug>` on the hit's line; the (file, slug) multiset of annotated lines
 * is pinned by the test, so a new skip of the door turns it red until someone reviews it.
 */
import ts from 'typescript';

export const DOOR = 'src/diagnostics.js';

// Internal handlers a caught value may be passed to; each was read and uses the door or reads status fields only.
export const HANDLERS = new Set(['isRetryable', 'recover', 'terminal', 'attachKey', 'mapAdmissionError', 'mapStageError',
  'nameRefusal', 'networkMessage', 'isAbortError', 'isCallerReason', 'reportError', 'classify', 'isChunkLoadError',
  'shouldRecover']);
const PROPERTY_TESTS = new Set(['status', 'name', 'recoverable', 'retryAfterMs', 'code']);
const COMPARE = new Set([ts.SyntaxKind.InstanceOfKeyword, ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);
const GLOBALS = new Set(['globalThis', 'window', 'self', 'global']);
const TRANSPORTS = new Set(['fetch', 'fetchFn', 'transport']);
const READERS = new Set(['json', 'text', 'arrayBuffer']);

// ============================================================================
// 1. Syntax helpers
// ============================================================================

const isFunctionLike = (node) => ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)
  || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node) || ts.isGetAccessor(node) || ts.isSetAccessor(node);

/** The literal text of a string or no-substitution template, else undefined. */
function literal(node) {
  return node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : undefined;
}

/** `x.name` or `x['name']`: the accessed name, else undefined. */
function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node)) return literal(node.argumentExpression);
  return undefined;
}

/** The expression a member access reads from. */
function memberObject(node) {
  return ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) ? node.expression : undefined;
}

/** True for a call `diag.<anything>(...)`. */
function isDoorCall(node) {
  if (!node || !ts.isCallExpression(node)) return false;
  const callee = node.expression;
  return (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))
    && ts.isIdentifier(callee.expression) && callee.expression.text === 'diag';
}

/** True when `node` is one of the call's arguments (not its callee). */
function isArgumentOf(node, call) {
  return Boolean(call && ts.isCallExpression(call) && call.arguments.includes(node));
}

/** Names bound by a binding name (identifier or pattern). */
function boundNames(name, out = []) {
  if (!name) return out;
  if (ts.isIdentifier(name)) out.push(name.text);
  else if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const el of name.elements) if (!ts.isOmittedExpression(el)) boundNames(el.name, out);
  }
  return out;
}

/** True when `node` (a function or catch clause) rebinds `id`, so its body is a different scope for `id`. */
function rebinds(node, id) {
  if (ts.isCatchClause(node)) return boundNames(node.variableDeclaration?.name).includes(id);
  if (isFunctionLike(node)) return node.parameters.some((p) => boundNames(p.name).includes(id));
  return false;
}

// ============================================================================
// 2. One file
// ============================================================================

function scanFile(file, text, report) {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : file.endsWith('.ts') ? ts.ScriptKind.TS
    : file.endsWith('.jsx') ? ts.ScriptKind.JSX : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const line = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
  const hit = (node, rule, annotatable = true) => report(line(node), rule, annotatable);

  // R2: every use of a caught binding inside its handler body.
  const caughtUses = (id, body) => {
    const visit = (node) => {
      if (node !== body && rebinds(node, id)) return;
      if (ts.isIdentifier(node) && node.text === id && isUse(node)) checkUse(node, id);
      ts.forEachChild(node, visit);
    };
    visit(body);
  };
  const isUse = (node) => {
    const p = node.parent;
    if (ts.isPropertyAccessExpression(p) && p.name === node) return false;
    if ((ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p) || ts.isPropertyDeclaration(p)) && p.name === node) return false;
    if (ts.isBindingElement(p) && p.propertyName === node) return false;
    if ((ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p)) && p.name === node) return false;
    return true;
  };
  const checkUse = (node, id) => {
    const p = node.parent;
    if (isDoorCall(p) && isArgumentOf(node, p)) return;
    if (ts.isCallExpression(p) && isArgumentOf(node, p) && ts.isIdentifier(p.expression) && HANDLERS.has(p.expression.text)) return;
    if (ts.isTypeOfExpression(p)) return;
    if (ts.isBinaryExpression(p) && COMPARE.has(p.operatorToken.kind)) return;
    if (memberObject(p) === node) {
      const name = memberName(p);
      if (PROPERTY_TESTS.has(name)) return;
      if (name === 'detail' && memberName(p.parent) === 'detail' && memberObject(p.parent) === p
        && memberName(p.parent.parent) === 'reason' && memberObject(p.parent.parent) === p.parent) return;
    }
    hit(node, `R2 caught '${id}' used outside the door`);
  };
  const handler = (fn, label) => {
    if (!fn) return;
    if (!isFunctionLike(fn)) { hit(fn, `R2 ${label} handler passed by reference`); return; }
    const param = fn.parameters[0];
    if (!param) return;
    if (!ts.isIdentifier(param.name)) { hit(param, `R2 ${label} binding destructured`); return; }
    caughtUses(param.name.text, fn.body);
  };

  const visit = (node) => {
    // R1
    if (ts.isIdentifier(node) && node.text === 'console') hit(node, 'R1 console outside the door', false);
    if (literal(node) === 'console') hit(node, 'R1 console named by a string', false);
    if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression) && GLOBALS.has(node.expression.text)
      && literal(node.argumentExpression) === undefined) hit(node, 'R1 computed global read', false);

    // R2
    if (ts.isCatchClause(node) && node.variableDeclaration) {
      const name = node.variableDeclaration.name;
      if (ts.isIdentifier(name)) caughtUses(name.text, node.block);
      else hit(name, 'R2 catch binding destructured');
    }
    if (ts.isCallExpression(node)) {
      const method = memberName(node.expression);
      if (method === 'catch') handler(node.arguments[0], '.catch');
      if (method === 'then' && node.arguments.length > 1) handler(node.arguments[1], '.then rejection');
    }

    // R3 (a read inside a `diag.*(...)` argument goes through the door; a parameter destructure is the caller's input)
    if (memberName(node) === 'message' && !insideDoorArgument(node)) hit(node, 'R3 .message read');
    if (ts.isBindingElement(node) && !inParameter(node)
      && (node.propertyName ? memberKey(node.propertyName) : boundNames(node.name)[0]) === 'message') hit(node, 'R3 .message read');
    if ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) && memberKey(node.name) === 'cause') hit(node, 'R3 cause attached');
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && memberName(node.left) === 'cause') hit(node, 'R3 cause attached');

    // R4
    if (ts.isCallExpression(node) && isTransportCall(node) && !guarded(node)) hit(node, 'R4 unguarded transport or body read');

    ts.forEachChild(node, visit);
  };
  visit(sf);
}

/** True when `node` sits inside an argument of a `diag.*(...)` call. */
function insideDoorArgument(node) {
  for (let child = node, p = node.parent; p; child = p, p = p.parent) {
    if (isDoorCall(p) && p.arguments.includes(child)) return true;
  }
  return false;
}

/** True when a binding element belongs to a function parameter's pattern. */
function inParameter(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isParameter(p)) return true;
    if (!ts.isObjectBindingPattern(p) && !ts.isArrayBindingPattern(p) && !ts.isBindingElement(p)) return false;
  }
  return false;
}

function memberKey(name) {
  if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name)) return name.text;
  if (ts.isStringLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name)) return literal(name.expression);
  return undefined;
}

function isTransportCall(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return TRANSPORTS.has(callee.text);
  const name = memberName(callee);
  if (name === 'fetchFn' || name === 'fetch' || name === 'transport') return true;
  return READERS.has(name) && call.arguments.length === 0;
}

/** True when a `diag.guard(...)` or `readBody(...)` call encloses the node. */
function guarded(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (!ts.isCallExpression(p)) continue;
    const callee = p.expression;
    if (ts.isIdentifier(callee) && callee.text === 'readBody') return true;
    if (isDoorCall(p) && memberName(callee) === 'guard') return true;
  }
  return false;
}

// ============================================================================
// 3. Census over many files
// ============================================================================

/** `sources`: `[{ file, text }]` with repo-relative paths. Returns `{ violations, annotations }`. */
export function censusOf(sources) {
  const violations = [];
  const annotations = {};
  for (const { file, text } of sources) {
    if (file === DOOR) continue;
    const lines = text.split('\n');
    const annotated = new Set();
    const seen = new Set();
    scanFile(file, text, (i, rule, annotatable) => {
      const slug = /\/\/ diag-door: ([a-z-]+)/.exec(lines[i])?.[1];
      if (annotatable && slug) { annotated.add(i); return; }
      const message = `${file}:${i + 1} ${rule}: ${lines[i].trim().slice(0, 120)}`;
      if (!seen.has(message)) { seen.add(message); violations.push(message); }
    });
    for (const i of annotated) {
      const key = `${file} ${/\/\/ diag-door: ([a-z-]+)/.exec(lines[i])[1]}`;
      annotations[key] = (annotations[key] || 0) + 1;
    }
  }
  return { violations, annotations };
}
