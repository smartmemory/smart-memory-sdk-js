// Parameter assignability, 2.0.11 against the candidate, in ONE program (SDK-JS-NODE-CALLER-1 fix r4, delta 3 M1).
// The member census checks presence, `any` and optionality; this checks that every argument a strict 2.0.11
// consumer could pass is still accepted: for each method, constructor and function present in both builds, each
// 2.0.11 parameter type must be assignable to the candidate's parameter type at the same position.
// Usage: node tests/types/compat/assignability.mjs <2.0.11 packageDir> <candidate packageDir>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { COMPILER_OPTIONS } from './check.mjs';

const BASE_NAME = 'sdk-js-baseline';
const ENTRIES = { root: '', core: '/core' };

function install(dir, packageDir, name) {
  const pkg = path.join(dir, 'node_modules', ...name.split('/'));
  fs.mkdirSync(pkg, { recursive: true });
  for (const e of ['package.json', 'dist', 'types']) {
    if (fs.existsSync(path.join(packageDir, e))) fs.cpSync(path.join(packageDir, e), path.join(pkg, e), { recursive: true });
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8'));
  fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ ...manifest, name }));
}

/** Returns `[{ key, base, cand }]`: each 2.0.11 parameter the candidate no longer accepts. */
export function narrowed(baseDir, candDir) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdk-assign-'));
  try {
    install(dir, baseDir, BASE_NAME);
    install(dir, candDir, '@smartmemory/sdk-js');
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'c', type: 'module', private: true }));
    const file = path.join(dir, 'c.ts');
    fs.writeFileSync(file, Object.entries(ENTRIES).map(([k, sub]) =>
      `import * as base_${k} from '${BASE_NAME}${sub}';\nimport * as cand_${k} from '@smartmemory/sdk-js${sub}';\nvoid base_${k}; void cand_${k};`).join('\n'));
    const { options } = ts.convertCompilerOptionsFromJson({ ...COMPILER_OPTIONS, lib: ['ES2022', 'DOM'] }, dir);
    const program = ts.createProgram([file], options);
    const checker = program.getTypeChecker();
    const sf = program.getSourceFile(file);
    const out = [];
    const seen = new Set();
    const isPrivate = (sym) => (sym?.declarations ?? []).some((d) => ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Private);
    const typeOf = (sym, at) => checker.getTypeOfSymbolAtLocation(sym, at);

    // Only members the SDK itself declares (a lib method such as `Array#map` reached through a field is not SDK API).
    const fromBase = (sym) => (sym?.declarations ?? []).some((d) => d.getSourceFile().fileName.includes(`/${BASE_NAME}/`));
    const compareSignature = (key, bSig, cSig, at) => {
      // A generic signature's type parameters belong to one build each, so they are never mutually assignable.
      if (bSig.getTypeParameters()?.length || cSig.getTypeParameters()?.length) return;
      const bParams = bSig.getParameters();
      const cParams = cSig.getParameters();
      const cRest = cSig.hasRestParameter?.() ?? false;
      bParams.forEach((q, i) => {
        if (i >= cParams.length && !cRest) { out.push({ key: `${key}(#${i})`, base: 'present', cand: 'parameter removed' }); return; }
        const bt = typeOf(q, at);
        const ct = checker.getTypeAtPosition ? checker.getTypeAtPosition(cSig, i) : typeOf(cParams[Math.min(i, cParams.length - 1)], at);
        if (!checker.isTypeAssignableTo(bt, ct)) {
          out.push({ key: `${key}(#${i})`, base: checker.typeToString(bt).slice(0, 160), cand: checker.typeToString(ct).slice(0, 160) });
        }
      });
    };
    const compareCallable = (key, bt, ct, at) => {
      for (const [kind, get] of [['', (t) => t.getCallSignatures()], ['.new', (t) => t.getConstructSignatures()]]) {
        const bs = get(bt);
        const cs = get(ct);
        // A candidate that became overloaded is compared on its last, widest signature.
        if (bs.length === 1 && cs.length) compareSignature(`${key}${kind}`, bs[0], cs.at(-1), at);
      }
    };
    const compareMembers = (prefix, bType, cType, at, depth) => {
      for (const p of checker.getPropertiesOfType(bType)) {
        const name = p.getName();
        if (name.startsWith('#') || name === 'prototype' || isPrivate(p) || !fromBase(p)) continue;
        const cp = checker.getPropertyOfType(cType, name);
        if (!cp || isPrivate(cp)) continue; // presence is the member census's job
        const bt = typeOf(p, at);
        const ct = typeOf(cp, at);
        const key = `${prefix}.${name}`;
        compareCallable(key, bt, ct, at);
        // One level into API objects hung on a client (`client.memories.feedback`).
        if (depth < 1 && !bt.getCallSignatures().length && (bt.flags & ts.TypeFlags.Object) && !seen.has(bt)) {
          seen.add(bt);
          compareMembers(key, bt, ct, at, depth + 1);
        }
      }
    };

    const ns = {};
    for (const stmt of sf.statements) {
      if (!ts.isImportDeclaration(stmt)) continue;
      const id = stmt.importClause.namedBindings.name;
      const sym = checker.getSymbolAtLocation(id);
      ns[id.text] = { at: stmt, exports: checker.getExportsOfModule(checker.getAliasedSymbol(sym) ?? sym) };
    }
    for (const entry of Object.keys(ENTRIES)) {
      const b = ns[`base_${entry}`];
      const c = ns[`cand_${entry}`];
      for (const exp of b.exports) {
        const bs = exp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exp) : exp;
        if (!(bs.flags & ts.SymbolFlags.Value)) continue;
        const cexp = c.exports.find((e) => e.getName() === exp.getName());
        if (!cexp) continue;
        const cs = cexp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(cexp) : cexp;
        const key = `${entry}:${exp.getName()}`;
        const bt = typeOf(bs, b.at);
        const ct = typeOf(cs, c.at);
        compareCallable(key, bt, ct, b.at);
        compareMembers(`${key}.static`, bt, ct, b.at, 1);
        const bCtor = bt.getConstructSignatures();
        const cCtor = ct.getConstructSignatures();
        if (bCtor.length && cCtor.length) {
          compareMembers(`${key}#`, checker.getReturnTypeOfSignature(bCtor[0]), checker.getReturnTypeOfSignature(cCtor[0]), b.at, 0);
        }
      }
    }
    return out;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [baseDir, candDir] = process.argv.slice(2);
  const found = narrowed(path.resolve(baseDir), path.resolve(candDir));
  for (const f of found) console.log(`narrowed ${f.key}: 2.0.11 ${f.base} -> ${f.cand}`);
  console.log(`${found.length} narrowed parameter(s)`);
  process.exit(found.length ? 1 : 0);
}
