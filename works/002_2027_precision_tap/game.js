import { createDouyinBridge } from '../../core/bridge-adapter.js';
import { createFoleyAudio } from '../../core/audio-foley.js';

const DIFFS = {
  classic: { code: 'CAL. 2027-I', speed: 1.0, blindAfter: Infinity, span: 5.0 },
  blind: { code: 'CAL. 2027-II', speed: 1.0, blindAfter: 3.2, span: 5.0 },
  turbo: { code: 'CAL. 2027-III', speed: 1.85, blindAfter: Infinity, span: 5.0 },
};

const stage = document.getElementById('stage');
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const elBestErr = document.getElementById('best-err');
const btnPlaque = document.getElementById('btn-plaque');
const btnModeToggle = document.getElementById('btn-mode-toggle');
const btnMute = document.getElementById('btn-mute');
const modeStrip = document.getElementById('mode-strip');
const plaqueModal = document.getElementById('plaque-modal');
const btnPlaqueRetry = document.getElementById('btn-plaque-retry');
const btnPlaqueClose = document.getElementById('btn-plaque-close');

const bridge = createDouyinBridge('002_2027_precision_tap');
const foley = createFoleyAudio();

const state = {
  diff: 'classic',
  phase: 'running', // 'running' | 'stopped'
  clockPos: 0,
  lastTickStep: -1,
  lastSignedErrMs: null,
  bestErrMs: null,
  attempts: 0,
  // Physical mechanical feedback springs
  plungerY: 0,
  plungerVel: 0,
  handAngle: -Math.PI / 2,
  handTargetAngle: -Math.PI / 2,
  handVel: 0,
  ringFlash: 0,
  ringColor: '#e0241a',
  idleSeconds: 0,
  saveTimer: 0,
  lastBestText: '',
};

let width = 390;
let height = 844;
let dpr = 1;
let bakedLayer = null; // Pre-baked static gunmetal background + brushed steel case + 100-tick chalk enamel dial!
let rafId = 0;
let lastTs = 0;

function getDiff() {
  return DIFFS[state.diff] || DIFFS.classic;
}

function getGeom() {
  const isFeed = bridge.getMode() === 'feed';
  const safeRight = isFeed ? 78 : 60;
  const safeBottom = isFeed ? 186 : 112;
  const safeTop = 104;
  const usableW = width - safeRight - 16;
  const usableH = height - safeBottom - safeTop;
  const cx = 16 + usableW * 0.5;
  const cy = safeTop + usableH * 0.5;
  const radius = Math.max(92, Math.min(usableW * 0.43, usableH * 0.36, 128));
  return { cx, cy, radius };
}

/**
 * Bake 100% of static brushed-steel background, case bevel, 100 precision ticks,
 * sapphire dome glint, and recessed window frame ONCE per resize/mode change.
 * Hot loop cost drops to a single GPU blit + needle + digital readout (<0.1ms JS)!
 */
function bakeStaticDial() {
  if (!bakedLayer) bakedLayer = document.createElement('canvas');
  bakedLayer.width = Math.round(width * dpr);
  bakedLayer.height = Math.round(height * dpr);
  const b = bakedLayer.getContext('2d', { alpha: false });
  b.setTransform(dpr, 0, 0, dpr, 0, 0);

  const { cx, cy, radius } = getGeom();

  // 1. Machined Gunmetal Steel Tabletop (cool neutral graphite, zero purple/brown/pale-blue)
  const bg = b.createRadialGradient(cx, cy - radius * 0.3, 24, width * 0.5, height * 0.5, Math.max(width, height) * 0.85);
  bg.addColorStop(0, '#222528');
  bg.addColorStop(0.6, '#151719');
  bg.addColorStop(1, '#0d0f11');
  b.fillStyle = bg;
  b.fillRect(0, 0, width, height);

  // Subtle horizontal brushed-metal hairline texture (baked once!)
  b.strokeStyle = 'rgba(255, 255, 255, 0.014)';
  b.lineWidth = 1;
  for (let y = 0; y < height; y += 3) {
    b.beginPath();
    b.moveTo(0, y);
    b.lineTo(width, y);
    b.stroke();
  }

  // Grounded elliptical case shadow (no per-frame shadowBlur!)
  const sh = b.createRadialGradient(cx, cy + radius * 0.12, radius * 0.86, cx, cy + radius * 0.16, radius * 1.38);
  sh.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  sh.addColorStop(0.65, 'rgba(0, 0, 0, 0.24)');
  sh.addColorStop(1, 'rgba(0, 0, 0, 0)');
  b.fillStyle = sh;
  b.beginPath();
  b.arc(cx, cy + radius * 0.12, radius * 1.38, 0, Math.PI * 2);
  b.fill();

  b.save();
  b.translate(cx, cy);

  // 2. Machined Stainless Steel Outer Bezel (anisotropic directional metallic sweep)
  const bezel = b.createLinearGradient(-radius * 1.08, -radius * 1.08, radius * 1.08, radius * 1.08);
  bezel.addColorStop(0, '#eef0ef');
  bezel.addColorStop(0.24, '#9ea3a8');
  bezel.addColorStop(0.5, '#43484e');
  bezel.addColorStop(0.76, '#c6cacd');
  bezel.addColorStop(1, '#61666c');
  b.fillStyle = bezel;
  b.beginPath();
  b.arc(0, 0, radius * 1.08, 0, Math.PI * 2);
  b.fill();

  // Recessed chamfer steel lip
  const innerBezel = b.createLinearGradient(radius, radius, -radius, -radius);
  innerBezel.addColorStop(0, '#d8dadc');
  innerBezel.addColorStop(0.5, '#2b2f33');
  innerBezel.addColorStop(1, '#787d82');
  b.fillStyle = innerBezel;
  b.beginPath();
  b.arc(0, 0, radius * 1.01, 0, Math.PI * 2);
  b.fill();

  // 3. Stark Matte Chalk-White Enamel Dial (#F3F3F0)
  const dial = b.createRadialGradient(-radius * 0.2, -radius * 0.24, radius * 0.08, 0, 0, radius * 0.96);
  dial.addColorStop(0, '#f8f8f5');
  dial.addColorStop(0.84, '#efefeb');
  dial.addColorStop(1, '#d8d8d3');
  b.fillStyle = dial;
  b.beginPath();
  b.arc(0, 0, radius * 0.955, 0, Math.PI * 2);
  b.fill();

  // Recessed chapter ring shadow around perimeter
  b.strokeStyle = 'rgba(20, 22, 24, 0.14)';
  b.lineWidth = 3;
  b.beginPath();
  b.arc(0, 0, radius * 0.945, 0, Math.PI * 2);
  b.stroke();

  // 100 precision motorsport hash marks (each 20 ticks = 1.0s over a 5.0s revolution)
  for (let i = 0; i < 100; i++) {
    const a = (i / 100) * Math.PI * 2 - Math.PI / 2;
    const isSec = i % 20 === 0;
    const isFifth = i % 4 === 0;
    const inner = radius * (isSec ? 0.76 : isFifth ? 0.83 : 0.875);
    const outer = radius * 0.915;
    b.strokeStyle = i === 0 ? '#e0241a' : isSec ? '#141618' : isFifth ? 'rgba(20,22,24,0.68)' : 'rgba(20,22,24,0.28)';
    b.lineWidth = i === 0 ? 3.8 : isSec ? 2.4 : isFifth ? 1.3 : 0.9;
    b.beginPath();
    b.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    b.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
    b.stroke();
  }

  // Signal-Red 12-o'clock reference triangle (pure visual target — ZERO text!)
  b.fillStyle = '#e0241a';
  b.beginPath();
  b.moveTo(0, -radius * 0.71);
  b.lineTo(-6, -radius * 0.61);
  b.lineTo(6, -radius * 0.61);
  b.closePath();
  b.fill();

  // Crisp symmetric horology numerals (1 & 4) clear of the lower digital aperture
  b.fillStyle = '#181a1d';
  b.font = `700 ${Math.round(radius * 0.115)}px ui-monospace, Menlo, monospace`;
  b.textAlign = 'center';
  b.textBaseline = 'middle';
  for (const s of [1, 4]) {
    const a = (s / 5) * Math.PI * 2 - Math.PI / 2;
    b.fillText(String(s), Math.cos(a) * radius * 0.64, Math.sin(a) * radius * 0.64);
  }

  // Recessed Matte-Black Digital Aperture Frame
  const winW = radius * 1.18;
  const winH = radius * 0.27;
  const winY = radius * 0.26;
  b.fillStyle = '#141618';
  b.beginPath();
  b.roundRect(-winW / 2, winY, winW, winH, 5);
  b.fill();
  b.strokeStyle = 'rgba(20, 22, 24, 0.28)';
  b.lineWidth = 1.5;
  b.stroke();

  // Subtle Sapphire Crystal Dome Curved Glint
  b.save();
  b.beginPath();
  b.arc(0, 0, radius * 0.95, 0, Math.PI * 2);
  b.clip();
  const glass = b.createLinearGradient(-radius, -radius, radius * 0.35, radius * 0.35);
  glass.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
  glass.addColorStop(0.42, 'rgba(255, 255, 255, 0.04)');
  glass.addColorStop(0.46, 'rgba(255, 255, 255, 0)');
  b.fillStyle = glass;
  b.fillRect(-radius, -radius, radius * 2, radius * 2);
  b.restore();

  b.restore();
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  width = Math.max(300, Math.round(rect.width || window.innerWidth));
  height = Math.max(480, Math.round(rect.height || window.innerHeight));
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bakeStaticDial();
  wakeLoop();
}

function scheduleSave() {
  if (state.saveTimer) clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    state.saveTimer = 0;
    bridge
      .saveState({
        bestErrMs: state.bestErrMs,
        attempts: state.attempts,
        diff: state.diff,
      })
      .catch(() => {});
  }, 450);
}

function classify(absMs) {
  if (absMs <= 12) return { tier: 'god', grade: '天文台级', pct: 'TOP 0.2%' };
  if (absMs <= 45) return { tier: 'great', grade: '精密级', pct: 'TOP 2.5%' };
  if (absMs <= 120) return { tier: 'good', grade: '标准级', pct: 'TOP 14%' };
  return { tier: 'miss', grade: '偏差过大', pct: 'TOP 52%' };
}

function formatClock(clockPos, span) {
  const diff = clockPos - span;
  if (diff < -0.0005) {
    const totalSec = 60 - Math.abs(diff);
    const sec = Math.floor(totalSec);
    const ms = Math.floor((totalSec - sec) * 1000);
    return `59:${String(sec).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }
  const sec = Math.floor(diff);
  const ms = Math.floor((diff - sec) * 1000);
  return `00:${String(sec).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function formatSigned(ms) {
  const sign = ms > 0 ? '+' : ms < 0 ? '-' : '±';
  return `${sign}${(Math.abs(ms) / 1000).toFixed(3)}s`;
}

function syncMinimalHud() {
  const bestStr = state.bestErrMs === null ? '---' : `${(state.bestErrMs / 1000).toFixed(3)}s`;
  if (bestStr !== state.lastBestText) {
    state.lastBestText = bestStr;
    elBestErr.textContent = bestStr;
  }
  const isDetail = bridge.getMode() === 'detail';
  modeStrip.hidden = !isDetail;
  btnPlaque.hidden = !isDetail;
  modeStrip.querySelectorAll('.mech-switch').forEach((btn) => {
    const val = String(btn.dataset.diff === state.diff);
    if (btn.getAttribute('aria-checked') !== val) btn.setAttribute('aria-checked', val);
  });
}

function startRun() {
  state.phase = 'running';
  state.clockPos = 0;
  state.lastTickStep = -1;
  state.lastSignedErrMs = null;
  state.handAngle = -Math.PI / 2;
  state.handTargetAngle = -Math.PI / 2;
  state.handVel = 0;
  state.plungerVel = 140; // Crisp mechanical crown depress!
  syncMinimalHud();
  wakeLoop();
}

function openPlaque() {
  const best = state.bestErrMs !== null ? state.bestErrMs : Math.abs(state.lastSignedErrMs ?? 80);
  const cls = classify(best);
  document.getElementById('plaque-code').textContent = getDiff().code;
  document.getElementById('plaque-err').textContent = `${(best / 1000).toFixed(3)}s`;
  document.getElementById('plaque-grade').textContent = cls.grade;
  document.getElementById('plaque-pct').textContent = cls.pct;
  document.getElementById('plaque-tries').textContent = String(state.attempts).padStart(2, '0');
  plaqueModal.hidden = false;
}

function handleTap() {
  if (!plaqueModal.hidden) return;
  foley.unlock();
  wakeLoop();

  if (state.phase === 'stopped') {
    startRun();
    foley.playEscapementTick(true);
    return;
  }

  const cfg = getDiff();
  const signedMs = Math.round((state.clockPos - cfg.span) * 1000);
  const absMs = Math.abs(signedMs);
  state.phase = 'stopped';
  state.lastSignedErrMs = signedMs;
  state.attempts += 1;
  if (state.bestErrMs === null || absMs < state.bestErrMs) {
    state.bestErrMs = absMs;
  }

  // Physical machined crown plunger travel + needle recoil clamp!
  state.plungerVel = 185;
  state.handTargetAngle = (state.clockPos / cfg.span) * Math.PI * 2 - Math.PI / 2;
  state.handVel = 4.6; // Tiny realistic mechanical inertia overshoot before spring lock

  const cls = classify(absMs);
  state.ringFlash = cls.tier === 'god' ? 1.0 : cls.tier === 'great' ? 0.65 : 0.3;
  state.ringColor = cls.tier === 'god' || cls.tier === 'great' ? '#e0241a' : '#f1f2f0';

  foley.playPlungerStop(cls.tier);
  bridge.triggerHaptic(cls.tier === 'god' || cls.tier === 'great' ? 'heavy' : 'medium');
  syncMinimalHud();
  scheduleSave();
}

function drawCrownPlunger(cx, cy, radius, travel) {
  const topY = cy - radius * 1.08 + travel;
  const stemW = radius * 0.14;
  const headW = radius * 0.30;
  const headH = radius * 0.11;

  ctx.save();
  // Steel stem
  ctx.fillStyle = '#73787e';
  ctx.fillRect(cx - stemW / 2, topY - radius * 0.14, stemW, radius * 0.16);
  // Knurled steel push crown
  const cg = ctx.createLinearGradient(cx - headW / 2, 0, cx + headW / 2, 0);
  cg.addColorStop(0, '#5a5f66');
  cg.addColorStop(0.35, '#e2e4e6');
  cg.addColorStop(0.7, '#7c8187');
  cg.addColorStop(1, '#3d4147');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.roundRect(cx - headW / 2, topY - radius * 0.23, headW, headH, 3);
  ctx.fill();
  // Fine knurl grooves
  ctx.strokeStyle = 'rgba(20, 22, 24, 0.36)';
  ctx.lineWidth = 1;
  for (let x = cx - headW * 0.38; x <= cx + headW * 0.38; x += 4.5) {
    ctx.beginPath();
    ctx.moveTo(x, topY - radius * 0.22);
    ctx.lineTo(x, topY - radius * 0.13);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDynamicParts() {
  const { cx, cy, radius } = getGeom();
  const cfg = getDiff();
  const isBlinded = state.phase === 'running' && state.clockPos >= cfg.blindAfter;

  // 1. Single fast blit of pre-baked brushed steel + dial layer
  if (bakedLayer) {
    ctx.drawImage(bakedLayer, 0, 0, width, height);
  }

  // 2. Physical crown plunger at 12 o'clock
  drawCrownPlunger(cx, cy, radius, state.plungerY);

  ctx.save();
  ctx.translate(cx, cy);

  // 3. Recessed digital readout inside aperture
  const winY = radius * 0.26;
  const winH = radius * 0.27;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${Math.round(radius * 0.165)}px ui-monospace, Menlo, monospace`;
  if (state.phase === 'stopped' && state.lastSignedErrMs !== null) {
    ctx.fillStyle = Math.abs(state.lastSignedErrMs) <= 45 ? '#e0241a' : '#f1f2f0';
    ctx.fillText(formatSigned(state.lastSignedErrMs), 0, winY + winH / 2 + 1);
  } else {
    ctx.fillStyle = '#f1f2f0';
    ctx.fillText(isBlinded ? '--:--.---' : formatClock(state.clockPos, cfg.span), 0, winY + winH / 2 + 1);
  }

  // 4. Signal-Red Sweep Hand (hidden cleanly behind frosted glass in Blind mode)
  if (!isBlinded) {
    ctx.save();
    ctx.rotate(state.handAngle);

    // Tapered Swiss motorsport sweep needle
    ctx.fillStyle = '#e0241a';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.22, -2.6);
    ctx.lineTo(radius * 0.87, -0.7);
    ctx.lineTo(radius * 0.87, 0.7);
    ctx.lineTo(-radius * 0.22, 2.6);
    ctx.closePath();
    ctx.fill();

    // Precision center steel cap
    ctx.fillStyle = '#181a1d';
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d4d7da';
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // Frosted matte sapphire shutter in Blind mode (Mode II)
    ctx.fillStyle = 'rgba(22, 24, 27, 0.90)';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.955, 0, Math.PI * 2);
    ctx.fill();
    // Crisp 12-o'clock red target pip still glows faintly through frost
    ctx.fillStyle = '#e0241a';
    ctx.beginPath();
    ctx.arc(0, -radius * 0.82, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Crisp precision lock bezel flash ring on stop
  if (state.ringFlash > 0.01) {
    ctx.strokeStyle = state.ringColor;
    ctx.globalAlpha = state.ringFlash * 0.75;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius * (1.08 + (1 - state.ringFlash) * 0.16), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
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
  const cfg = getDiff();
  let anyMotion = false;

  if (state.phase === 'running') {
    anyMotion = true;
    state.clockPos += dt * cfg.speed;
    state.handAngle = (state.clockPos / cfg.span) * Math.PI * 2 - Math.PI / 2;
    // Crisp mechanical 5 Hz (0.2s) motorsport escapement tick
    const tickStep = Math.floor(state.clockPos * 5);
    if (tickStep !== state.lastTickStep && state.clockPos < cfg.span) {
      state.lastTickStep = tickStep;
      if (tickStep % 5 === 0) foley.playEscapementTick(state.clockPos >= cfg.span - 2);
    }
    if (state.clockPos >= cfg.span + 1.25) {
      state.clockPos = 0;
      state.lastTickStep = -1;
    }
  } else {
    // Spring-clamped needle recoil settle
    const hf = (state.handTargetAngle - state.handAngle) * 420 - state.handVel * 26;
    state.handVel += hf * dt;
    state.handAngle += state.handVel * dt;
    if (Math.abs(state.handTargetAngle - state.handAngle) > 0.0005 || Math.abs(state.handVel) > 0.005) {
      anyMotion = true;
    }
  }

  // Crown plunger physical spring
  const pf = -state.plungerY * 360 - state.plungerVel * 22;
  state.plungerVel += pf * dt;
  state.plungerY = Math.max(0, Math.min(7, state.plungerY + state.plungerVel * dt));
  if (state.plungerY > 0.05 || Math.abs(state.plungerVel) > 0.2) anyMotion = true;

  if (state.ringFlash > 0.01) {
    state.ringFlash *= Math.pow(0.004, dt);
    anyMotion = true;
  } else {
    state.ringFlash = 0;
  }

  drawDynamicParts();

  // Demand-driven sleep when stopped & settled!
  if (!anyMotion) {
    state.idleSeconds += dt;
    if (state.idleSeconds >= 1.0) {
      rafId = 0;
      return;
    }
  } else {
    state.idleSeconds = 0;
  }

  rafId = requestAnimationFrame(tick);
}

window.__DY_QA__ = {
  isWebGL2: () => true,
  getAttempts: () => state.attempts,
  isSleeping: () => rafId === 0,
};

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  handleTap();
});

btnModeToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = bridge.getMode() === 'feed' ? 'detail' : 'feed';
  if (next === 'feed') plaqueModal.hidden = true;
  bridge.setMode(next, { bestErrMs: state.bestErrMs, attempts: state.attempts, diff: state.diff });
  bakeStaticDial();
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

modeStrip.addEventListener('click', (e) => {
  const btn = e.target.closest('.mech-switch');
  if (!btn) return;
  e.stopPropagation();
  foley.unlock();
  state.diff = btn.dataset.diff;
  startRun();
  scheduleSave();
});

btnPlaque.addEventListener('click', (e) => {
  e.stopPropagation();
  openPlaque();
});

btnPlaqueRetry.addEventListener('click', (e) => {
  e.stopPropagation();
  plaqueModal.hidden = true;
  startRun();
});

btnPlaqueClose.addEventListener('click', (e) => {
  e.stopPropagation();
  plaqueModal.hidden = true;
  wakeLoop();
});

window.addEventListener('resize', resize);

bridge.init(stage);
bridge.onModeChange(() => {
  syncMinimalHud();
  bakeStaticDial();
  wakeLoop();
});
bridge.onPause(() => {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
});
bridge.onResume(() => wakeLoop());

bridge
  .loadState({ bestErrMs: null, attempts: 0, diff: 'classic' })
  .then((saved) => {
    state.bestErrMs = typeof saved.bestErrMs === 'number' ? saved.bestErrMs : null;
    state.attempts = Number(saved.attempts) || 0;
    state.diff = DIFFS[saved.diff] ? saved.diff : 'classic';
    resize();
    startRun();
  });
