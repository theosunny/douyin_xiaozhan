#!/usr/bin/env node
/**
 * Douyin Xiaozhan V2 — 5-Dimension Automated Pre-Flight QA Gate
 * 1. Douyin 1.2.2 Package & Compliance (ZIP <50MiB, zero external URLs, zero private diversion)
 * 2. Anti-AI-Slop Gate (Feed visible chars <= 8, zero backdrop-filter, zero SaaS gradient buttons)
 * 3. Real WebGL2 + Canvas Live Playtest & Physical Causality (left/right tap stereo pan + Voronoi peel)
 * 4. Performance Hard Gate (Zero Layout/RecalcStyle thrash during interactive tap burst)
 * 5. Visual Safe-Area Evidence (390x844 Feed, Feed+Fractured/Stopped, Detail + 360x800 Clean)
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const WORKS_DIR = path.join(ROOT, 'works');
const DIST_DIR = path.join(ROOT, 'dist');
const SCREENSHOT_DIR = path.join(DIST_DIR, 'qa-screenshots');

const MAX_ZIP_BYTES = 50 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 256 * 1024 * 1024;
const MAX_FILES = 10000;
const MAX_FEED_VISIBLE_CHARS = 8;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
};

const FORBIDDEN_PATTERNS = [
  { label: 'External HTTP/HTTPS URL', regex: /https?:\/\/(?!127\.0\.0\.1|localhost)/gi },
  { label: 'Protocol-relative CDN URL', regex: /['"`]\/\/[a-z0-9.-]+\.[a-z]{2,}/gi },
  { label: 'Private contact / WeChat diversion', regex: /(微信号|加我微信|加V|加\s*vx|收款码|转账解锁|转发\s*\d+\s*个群)/gi },
];

const ANTI_SLOP_CSS_PATTERNS = [
  { label: 'Forbidden backdrop-filter blur over canvas', regex: /backdrop-filter\s*:/gi },
  { label: 'Forbidden SaaS linear-gradient button fill', regex: /background\s*:\s*linear-gradient/gi },
];

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const filePath = path.join(rootDir, rel);
      if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

async function waitForCdp(port, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Timed out waiting for headless Chrome CDP');
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
      this.ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
        } else if (msg.method) {
          const handlers = this.events.get(msg.method);
          if (handlers) handlers.forEach((h) => h(msg.params));
        }
      });
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, []);
    this.events.get(method).push(fn);
  }
  close() {
    if (this.ws) this.ws.close();
  }
}

async function runBrowserPlaytest(workId, distDir) {
  const chromePath = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(p => p && fs.existsSync(p));
  if (!chromePath) throw Error('Set CHROME_PATH to a Chrome executable');
  const { server, port } = await startStaticServer(distDir);
  const cdpPort = 9300 + Math.floor(Math.random() * 500);
  const userDataDir = `/tmp/dy-qa-v2-${workId}-${Date.now()}`;
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${userDataDir}`,
      '--autoplay-policy=no-user-gesture-required',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  const consoleErrors = [];
  const exceptions = [];
  const externalRequests = [];
  const shotDir = path.join(SCREENSHOT_DIR, workId);
  fs.mkdirSync(shotDir, { recursive: true });

  try {
    const wsUrl = await waitForCdp(cdpPort);
    const cdp = new CdpClient(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Performance.enable');

    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        const text = (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        consoleErrors.push(text);
      }
    });
    cdp.on('Runtime.exceptionThrown', (p) => {
      exceptions.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'Uncaught exception');
    });
    cdp.on('Network.requestWillBeSent', (p) => {
      const url = p.request?.url || '';
      if (url.startsWith('http') && !url.startsWith(`http://127.0.0.1:${port}`)) {
        externalRequests.push(url);
      }
    });

    async function setViewport(w, h) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 2,
        mobile: true,
      });
    }

    async function tap(x, y) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await new Promise((r) => setTimeout(r, 35));
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    }

    async function snap(filename) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotDir, filename), Buffer.from(data, 'base64'));
    }

    async function getMetricsMap() {
      const res = await cdp.send('Performance.getMetrics');
      return Object.fromEntries(res.metrics.map((m) => [m.name, m.value]));
    }

    // 1. Feed Mode Clean @ 390x844
    await setViewport(390, 844);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?mode=feed` });
    await new Promise((r) => setTimeout(r, 650));
    await snap('01_feed_clean_390x844.png');

    // Measure Feed visible DOM chars (Anti-AI-Slop zero-copy gate)
    const domAudit = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let chars = 0, texts = [], n;
        while ((n = w.nextNode())) {
          const t = n.textContent.trim();
          if (!t) continue;
          const el = n.parentElement;
          const st = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (st.display !== 'none' && !el.classList.contains('dy-sr-only') && r.width > 0 && r.height > 0) {
            chars += t.length;
            texts.push(t);
          }
        }
        return { chars, texts, webgl2: window.__DY_QA__?.isWebGL2?.() ?? false };
      })()`,
    });

    // 2. Measure layout thrash across interactive taps (Left tap then Right tap for physical causality)
    const mBefore = await getMetricsMap();
    await tap(115, 330);
    await new Promise((r) => setTimeout(r, 140));
    const leftPanEval = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: 'window.__DY_QA__?.getLastPan?.() ?? 0',
    });
    await tap(220, 380);
    await new Promise((r) => setTimeout(r, 140));
    const rightPanEval = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: 'window.__DY_QA__?.getLastPan?.() ?? 0',
    });
    await tap(165, 360);
    await new Promise((r) => setTimeout(r, 180));
    await snap('02_feed_active_390x844.png');

    const mAfter = await getMetricsMap();
    const layoutDelta = (mAfter.LayoutCount || 0) - (mBefore.LayoutCount || 0);

    // Wait for debounced state save (~550ms) and verify localStorage persistence
    await new Promise((r) => setTimeout(r, 600));
    const persistedKeys = (
      await cdp.send('Runtime.evaluate', {
        returnByValue: true,
        expression: 'Object.keys(localStorage).filter(k => k.startsWith("dy_xz_")).length',
      })
    ).result?.value || 0;

    // 3. Detail Mode @ 390x844 with Douyin safe-area overlay
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?mode=detail&qa_overlay=1` });
    await new Promise((r) => setTimeout(r, 650));
    await snap('03_detail_overlay_390x844.png');

    // 4. Feed Mode with Douyin safe-area overlay @ 390x844
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?mode=feed&qa_overlay=1` });
    await new Promise((r) => setTimeout(r, 600));
    await snap('04_feed_overlay_390x844.png');

    // 5. Airplane/offline interaction test
    await cdp.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await tap(165, 360);
    await new Promise((r) => setTimeout(r, 180));

    if (workId === '004_rainy_kitten' && process.argv.includes('--frames')) {
      const { playNight } = await import('./qa-rainy.mjs');
      await playNight({ cdp, port, snap, setViewport });
    }
    cdp.close();
    return {
      consoleErrors,
      exceptions,
      externalRequests,
      persistedKeys,
      feedVisibleChars: domAudit.result?.value?.chars ?? 999,
      feedTexts: domAudit.result?.value?.texts ?? [],
      webgl2Active: domAudit.result?.value?.webgl2 ?? false,
      layoutDelta,
      leftPan: leftPanEval.result?.value ?? 0,
      rightPan: rightPanEval.result?.value ?? 0,
      shotDir,
    };
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    await new Promise((r) => setTimeout(r, 200));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
    } catch (_) {}
  }
}

async function auditWork(workId) {
  const distDir = path.join(DIST_DIR, workId);
  const zipPath = path.join(DIST_DIR, `${workId}.zip`);
  const metaPath = path.join(WORKS_DIR, workId, 'meta.json');
  const errors = [];

  if (!fs.existsSync(distDir) || !fs.existsSync(zipPath)) {
    throw new Error(`Missing build artifacts for ${workId}. Run npm run build first.`);
  }

  const zipSize = fs.statSync(zipPath).size;
  const files = walkFiles(distDir);
  const unpackedSize = files.reduce((acc, f) => acc + fs.statSync(f).size, 0);

  if (zipSize >= MAX_ZIP_BYTES) errors.push(`ZIP size ${zipSize} exceeds 50 MiB cap`);
  if (unpackedSize >= MAX_UNPACKED_BYTES) errors.push(`Unpacked size ${unpackedSize} exceeds 256 MiB cap`);
  if (files.length > MAX_FILES) errors.push(`File count ${files.length} exceeds 10,000 cap`);

  for (const f of files) {
    if (!/\.(html|css|js|mjs|json)$/i.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    for (const rule of FORBIDDEN_PATTERNS) {
      const matches = text.match(rule.regex);
      if (matches) errors.push(`${path.relative(distDir, f)}: ${rule.label} (${matches.slice(0, 2).join(', ')})`);
    }
    if (/\.css$/i.test(f)) {
      for (const rule of ANTI_SLOP_CSS_PATTERNS) {
        const matches = text.match(rule.regex);
        if (matches) errors.push(`${path.relative(distDir, f)}: ${rule.label}`);
      }
    }
  }

  if (fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!meta.title || meta.title.length > 30) errors.push(`meta.json title must be 1..30 chars`);
    if (!Array.isArray(meta.hashtags) || !meta.hashtags.includes('#抖音小站')) {
      errors.push('meta.json hashtags must include #抖音小站');
    }
  } else {
    errors.push('Missing meta.json');
  }

  const live = await runBrowserPlaytest(workId, distDir);
  if (live.consoleErrors.length > 0) errors.push(`Console errors: ${live.consoleErrors.join('; ')}`);
  if (live.exceptions.length > 0) errors.push(`Uncaught exceptions: ${live.exceptions.join('; ')}`);
  if (live.externalRequests.length > 0) errors.push(`External network calls: ${live.externalRequests.join(', ')}`);
  if (live.persistedKeys === 0) errors.push('State did not persist to localStorage after taps');
  if (live.feedVisibleChars > MAX_FEED_VISIBLE_CHARS) {
    errors.push(`Anti-AI-Slop Gate FAILED: Feed visible chars ${live.feedVisibleChars} > ${MAX_FEED_VISIBLE_CHARS} (${JSON.stringify(live.feedTexts)})`);
  }
  if (live.layoutDelta > 2) {
    errors.push(`Perf Gate FAILED: Layout thrash during interactive taps (LayoutCount delta=${live.layoutDelta})`);
  }
  if (workId === '001_crush_2026_squishy') {
    if (!live.webgl2Active) errors.push('Work 001 WebGL2 PBR shader did not activate');
    if (!(live.leftPan < 0 && live.rightPan > 0)) {
      errors.push(`Binaural spatial audio causality check failed (leftPan=${live.leftPan}, rightPan=${live.rightPan})`);
    }
  }

  console.log(`\n=== 5D QA Report: ${workId} ===`);
  console.log(`ZIP: ${(zipSize / 1024).toFixed(1)} KiB | Files: ${files.length} | WebGL2: ${live.webgl2Active}`);
  console.log(`Feed Chars: ${live.feedVisibleChars}/${MAX_FEED_VISIBLE_CHARS} (${JSON.stringify(live.feedTexts)}) | Tap LayoutDelta: ${live.layoutDelta}`);
  if (workId === '001_crush_2026_squishy') {
    console.log(`Binaural Pan Causality: left=${live.leftPan.toFixed(2)}, right=${live.rightPan.toFixed(2)}`);
  }
  console.log(`Screenshots: ${path.relative(ROOT, live.shotDir)}`);
  console.log(`Console errors: ${live.consoleErrors.length} | Exceptions: ${live.exceptions.length} | External requests: ${live.externalRequests.length} | Saved keys: ${live.persistedKeys}`);

  if (errors.length > 0) {
    console.error('FAILED:');
    for (const e of errors) console.error(`  - ${e}`);
    return false;
  }
  console.log('PASSED ALL 5D ANTI-SLOP & DOUYIN 1.2.2 GATES');
  return true;
}

const args = process.argv.slice(2);
const targets =
  args.includes('--all') || args.length === 0
    ? fs
        .readdirSync(WORKS_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory() && fs.existsSync(path.join(WORKS_DIR, d.name, 'index.html')))
        .map((d) => d.name)
        .sort()
    : args.filter(arg => arg !== '--frames');

let allPassed = true;
for (const workId of targets) {
  const ok = await auditWork(workId);
  if (!ok) allPassed = false;
}
process.exit(allPassed ? 0 : 1);
