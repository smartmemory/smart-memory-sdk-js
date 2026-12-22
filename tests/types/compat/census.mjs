// Member census of the root and core entries as a strict Node16 consumer sees them (SDK-JS-NODE-CALLER-1 fix r3).
// For every value export: its own type, and for a class its static and instance members, each method's return
// type and each method parameter. Returns Map(key -> { any, optional }) so two builds can be compared:
// a member of the 2.0.11 build must still exist in the candidate and must not have become `any`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { COMPILER_OPTIONS } from './check.mjs';

const ENTRIES = { root: '@smartmemory/sdk-js', core: '@smartmemory/sdk-js/core' };

export function census(packageDir) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdk-census-'));
  try {
    const pkg = path.join(dir, 'node_modules', '@smartmemory', 'sdk-js');
    fs.mkdirSync(pkg, { recursive: true });
    for (const e of ['package.json', 'dist', 'types']) {
      if (fs.existsSync(path.join(packageDir, e))) fs.cpSync(path.join(packageDir, e), path.join(pkg, e), { recursive: true });
    }
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'c', type: 'module', private: true }));
    const file = path.join(dir, 'c.ts');
    fs.writeFileSync(file, Object.entries(ENTRIES).map(([k, m]) => `import * as ${k} from '${m}';\nvoid ${k};`).join('\n'));
    const { options } = ts.convertCompilerOptionsFromJson({ ...COMPILER_OPTIONS, lib: ['ES2022', 'DOM'] }, dir);
    const program = ts.createProgram([file], options);
    const checker = program.getTypeChecker();
    const sf = program.getSourceFile(file);
    const out = new Map();
    const isAny = (t) => (t.flags & ts.TypeFlags.Any) !== 0;
    const isPrivate = (sym) => (sym?.declarations ?? []).some((d) => ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Private);
    const put = (key, type, sym) => out.set(key.replace(/@\d+/g, ''), {
      any: isAny(type), optional: !!(sym && (sym.flags & ts.SymbolFlags.Optional)), private: isPrivate(sym),
      type: checker.typeToString(type).slice(0, 120),
    });
    const members = (prefix, type, at) => {
      for (const p of checker.getPropertiesOfType(type)) {
        const name = p.getName();
        if (name.startsWith('#') || name === 'prototype') continue;
        const t = checker.getTypeOfSymbolAtLocation(p, at);
        const key = `${prefix}.${name}`;
        put(key, t, p);
        if (isPrivate(p)) continue;
        // An overloaded method is read by its last signature, the one `Parameters` and `ReturnType` see.
        const sig = t.getCallSignatures().at(-1);
        if (sig) {
          put(`${key}()`, checker.getReturnTypeOfSignature(sig));
          sig.getParameters().forEach((q, i) => put(`${key}(#${i})`, checker.getTypeOfSymbolAtLocation(q, at), q));
        }
      }
    };
    for (const stmt of sf.statements) {
      if (!ts.isImportDeclaration(stmt)) continue;
      const ns = stmt.importClause.namedBindings.name;
      const nsSym = checker.getSymbolAtLocation(ns);
      for (const exp of checker.getExportsOfModule(checker.getAliasedSymbol(nsSym) ?? nsSym)) {
        const sym = exp.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exp) : exp;
        if (!(sym.flags & ts.SymbolFlags.Value)) continue;
        const key = `${ns.text}:${exp.getName()}`;
        const t = checker.getTypeOfSymbolAtLocation(sym, stmt);
        put(key, t, sym);
        const ctors = t.getConstructSignatures();
        if (ctors.length) {
          members(`${key}.static`, t, stmt);
          members(`${key}#`, checker.getReturnTypeOfSignature(ctors[0]), stmt);
          ctors[0].getParameters().forEach((q, i) => put(`${key}.new(#${i})`, checker.getTypeOfSymbolAtLocation(q, stmt), q));
        } else {
          members(key, t, stmt);
          const sigs = t.getCallSignatures();
          if (sigs.length === 1) put(`${key}()`, checker.getReturnTypeOfSignature(sigs[0]));
        }
      }
    }
    return out;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Members of `base` missing from `cand`, members that became `any`, and parameters that became required.
 * One allowance: an underscore member the source JSDoc marks `@private` is declared `private` (its calls are not
 * compared). The 2.0.11 inference ignored the tag; reading it is a type error now, calling it never was supported.
 */
export function regressions(base, cand) {
  const out = [];
  for (const [key, b] of base) {
    const c = cand.get(key);
    const owner = cand.get(key.replace(/(\(\)|\(#\d+\))$/, ''));
    if (owner?.private && /[#.]_[^.#]*(\(\)|\(#\d+\))$/.test(key)) continue;
    if (c?.private && /[#.]_[^.#]*$/.test(key)) continue;
    if (!c) out.push(`missing ${key}`);
    else if (!b.any && c.any) out.push(`any ${key} (2.0.11: ${b.type})`);
    else if (key.includes('(#') && b.optional && !c.optional) out.push(`required ${key}`);
  }
  return out;
}

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  const [baseDir, candDir] = process.argv.slice(2);
  const base = census(path.resolve(baseDir));
  const cand = census(path.resolve(candDir));
  const regs = regressions(base, cand);
  for (const r of regs) console.log(r);
  console.log(`${base.size} baseline members, ${cand.size} candidate members, ${regs.length} regression(s)`);
  process.exit(regs.length ? 1 : 0);
}
