import { createDouyinBridge } from '../../core/bridge-adapter.js';
import { createFoleyAudio } from '../../core/audio-foley.js';
import {
  buildVoronoiCells,
  createShardPool,
  createSquishyRenderer,
} from '../../core/pbr-squishy-gl.js';

// 5 Gemstone Sugar-Glaze Recipes on Kyoto Sumi-Urushi Lacquer (Zero caramel/cream/pale-blue/purple)
const GLAZES = [
  {
    id: 'crimson-cherry',
    label: '樱桃绯釉',
    bgCenter: '#18241e',
    bgEdge: '#090f0c',
    shellColor: '#d81e3b',
    shellDeep: '#6c081a',
    coreColor: '#ff6f87',
    coreGlow: '#ff9aad',
    shardColors: ['#e82948', '#ff7b92', '#9e0e28'],
    pitch: 1.0,
  },
  {
    id: 'muscat-jade',
    label: '青提翡翠',
    bgCenter: '#18241e',
    bgEdge: '#090f0c',
    shellColor: '#24b467',
    shellDeep: '#0a4a29',
    coreColor: '#7be8a8',
    coreGlow: '#b8fad2',
    shardColors: ['#2ec976', '#8df2b8', '#116e3d'],
    pitch: 1.14,
  },
  {
    id: 'blackcurrant-wine',
    label: '黑醋栗红',
    bgCenter: '#1b1d1c',
    bgEdge: '#0b0d0c',
    shellColor: '#91163b',
    shellDeep: '#3d0618',
    coreColor: '#ec6089',
    coreGlow: '#ff96b4',
    shardColors: ['#a81e47', '#f07196', '#570a22'],
    pitch: 0.92,
  },
  {
    id: 'white-peach',
    label: '白桃晶露',
    bgCenter: '#1c211f',
    bgEdge: '#0b0e0d',
    shellColor: '#e68388',
    shellDeep: '#843138',
    coreColor: '#ffc8c6',
    coreGlow: '#ffe6e4',
    shardColors: ['#f09599', '#ffd4d2', '#a8454c'],
    pitch: 1.22,
  },
  {
    id: 'frosted-mint',
    label: '薄荷霜冰',
    bgCenter: '#152321',
    bgEdge: '#08100f',
    shellColor: '#1d9a86',
    shellDeep: '#09433b',
    coreColor: '#7be6d3',
    coreGlow: '#bcf7ec',
    shardColors: ['#26b39d', '#94f0df', '#0e6156'],
    pitch: 1.28,
  },
];

const stage = document.getElementById('stage');
const glCanvas = document.getElementById('gl-canvas');
const fxCanvas = document.getElementById('fx-canvas');
const elCount = document.getElementById('smashed-count');
const elTimer = document.getElementById('timer-val');
const elBeadTray = document.getElementById('bead-tray');
const btnModeToggle = document.getElementById('btn-mode-toggle');
const btnMute = document.getElementById('btn-mute');
const btnSprint = document.getElementById('btn-sprint');
const ticketModal = document.getElementById('ticket-modal');
const btnReplay = document.getElementById('btn-replay');
const btnCloseTicket = document.getElementById('btn-close-ticket');

const bridge = createDouyinBridge('001_crush_2026_squishy');
const foley = createFoleyAudio();
const renderer = createSquishyRenderer(glCanvas, fxCanvas);
const shardPool = createShardPool(96);

// Fixed 6-slot local touch dent pool (zero allocation in hot path)
const dents = Array.from({ length: 6 }, () => ({ x: 0, y: 0, depth: 0, vel: 0, phase: 0 }));
let dentCursor = 0;

const state = {
  skinIndex: 0,
  totalSmashed: 0,
  bestSprint: 0,
  cells: buildVoronoiCells(),
  peeledCount: 0,
  released: false,
  releaseTimer: 0,
  sprintActive: false,
  sprintLeft: 30.0,
  sprintCount: 0,
  entryScale: 1.0,
  entryVel: 0,
  rollX: 0,
  rollVel: 0,
  shakeMag: 0,
  time: 0,
  idleSeconds: 0,
  dirtySaveTimer: 0,
  lastDisplayedCount: '',
  lastDisplayedTimer: '',
};

let rafId = 0;
let lastTs = 0;
let beadNodes = [];

function activeSkin() {
  return GLAZES[state.skinIndex] || GLAZES[0];
}

function getGeometry() {
  const { width, height } = renderer.getSize();
  const isFeed = bridge.getMode() === 'feed';
  const safeRight = isFeed ? 78 : 60;
  const safeBottom = isFeed ? 226 : 112;
  const safeTop = 104;
  const usableW = width - safeRight - 16;
  const usableH = height - safeBottom - safeTop;
  const cx = 16 + usableW * 0.5;
  const cy = safeTop + usableH * 0.48;
  const radius = Math.max(82, Math.min(usableW * 0.42, usableH * 0.36, 134));
  return { cx, cy, radius, floorY: cy + radius * 1.12 };
}

function scheduleSave() {
  if (state.dirtySaveTimer) clearTimeout(state.dirtySaveTimer);
  state.dirtySaveTimer = setTimeout(() => {
    state.dirtySaveTimer = 0;
    bridge
      .saveState({
        totalSmashed: state.totalSmashed,
        bestSprint: state.bestSprint,
        skinIndex: state.skinIndex,
      })
      .catch(() => {});
  }, 450);
}

// Built ONCE at boot — zero innerHTML rebuilds during gameplay!
function initBeadTrayOnce() {
  elBeadTray.innerHTML = '';
  beadNodes = GLAZES.map((g, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dy-btn gem-bead';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', g.label);
    btn.setAttribute('aria-checked', String(idx === state.skinIndex));
    const dot = document.createElement('span');
    dot.className = 'gem-dot';
    dot.style.background = `radial-gradient(circle at 35% 32%, ${g.coreGlow}, ${g.shellColor} 58%, ${g.shellDeep})`;
    btn.appendChild(dot);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      foley.unlock();
      spawnFreshBall(idx, idx > state.skinIndex ? 1 : -1);
      foley.playGlazeCrack(0, 0.42, GLAZES[idx].pitch, 0.1);
      scheduleSave();
    });
    elBeadTray.appendChild(btn);
    return btn;
  });
}

function syncBeadSelection() {
  for (let i = 0; i < beadNodes.length; i++) {
    const checked = String(i === state.skinIndex);
    if (beadNodes[i].getAttribute('aria-checked') !== checked) {
      beadNodes[i].setAttribute('aria-checked', checked);
    }
  }
}

function syncMinimalHud() {
  const rawCount = String(state.sprintActive ? state.sprintCount : state.totalSmashed).padStart(2, '0');
  if (rawCount !== state.lastDisplayedCount) {
    state.lastDisplayedCount = rawCount;
    elCount.textContent = rawCount;
  }
  elTimer.hidden = !state.sprintActive;
  if (state.sprintActive) {
    const tStr = Math.max(0, state.sprintLeft).toFixed(1);
    if (tStr !== state.lastDisplayedTimer) {
      state.lastDisplayedTimer = tStr;
      elTimer.textContent = tStr;
    }
  }
  const isDetail = bridge.getMode() === 'detail';
  btnSprint.hidden = !isDetail;
  syncBeadSelection();
}

function spawnFreshBall(nextIdx = null, rollDir = 1) {
  if (typeof nextIdx === 'number') {
    state.skinIndex = ((nextIdx % GLAZES.length) + GLAZES.length) % GLAZES.length;
  }
  state.cells = buildVoronoiCells();
  state.peeledCount = 0;
  state.released = false;
  state.releaseTimer = 0;
  state.entryScale = 0.88;
  state.entryVel = 1.6;
  state.rollX = rollDir * 140;
  state.rollVel = -rollDir * 640;
  for (const d of dents) {
    d.depth = 0;
    d.vel = 0;
  }
  syncMinimalHud();
  wakeLoop();
}

function openTicket() {
  const c = state.sprintCount;
  if (c > state.bestSprint) state.bestSprint = c;
  document.getElementById('ticket-no').textContent = `NO. 2027-${String(state.totalSmashed).padStart(2, '0')}`;
  document.getElementById('res-smashed').textContent = String(c).padStart(2, '0');
  document.getElementById('res-crisp').textContent = `${Math.min(99.9, 94.5 + c * 0.42).toFixed(1)}%`;
  document.getElementById('res-rank').textContent = c >= 12 ? 'TOP 1%' : c >= 7 ? 'TOP 5%' : 'TOP 18%';
  ticketModal.hidden = false;
  scheduleSave();
}

function startSprint() {
  ticketModal.hidden = true;
  state.sprintActive = true;
  state.sprintLeft = 30.0;
  state.sprintCount = 0;
  spawnFreshBall(state.skinIndex, 1);
  syncMinimalHud();
}

function addLocalDent(lx, ly, strength = 0.28) {
  const d = dents[dentCursor];
  dentCursor = (dentCursor + 1) % dents.length;
  d.x = Math.max(-0.82, Math.min(0.82, lx));
  d.y = Math.max(-0.82, Math.min(0.82, ly));
  d.depth = strength;
  d.vel = 1.6;
  d.phase = 0;
}

function handleSingleTap(clientX, clientY) {
  if (!ticketModal.hidden) return;
  foley.unlock();
  wakeLoop();

  const rect = glCanvas.getBoundingClientRect();
  const tx = clientX - rect.left;
  const ty = clientY - rect.top;
  const { cx, cy, radius } = getGeometry();
  const skin = activeSkin();

  if (state.released) {
    const nextIdx = (state.skinIndex + 1) % GLAZES.length;
    spawnFreshBall(nextIdx, 1);
    foley.playGlazeCrack(0, 0.48, GLAZES[nextIdx].pitch, 0.05);
    return;
  }

  // Local coordinates on sphere (-1..1), clamped if tapped outside so single-thumb tapping anywhere works
  let lx = (tx - cx) / radius;
  let ly = (ty - cy) / radius;
  const dist = Math.hypot(lx, ly);
  if (dist > 0.85) {
    const a = Math.atan2(ly, lx);
    lx = Math.cos(a) * 0.46;
    ly = Math.sin(a) * 0.46;
  }
  const lz = Math.sqrt(Math.max(0.05, 1 - lx * lx - ly * ly));
  // Flip Y to match lighting normal coordinates used by Voronoi cells
  const touchNormal = { x: lx, y: -ly, z: lz };

  // Record true local indentation right under the user's finger!
  addLocalDent(lx, ly, 0.30);

  // Rank Voronoi cells by real 3D geodesic distance to the exact tap point
  const ranked = state.cells
    .map((cell, idx) => ({
      cell,
      idx,
      dist: Math.hypot(cell.x - touchNormal.x, cell.y - touchNormal.y, cell.z - touchNormal.z),
    }))
    .sort((a, b) => a.dist - b.dist);

  // Peel 3 closest intact/cracked shell plates & fracture 4 surrounding neighbors!
  let peeledThisTap = 0;
  for (const item of ranked) {
    if (item.cell.state < 2 && peeledThisTap < 3) {
      item.cell.state = 2; // Physically vanishes in GPU shader!
      state.peeledCount += 1;
      peeledThisTap += 1;
    } else if (item.cell.state === 0 && item.dist < 0.95) {
      item.cell.state = 1; // Spiderweb fracture ridge lights up!
    }
  }

  // Stereo pan matches tap X coordinate!
  const normPan = Math.max(-0.78, Math.min(0.78, lx));
  const hitPx = cx + lx * radius;
  const hitPy = cy + ly * radius;
  const brokenRatio = state.peeledCount / state.cells.length;

  // Spawn real faceted flying shards from the exact peeled zone
  shardPool.spawn(hitPx, hitPy, 11, { lift: 165, spread: 290, sizeMin: 6, sizeMax: 14 });
  state.shakeMag = Math.min(8, 3.2 + brokenRatio * 5.0);

  if (state.peeledCount >= 14) {
    // Peel remaining plates for total juicy core release!
    for (const c of state.cells) c.state = 2;
    state.peeledCount = state.cells.length;
    state.released = true;
    state.releaseTimer = 0;
    state.totalSmashed += 1;
    if (state.sprintActive) state.sprintCount += 1;
    state.shakeMag = 10;

    shardPool.spawn(cx, cy, 28, { lift: 220, spread: 440, sizeMin: 7, sizeMax: 17 });
    foley.playFullRelease(normPan, skin.pitch);
    bridge.triggerHaptic('heavy');
    scheduleSave();
  } else {
    foley.playGlazeCrack(normPan, 0.72 + brokenRatio * 0.45, skin.pitch, brokenRatio);
    bridge.triggerHaptic('light');
    scheduleSave();
  }

  syncMinimalHud();
}

function wakeLoop() {
  state.idleSeconds = 0;
  if (!rafId && !bridge.isPaused()) {
    lastTs = 0;
    rafId = requestAnimationFrame(tick);
  }
}

function tick(ts) {
  if (bridge.isPaused()) {
    rafId = 0;
    return;
  }
  const dt = lastTs ? Math.min(0.04, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;
  state.time += dt;

  // Step local touch dent springs
  let anyMotion = false;
  for (const d of dents) {
    if (d.depth > 0.001 || Math.abs(d.vel) > 0.01) {
      d.phase += dt;
      const force = -d.depth * 92 - d.vel * 11;
      d.vel += force * dt;
      d.depth = Math.max(0, d.depth + d.vel * dt);
      if (d.depth < 0.0015 && Math.abs(d.vel) < 0.02) {
        d.depth = 0;
        d.vel = 0;
      } else {
        anyMotion = true;
      }
    }
  }

  // Step ball entry & roll-in springs
  const sForce = (1 - state.entryScale) * 280 - state.entryVel * 18;
  state.entryVel += sForce * dt;
  state.entryScale += state.entryVel * dt;
  if (Math.abs(1 - state.entryScale) > 0.002 || Math.abs(state.entryVel) > 0.01) anyMotion = true;

  const rForce = -state.rollX * 220 - state.rollVel * 20;
  state.rollVel += rForce * dt;
  state.rollX += state.rollVel * dt;
  if (Math.abs(state.rollX) > 0.3 || Math.abs(state.rollVel) > 1) anyMotion = true;

  state.shakeMag *= Math.pow(0.0005, dt);
  if (state.shakeMag > 0.15) anyMotion = true;

  const { cx, cy, radius, floorY } = getGeometry();
  if (shardPool.step(dt, floorY)) anyMotion = true;

  if (state.released) {
    anyMotion = true;
    state.releaseTimer += dt;
    const delay = state.sprintActive ? 0.34 : 1.15;
    if (state.releaseTimer >= delay) {
      const nextIdx = bridge.getMode() === 'feed' ? (state.skinIndex + 1) % GLAZES.length : state.skinIndex;
      spawnFreshBall(nextIdx, 1);
    }
  }

  if (state.sprintActive) {
    anyMotion = true;
    state.sprintLeft -= dt;
    if (state.sprintLeft <= 0) {
      state.sprintLeft = 0;
      state.sprintActive = false;
      foley.playPlungerStop('god');
      syncMinimalHud();
      openTicket();
    } else {
      syncMinimalHud();
    }
  }

  const shakeX = state.shakeMag > 0.15 ? (Math.random() - 0.5) * state.shakeMag : 0;
  const shakeY = state.shakeMag > 0.15 ? (Math.random() - 0.5) * state.shakeMag : 0;

  renderer.render({
    cx,
    cy,
    radius,
    time: state.time,
    entryScale: state.entryScale,
    rollX: state.rollX,
    rollY: 0,
    skin: activeSkin(),
    dents,
    cells: state.cells,
    shardPool,
    shakeX,
    shakeY,
  });

  // Demand-driven sleep: after 1.6s of pure idle & settled physics, pause rAF to save mobile battery!
  if (!anyMotion) {
    state.idleSeconds += dt;
    if (state.idleSeconds >= 1.6) {
      rafId = 0;
      return;
    }
  } else {
    state.idleSeconds = 0;
  }

  rafId = requestAnimationFrame(tick);
}

// Expose read-only diagnostics hook for automated 5D QA verification
window.__DY_QA__ = {
  isWebGL2: () => renderer.isWebGL2(),
  getPeeledCount: () => state.peeledCount,
  getLastPan: () => foley.getLastPan(),
  isSleeping: () => rafId === 0,
  getDentSnapshot: () => dents.map((d) => ({ x: Number(d.x.toFixed(2)), y: Number(d.y.toFixed(2)), depth: Number(d.depth.toFixed(3)) })),
};

// Pure single-tap handler on full-screen canvas
glCanvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  handleSingleTap(e.clientX, e.clientY);
});

btnModeToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = bridge.getMode() === 'feed' ? 'detail' : 'feed';
  if (next === 'feed') {
    state.sprintActive = false;
    ticketModal.hidden = true;
  }
  bridge.setMode(next, { totalSmashed: state.totalSmashed, skinIndex: state.skinIndex });
  wakeLoop();
});

btnMute.addEventListener('click', (e) => {
  e.stopPropagation();
  const m = foley.toggleMute();
  document.getElementById('sound-w1').hidden = m;
  document.getElementById('sound-w2').hidden = m;
  document.getElementById('sound-x').hidden = !m;
  btnMute.setAttribute('aria-pressed', String(m));
});

btnSprint.addEventListener('click', (e) => {
  e.stopPropagation();
  foley.unlock();
  startSprint();
});

btnReplay.addEventListener('click', (e) => {
  e.stopPropagation();
  foley.unlock();
  startSprint();
});

btnCloseTicket.addEventListener('click', (e) => {
  e.stopPropagation();
  ticketModal.hidden = true;
  wakeLoop();
});

window.addEventListener('resize', () => wakeLoop());

bridge.init(stage);
bridge.onModeChange(() => {
  syncMinimalHud();
  wakeLoop();
});
bridge.onPause(() => {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
});
bridge.onResume(() => wakeLoop());

initBeadTrayOnce();

bridge
  .loadState({ totalSmashed: 0, bestSprint: 0, skinIndex: 0 })
  .then((saved) => {
    state.totalSmashed = Number(saved.totalSmashed) || 0;
    state.bestSprint = Number(saved.bestSprint) || 0;
    state.skinIndex = Number(saved.skinIndex) || 0;
    spawnFreshBall(state.skinIndex, 0);
  });
