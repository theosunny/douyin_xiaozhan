#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WORKS_DIR = path.join(ROOT, 'works');
const CORE_DIR = path.join(ROOT, 'core');
const DIST_DIR = path.join(ROOT, 'dist');

function listWorks() {
  if (!fs.existsSync(WORKS_DIR)) return [];
  return fs
    .readdirSync(WORKS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(WORKS_DIR, d.name, 'index.html')))
    .map((d) => d.name)
    .sort();
}

function copyDirRewrite(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRewrite(srcPath, dstPath);
    } else if (entry.name === 'meta.json' || entry.name.startsWith('cover_')) {
      continue; // Keep portal metadata & cover artwork outside the game runtime package
    } else if (/\.(html|css|js|mjs)$/i.test(entry.name)) {
      let content = fs.readFileSync(srcPath, 'utf8');
      content = content.replaceAll('../../core/', './core/');
      fs.writeFileSync(dstPath, content, 'utf8');
    } else {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function buildWork(workId) {
  const srcDir = path.join(WORKS_DIR, workId);
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Work not found: ${workId}`);
  }
  const outDir = path.join(DIST_DIR, workId);
  const zipPath = path.join(DIST_DIR, `${workId}.zip`);

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(zipPath, { force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // Copy work files & rewrite ../../core/ -> ./core/
  copyDirRewrite(srcDir, outDir);

  // Copy shared core runtime into standalone package
  copyDirRewrite(CORE_DIR, path.join(outDir, 'core'));

  // Package into Douyin-ready ZIP
  execFileSync('zip', ['-r', '-q', zipPath, '.'], { cwd: outDir });

  const zipStat = fs.statSync(zipPath);
  const kb = (zipStat.size / 1024).toFixed(1);
  console.log(`Built ${workId} -> dist/${workId}.zip (${kb} KiB)`);
}

const args = process.argv.slice(2);
const targets = args.includes('--all') || args.length === 0 ? listWorks() : args;
if (targets.length === 0) {
  console.error('No works found under works/.');
  process.exit(1);
}

for (const workId of targets) {
  buildWork(workId);
}
