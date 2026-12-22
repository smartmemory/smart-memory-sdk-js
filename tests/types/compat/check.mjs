// Compiles the upgrade consumers in this folder against one built package (SDK-JS-NODE-CALLER-1 fix r3, delta M1).
// Usage: node tests/types/compat/check.mjs <packageDir> [consumer.ts ...]
// The package dir needs package.json, dist/ and types/. It is copied into a throwaway node_modules so the
// consumer resolves it exactly as an npm install would (strict, Node16, allowJs inference for JS-only entries).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = path.dirname(fileURLToPath(import.meta.url));

export const COMPILER_OPTIONS = {
  strict: true, noEmit: true, target: 'ES2022', lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
  module: 'Node16', moduleResolution: 'Node16', allowJs: true, checkJs: false, maxNodeModuleJsDepth: 2,
  skipLibCheck: false, types: [],
};

/** Compile `consumers` (file names in this folder) against `packageDir`. Returns formatted diagnostics.
 * `extraOptions` adds compiler options on top of COMPILER_OPTIONS (the exactOptionalPropertyTypes legs). */
export function check(packageDir, consumers, extraOptions = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdk-compat-'));
  try {
    const pkg = path.join(root, 'node_modules', '@smartmemory', 'sdk-js');
    fs.mkdirSync(pkg, { recursive: true });
    for (const entry of ['package.json', 'dist', 'types']) {
      const from = path.join(packageDir, entry);
      if (fs.existsSync(from)) fs.cpSync(from, path.join(pkg, entry), { recursive: true });
    }
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'consumer', type: 'module', private: true }));
    const files = consumers.map((name) => {
      const to = path.join(root, path.basename(name));
      fs.copyFileSync(path.resolve(here, name), to);
      return to;
    });
    const { options, errors } = ts.convertCompilerOptionsFromJson(
      { ...COMPILER_OPTIONS, ...extraOptions, lib: ['ES2022', 'DOM'] }, root);
    if (errors.length) throw new Error(ts.formatDiagnostics(errors, host(root)));
    const program = ts.createProgram(files, options);
    const diags = ts.getPreEmitDiagnostics(program);
    return diags.map((d) => ts.formatDiagnostic(d, host(root)).trim().replaceAll(root + path.sep, ''));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function host(root) {
  return { getCanonicalFileName: (f) => f, getCurrentDirectory: () => root, getNewLine: () => '\n' };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [packageDir, ...rest] = process.argv.slice(2);
  const consumers = rest.length ? rest : ['upgrade-root.ts', 'upgrade-core.ts'];
  const out = check(path.resolve(packageDir), consumers);
  for (const line of out) console.log(line);
  console.log(`${out.length} diagnostic(s) for ${consumers.join(', ')} against ${packageDir}`);
  process.exit(out.length ? 1 : 0);
}
