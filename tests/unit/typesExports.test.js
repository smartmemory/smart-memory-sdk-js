// SDK-JS-NODE-CALLER-1 fix r1 (HIGH 1, MEDIUM 6): the declarations name exactly the value exports each entry has,
// and every export target is a file the package ships.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

/** Value (not type-only) export names of a declaration file, as TypeScript resolves them. */
function declaredValueExports(file) {
  const program = ts.createProgram([resolve(root, file)], {
    strict: true, noEmit: true, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'], module: ts.ModuleKind.Node16,
    moduleResolution: ts.ModuleResolutionKind.Node16, skipLibCheck: false, types: [],
  });
  const diagnostics = ts.getPreEmitDiagnostics(program).filter(d => d.file && d.file.fileName.startsWith(root));
  expect(diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'))).toEqual([]);
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(resolve(root, file));
  return checker.getExportsOfModule(checker.getSymbolAtLocation(source))
    .filter(sym => (checker.getAliasedSymbol && sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym).flags & ts.SymbolFlags.Value)
    .map(sym => sym.name).sort();
}

describe('declarations match the runtime export lists', () => {
  for (const [entry, declaration] of [['src/index.js', 'types/index.d.ts'], ['src/core.js', 'types/core.d.ts']]) {
    it(`${entry} value exports equal ${declaration}`, async () => {
      const runtime = Object.keys(await import(resolve(root, entry))).sort();
      expect(declaredValueExports(declaration)).toEqual(runtime);
    });
  }

  it('the sizes the review enumerated still hold (root 56, core 28)', async () => {
    expect(Object.keys(await import('../../src/index.js')).length).toBe(56);
    expect(Object.keys(await import('../../src/core.js')).length).toBe(28);
  });

  it('PolicyAPI is not promised as a value export of either entry', () => {
    expect(declaredValueExports('types/index.d.ts')).not.toContain('PolicyAPI');
    expect(declaredValueExports('types/core.d.ts')).not.toContain('PolicyAPI');
  });

  it('the root and core entries resolve to their own declaration files', () => {
    expect(pkg.exports['.'].types).toBe('./types/index.d.ts');
    expect(pkg.exports['./core'].types).toBe('./types/core.d.ts');
  });
});

describe('every export target ships in the package', () => {
  it('no export condition points outside the packed file list', () => {
    const packed = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: root, encoding: 'utf8' }))[0]
      .files.map(f => f.path);
    const targets = [];
    const walk = (value) => {
      if (typeof value === 'string') targets.push(value.replace(/^\.\//, ''));
      else if (value && typeof value === 'object') Object.values(value).forEach(walk);
    };
    walk(pkg.exports);
    walk([pkg.main, pkg.module]);
    const conditions = JSON.stringify(pkg.exports);
    expect(conditions).not.toContain('"development"'); // the source files it named are not published
    const missing = targets.filter(t => !packed.includes(t));
    expect(missing, `run \`npm run build\` first if dist targets are listed: ${missing}`).toEqual([]);
    for (const t of targets) expect(existsSync(resolve(root, t))).toBe(true);
  });
});

describe('a strict consumer compiles against the packed type entries', () => {
  // update-* compile tests/types/update-result.ts: strict, exactOptionalPropertyTypes and no strictNullChecks.
  for (const mode of ['bundler', 'node16', 'update-strict', 'update-exact', 'update-loose']) {
    it(`tests/types/tsconfig.${mode}.json passes tsc --noEmit`, () => {
      const tsc = resolve(root, 'node_modules/typescript/bin/tsc');
      let output = '';
      try {
        execFileSync('node', [tsc, '-p', `tests/types/tsconfig.${mode}.json`], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
      } catch (error) {
        output = `${error.stdout}${error.stderr}`;
      }
      expect(output).toBe('');
    }, 60000);
  }
});
