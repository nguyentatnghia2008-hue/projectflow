import fs from 'node:fs';
import path from 'node:path';

const FORBIDDEN_PACKAGES = [
  'express',
  'firebase-admin',
  '@google/genai',
  '@google/generative-ai',
  'fastify',
  'koa',
  'hono',
  'redux',
  '@tanstack/react-query',
] as const;

const FORBIDDEN_ROOT_OR_SRC_ENTRIES = ['server.ts', 'server.js', 'api'] as const;

interface PackageJsonShape {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function collectSourceFiles(dirPath: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dirPath)) {
    return results;
  }
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function getLineNumberFromIndex(content: string, index: number): number {
  return content.slice(0, index).split(/\r?\n/).length;
}

function main(): void {
  const rootDir = process.cwd();
  const srcDir = path.join(rootDir, 'src');
  const violations: string[] = [];

  // 1. Check package.json for forbidden dependencies
  const pkgPath = path.join(rootDir, 'package.json');
  const pkgRaw = fs.readFileSync(pkgPath, 'utf8');
  const pkg = JSON.parse(pkgRaw) as PackageJsonShape;
  const declaredDeps = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);

  for (const forbidden of FORBIDDEN_PACKAGES) {
    if (declaredDeps.has(forbidden)) {
      violations.push(`Forbidden package "${forbidden}" found in package.json`);
    }
  }

  // 2. Check root and src/ for server.ts, server.js, or api/
  for (const baseDir of [rootDir, srcDir]) {
    const relBase = path.relative(rootDir, baseDir) || '.';
    for (const entry of FORBIDDEN_ROOT_OR_SRC_ENTRIES) {
      const candidate = path.join(baseDir, entry);
      if (fs.existsSync(candidate)) {
        const displayPath = relBase === '.' ? entry : `${relBase}/${entry}`;
        violations.push(`Forbidden server/API path found: ${displayPath}`);
      }
    }
  }

  // 3. Scan .ts/.tsx files inside src/ ONLY
  const srcFiles = collectSourceFiles(srcDir);
  const cachePattern =
    /\b(?:persistentLocalCache|enableIndexedDbPersistence|enableMultiTabIndexedDbPersistence)\b/;
  const revIncrementPattern = /\brev\s*:\s*increment\s*\(/;
  const setDocMergePattern = /\bsetDoc\s*\([\s\S]*?\bmerge\s*:\s*true\b/g;

  for (const filePath of srcFiles) {
    const relFile = path.relative(rootDir, filePath).replace(/\\/g, '/');
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNo = i + 1;

      const cacheMatch = cachePattern.exec(line);
      if (cacheMatch) {
        violations.push(
          `${relFile}:${lineNo} - Forbidden persistence usage "${cacheMatch[0]}"`
        );
      }

      if (revIncrementPattern.test(line)) {
        violations.push(
          `${relFile}:${lineNo} - Forbidden "rev: increment(...)" usage (must use currentRev + 1)`
        );
      }
    }

    for (const mergeMatch of content.matchAll(setDocMergePattern)) {
      const lineNo = getLineNumberFromIndex(content, mergeMatch.index);
      violations.push(
        `${relFile}:${lineNo} - Forbidden "setDoc(..., { merge: true })" usage`
      );
    }
  }

  if (violations.length > 0) {
    console.error('verify:deps FAILED with the following violations:');
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    process.exit(1);
  }

  console.log(
    `verify:deps PASSED (${srcFiles.length} src files scanned, 0 forbidden dependencies or patterns).`
  );
  process.exit(0);
}

main();
