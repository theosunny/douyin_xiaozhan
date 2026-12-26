/**
 * 23:55 无人洗衣房 · 4 号机 — Core Physical Simulation & Mechanic Twist Controller
 *
 * Phases:
 *  0: IDLE_RATTLE   — Harsh fluorescent light, dry off-balance shudder, 03:59 stuck
 *  1: WASH_TENSE    — Coin dropped! Warm tungsten drum lamp on, deep bottle-green water surges.
 *                     Anxiety Trap: tapping rapidly or cranking dial spikes imbalance & freezes 03:59.
 *  2: CALM_TWIST    — Mechanic Twist ("松手即归位"): resting thumb calmly on warm glass OR
 *                     not rushing for 1.8s drops agitation -> 0, locks 56 BPM underwater hum,
 *                     extinguishes 03:59 LED digits one-by-one, melts condensation under thumb,
 *                     and floats the vintage cinema ticket keepsake out of the shirt pocket!
 *  3: READY_LATCH   — Brass bell chime, water drains cleanly, stainless latch glints ready.
 *  4: RECEIPT_PRINT — Door unlatches with warm cotton sigh; thermal receipt prints your real
 *                     telemetry line-by-line & tears off cleanly to save.
 */

import { createDouyinBridge } from '../../core/bridge-adapter.js';
import { createLaundromatRenderer } from './laundromat-gl.js';
import { createLaundromatAudio } from './laundromat-audio.js';

const WORK_ID = '003_laundromat_2355';
const PHASES = {
  IDLE_RATTLE: 0,
  WASH_TENSE: 1,
  CALM_TWIST: 2,
  READY_LATCH: 3,
  RECEIPT_PRINT: 4,
};

const stage = document.getElementById('stage');
const canvas = document.getElementById('stageCanvas');
const coinSlotBtn = document.getElementById('coinSlotBtn');
const dialBtn = document.getElementById('dialBtn');
const dialRotor = document.getElementById('dialRotor');
const statusLed = document.getElementById('statusLed');
const calmLed = document.getElementById('calmLed');
const clockDisplay = document.getElementById('clockDisplay');
const ledChars = Array.from(clockDisplay.querySelectorAll('.led-ch'));
const latchBtn = document.getElementById('latchBtn');
const feedExpandBtn = document.getElementById('feedExpandBtn');
const printerHousing = document.getElementById('printerHousing');
const receiptPaper = document.getElementById('receiptPaper');
const rcptRush = document.getElementById('rcptRush');
const rcptCalm = document.getElementById('rcptCalm');
const rcptWeight = document.getElementById('rcptWeight');
const rcptCue = document.getElementById('rcptCue');
const replayBtn = document.getElementById('replayBtn');
const muteBtn = document.getElementById('muteBtn');
const muteIconOn = document.getElementById('muteIconOn');
const muteIconOff = document.getElementById('muteIconOff');

const bridge = createDouyinBridge(WORK_ID);
const renderer = createLaundromatRenderer(canvas);
const audio = createLaundromatAudio();

// Core physical & emotional simulation state
const sim = {
  phase: PHASES.IDLE_RATTLE,
  time: 0,
  drumAngle: 0.4,
  drumSpeed: 3.1,
  waterLevel: 0.0,
  targetWaterLevel: 0.0,
  sloshTilt: 0.0,
  sloshVel: 0.0,
  agitation: 0.88,
  targetAgitation: 0.88,
  warmth: 0.0,
  targetWarmth: 0.0,
  calmBlend: 0.0,
  calmProgress: 0.0, // 0 .. 1 fills smoothly during CALM_TWIST (~11s)
  doorOpen: 0.0,
  targetDoorOpen: 0.0,
  keepsakeVis: 0.0,

  shakeX: 0,
  shakeY: 0,
  rippleX: 0,
  rippleY: 0,
  rippleAge: 9.0,

  // Touch & finger resting state on curved glass
  pointerDown: false,
  pointerMovedDist: 0,
  pointerDownTime: 0,
  touchLx: 0,
  touchLy: 0,
  touchActive: 0,
  lastActionTime: 0,

  // Real user telemetry printed on the thermal receipt
  dialStep: 1, // 0 = 轻柔(-45deg), 1 = 标准(0deg), 2 = 强力(+45deg)
  rushTaps: 0,
  feedTaps: 0,
  calmSeconds: 0,
  receiptTorn: false,
  cyclesCompleted: 0,
  ledExtinguishedCount: 0,
  clankCooldown: 0,
  printTimerIds: [],
};

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    bridge
      .saveState({
        phase: sim.phase,
        rushTaps: sim.rushTaps,
        cyclesCompleted: sim.cyclesCompleted,
        receiptTorn: sim.receiptTorn,
        dialStep: sim.dialStep,
      })
      .catch(() => {});
  }, 240);
}

function updateDialVisual() {
  const angles = [-48, 0, 48];
  dialRotor.style.transform = `rotate(${angles[sim.dialStep]}deg)`;
}

let cachedRect = { left: 0, top: 0, width: 390, height: 844 };

function syncLatchPosition() {
  const { cx, cy, outerR } = renderer.getPortholeScreenMetrics(cachedRect.width, cachedRect.height);
  const lx = cx - outerR * 0.93;
  latchBtn.style.left = `${lx}px`;
  latchBtn.style.top = `${cy}px`;
}

function handleResize() {
  const rect = stage.getBoundingClientRect();
  cachedRect = { left: rect.left, top: rect.top, width: rect.width || 390, height: rect.height || 844 };
  renderer.resize(cachedRect.width, cachedRect.height, bridge.getMode());
  syncLatchPosition();
}

function clearPrintTimers() {
  for (const id of sim.printTimerIds) clearTimeout(id);
  sim.printTimerIds.length = 0;
}

function updateHardwareLeds() {
  statusLed.classList.remove('is-ruby', 'is-emerald', 'is-rattle', 'is-pulse');
  calmLed.classList.remove('is-ruby', 'is-emerald', 'is-rattle', 'is-pulse');
  clockDisplay.classList.remove('is-shudder');

  if (sim.phase === PHASES.IDLE_RATTLE) {
    statusLed.classList.add('is-ruby', 'is-rattle');
    clockDisplay.classList.add('is-shudder');
  } else if (sim.phase === PHASES.WASH_TENSE) {
    if (sim.agitation > 0.62) {
      statusLed.classList.add('is-ruby', 'is-rattle');
      clockDisplay.classList.add('is-shudder');
    } else {
      statusLed.classList.add('is-emerald');
    }
  } else if (sim.phase === PHASES.CALM_TWIST) {
    statusLed.classList.add('is-emerald');
    calmLed.classList.add('is-emerald', 'is-pulse');
  } else if (sim.phase === PHASES.READY_LATCH) {
    statusLed.classList.add('is-emerald', 'is-pulse');
    calmLed.classList.add('is-emerald');
  } else if (sim.phase === PHASES.RECEIPT_PRINT) {
    statusLed.classList.add('is-emerald');
    calmLed.classList.add('is-emerald');
  }
}

// Extinguish 03:59 LED digits one-by-one during the Mechanic Twist (zero layout thrash!)
const EXTINGUISH_ORDER = [4, 3, 2, 1, 0];
function syncClockExtinguish(count) {
  if (count === sim.ledExtinguishedCount) return;
  sim.ledExtinguishedCount = count;
  for (let i = 0; i < EXTINGUISH_ORDER.length; i++) {
    const chEl = ledChars[EXTINGUISH_ORDER[i]];
    if (i < count) chEl.classList.add('is-dim');
    else chEl.classList.remove('is-dim');
  }
}

function triggerCoinDrop(pan = -0.25) {
  if (sim.phase !== PHASES.IDLE_RATTLE) return;
  sim.phase = PHASES.WASH_TENSE;
  sim.lastActionTime = sim.time;
  sim.targetWarmth = 1.0;
  sim.targetWaterLevel = 0.78;
  sim.targetAgitation = 0.58;
  sim.sloshVel += 2.2;

  coinSlotBtn.classList.remove('is-inviting');
  coinSlotBtn.classList.add('is-dropping');
  audio.playCoinDrop(pan);
  setTimeout(() => audio.playWaterFlood(), 180);
  bridge.triggerHaptic('medium');
  updateHardwareLeds();
  scheduleSave();
}

function enterCalmTwist() {
  if (sim.phase !== PHASES.WASH_TENSE) return;
  sim.phase = PHASES.CALM_TWIST;
  sim.targetAgitation = 0.06;
  bridge.triggerHaptic('light');
  updateHardwareLeds();
  scheduleSave();
}

function enterReadyLatch() {
  if (sim.phase === PHASES.READY_LATCH || sim.phase === PHASES.RECEIPT_PRINT) return;
  sim.phase = PHASES.READY_LATCH;
  sim.targetWaterLevel = 0.08;
  sim.targetAgitation = 0.0;
  syncClockExtinguish(5);
  latchBtn.classList.add('is-ready');
  audio.playCalmChime();
  bridge.triggerHaptic('light');
  updateHardwareLeds();
  scheduleSave();
}

function startReceiptPrint() {
  if (sim.phase === PHASES.RECEIPT_PRINT) return;
  sim.phase = PHASES.RECEIPT_PRINT;
  sim.targetDoorOpen = 1.0;
  sim.targetWaterLevel = 0.0;
  sim.receiptTorn = false;
  sim.cyclesCompleted += 1;

  latchBtn.classList.remove('is-ready');
  audio.playDoorUnlatch();
  bridge.triggerHaptic('medium');
  updateHardwareLeds();

  // Compute authentic personalized receipt telemetry
  const weightG = Math.min(680, 290 + sim.rushTaps * 18 + Math.round(sim.calmSeconds * 6));
  rcptRush.textContent = `${sim.rushTaps} 次`;
  rcptCalm.textContent = `${Math.max(8, Math.round(sim.calmSeconds))} 秒`;
  rcptWeight.textContent = `${weightG}g`;
  rcptCue.textContent = '▲ 轻撕带走';

  printerHousing.classList.add('is-active');
  receiptPaper.classList.remove('is-torn');
  receiptPaper.classList.add('is-printing');

  // Stepper-motor line-by-line physical thermal paper feed
  clearPrintTimers();
  const steps = [-82, -62, -40, -18, 0];
  steps.forEach((pct, idx) => {
    const tid = setTimeout(() => {
      receiptPaper.style.transform = `translateY(${pct}%)`;
      audio.playPrinterTick();
      if (idx === steps.length - 1) {
        replayBtn.hidden = false;
      }
    }, 320 + idx * 240);
    sim.printTimerIds.push(tid);
  });

  scheduleSave();
}

function tearReceipt() {
  if (sim.phase !== PHASES.RECEIPT_PRINT || sim.receiptTorn) return;
  sim.receiptTorn = true;
  receiptPaper.classList.add('is-torn');
  rcptCue.textContent = '✓ 已收进口袋';
  audio.playPaperTear();
  bridge.triggerHaptic('heavy');
  scheduleSave();
}

function resetCycle() {
  clearPrintTimers();
  sim.phase = PHASES.IDLE_RATTLE;
  sim.waterLevel = 0;
  sim.targetWaterLevel = 0;
  sim.agitation = 0.88;
  sim.targetAgitation = 0.88;
  sim.warmth = 0;
  sim.targetWarmth = 0;
  sim.calmBlend = 0;
  sim.calmProgress = 0;
  sim.doorOpen = 0;
  sim.targetDoorOpen = 0;
  sim.keepsakeVis = 0;
  sim.rushTaps = 0;
  sim.calmSeconds = 0;
  sim.receiptTorn = false;
  sim.dialStep = 1;
  sim.pointerDown = false;
  sim.touchActive = 0;

  renderer.resetFog(0.14);
  syncClockExtinguish(0);
  updateDialVisual();
  coinSlotBtn.classList.remove('is-dropping');
  coinSlotBtn.classList.add('is-inviting');
  latchBtn.classList.remove('is-ready');
  printerHousing.classList.remove('is-active');
  receiptPaper.classList.remove('is-printing', 'is-torn');
  receiptPaper.style.transform = 'translateY(-108%)';
  replayBtn.hidden = true;
  updateHardwareLeds();
  scheduleSave();
}

// =========================================================================
// INPUT HANDLERS (Feed pure single-tap + Detail tactile hold/wipe/dial/tear)
// =========================================================================

coinSlotBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlock();
  if (sim.phase === PHASES.IDLE_RATTLE) {
    triggerCoinDrop(-0.32);
  } else if (sim.phase === PHASES.WASH_TENSE) {
    // Impatiently jiggling coin slot spikes agitation
    sim.rushTaps += 1;
    sim.lastActionTime = sim.time;
    sim.targetAgitation = Math.min(1.0, sim.targetAgitation + 0.16);
    sim.sloshVel += (Math.random() > 0.5 ? 1 : -1) * 1.8;
    audio.playImbalanceClank(-0.32);
    bridge.triggerHaptic('heavy');
    updateHardwareLeds();
    scheduleSave();
  }
});

dialBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlock();
  sim.dialStep = (sim.dialStep + 1) % 3;
  updateDialVisual();
  audio.playDialClick(sim.dialStep);
  bridge.triggerHaptic('light');

  if (sim.phase === PHASES.IDLE_RATTLE) {
    // Rotating dial in dry state gives immediate mechanical feedback & encourages coin drop
    sim.sloshVel += 1.2;
  } else if (sim.phase === PHASES.WASH_TENSE) {
    sim.lastActionTime = sim.time;
    if (sim.dialStep === 2) {
      // Cranking to "强力快洗" triggers the Anxiety Trap immediately!
      sim.rushTaps += 2;
      sim.targetAgitation = 1.0;
      sim.sloshVel += 2.9;
      audio.playImbalanceClank(-0.25);
      bridge.triggerHaptic('heavy');
    } else if (sim.dialStep === 0) {
      // Switching to "轻柔" noticeably lowers target agitation
      sim.targetAgitation = Math.max(0.28, sim.targetAgitation - 0.25);
    } else {
      sim.rushTaps += 1;
      sim.targetAgitation = Math.min(0.95, sim.targetAgitation + 0.12);
    }
    updateHardwareLeds();
  }
  scheduleSave();
});

latchBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlock();
  if (sim.phase === PHASES.READY_LATCH) {
    startReceiptPrint();
  }
});

feedExpandBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlock();
  bridge.setMode('detail', { phase: sim.phase, rushTaps: sim.rushTaps });
});

receiptPaper.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlock();
  tearReceipt();
});

replayBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  audio.unlock();
  audio.playDialClick(0);
  resetCycle();
});

muteBtn.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  const next = !audio.isMuted();
  audio.setMuted(next);
  muteIconOn.hidden = next;
  muteIconOff.hidden = !next;
});

// Direct tactile interaction on the curved porthole glass
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const hit = renderer.screenToPortholeLocal(e.clientX, e.clientY, cachedRect);
  const mode = bridge.getMode();

  // Record stereo pan causality on every tap
  if (sim.phase === PHASES.IDLE_RATTLE) {
    sim.rippleX = hit.lx;
    sim.rippleY = hit.ly;
    sim.rippleAge = 0;
    audio.playGlassTap(hit.pan, 0.9);
    triggerCoinDrop(hit.pan);
    sim.feedTaps += 1;
    return;
  }

  if (sim.phase === PHASES.READY_LATCH) {
    audio.playGlassTap(hit.pan, 0.1);
    startReceiptPrint();
    return;
  }

  if (sim.phase === PHASES.RECEIPT_PRINT) {
    audio.playGlassTap(hit.pan, 0.05);
    return;
  }

  // Feed mode stays pure single-tap (no drag conflicts!)
  if (mode === 'feed') {
    sim.feedTaps += 1;
    sim.rippleX = Math.max(-0.85, Math.min(0.85, hit.lx));
    sim.rippleY = Math.max(-0.85, Math.min(0.85, hit.ly));
    sim.rippleAge = 0;
    sim.sloshVel += hit.lx * 2.4;
    sim.lastActionTime = sim.time;
    renderer.meltFogAt(sim.rippleX, sim.rippleY, 0.34, 0.6);
    audio.playGlassTap(hit.pan, sim.agitation);
    bridge.triggerHaptic('light');
    if (sim.feedTaps >= 2) {
      feedExpandBtn.classList.add('is-visible');
    }
    scheduleSave();
    return;
  }

  // Detail mode: distinguish rapid impatient tapping vs calm warm thumb rest on glass
  sim.pointerDown = true;
  sim.pointerMovedDist = 0;
  sim.pointerDownTime = sim.time;
  sim.touchLx = Math.max(-0.92, Math.min(0.92, hit.lx));
  sim.touchLy = Math.max(-0.92, Math.min(0.92, hit.ly));
  sim.rippleX = sim.touchLx;
  sim.rippleY = sim.touchLy;
  sim.rippleAge = 0;

  audio.playGlassTap(hit.pan, sim.agitation);
  renderer.meltFogAt(sim.touchLx, sim.touchLy, 0.24, 0.32);

  // Rapid repeated taps within 1.1s trigger the Anxiety Trap (off-balance rattle!)
  const sinceLast = sim.time - sim.lastActionTime;
  if (sim.phase === PHASES.WASH_TENSE && sinceLast < 1.35) {
    sim.rushTaps += 1;
    sim.targetAgitation = Math.min(1.0, sim.targetAgitation + 0.18);
    sim.sloshVel += (hit.lx >= 0 ? 1 : -1) * 2.3;
    if (sim.targetAgitation > 0.72) {
      audio.playImbalanceClank(hit.pan);
      bridge.triggerHaptic('heavy');
    } else {
      bridge.triggerHaptic('light');
    }
    updateHardwareLeds();
  } else if (sim.phase === PHASES.CALM_TWIST && sinceLast < 0.45) {
    // Only frantic rapid-tapping interrupts calm; a gentle touch warms the fog!
    sim.sloshVel += hit.lx * 0.9;
  }

  sim.lastActionTime = sim.time;
  scheduleSave();
});

canvas.addEventListener('pointermove', (e) => {
  if (!sim.pointerDown || bridge.getMode() !== 'detail') return;
  const hit = renderer.screenToPortholeLocal(e.clientX, e.clientY, cachedRect);
  const nx = Math.max(-0.92, Math.min(0.92, hit.lx));
  const ny = Math.max(-0.92, Math.min(0.92, hit.ly));
  const stepDist = Math.hypot(nx - sim.touchLx, ny - sim.touchLy);
  sim.pointerMovedDist += stepDist;
  sim.touchLx = nx;
  sim.touchLy = ny;

  // Gentle fog wiping warms clear trails; frantic scrubbing during WASH_TENSE shakes drum
  renderer.meltFogAt(nx, ny, 0.22, 0.18);
  if (sim.phase === PHASES.WASH_TENSE && stepDist > 0.14) {
    sim.lastActionTime = sim.time;
    sim.targetAgitation = Math.min(1.0, sim.targetAgitation + 0.04);
    sim.sloshVel += (nx - 0) * 0.4;
  }
});

function releasePointer() {
  sim.pointerDown = false;
}
window.addEventListener('pointerup', releasePointer);
window.addEventListener('pointercancel', releasePointer);

// =========================================================================
// MAIN 60FPS PHYSICS & MECHANIC TWIST SIMULATION LOOP
// =========================================================================
let lastTs = 0;
let rafId = 0;

function tick(ts) {
  rafId = requestAnimationFrame(tick);
  if (bridge.isPaused()) {
    lastTs = ts;
    return;
  }
  const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;
  sim.time += dt;
  sim.rippleAge += dt;
  sim.clankCooldown = Math.max(0, sim.clankCooldown - dt);

  const mode = bridge.getMode();
  const holdingCalmly =
    mode === 'detail' &&
    sim.pointerDown &&
    sim.time - sim.pointerDownTime > 0.55 &&
    sim.pointerMovedDist < 0.85;
  const handsOffCalm =
    mode === 'detail' &&
    !sim.pointerDown &&
    sim.time - sim.lastActionTime > 2.3;

  // Smooth touch warmth indicator
  const targetTouchVis = sim.pointerDown && mode === 'detail' ? 1.0 : 0.0;
  sim.touchActive += (targetTouchVis - sim.touchActive) * Math.min(1, dt * 8);

  // Phase-specific mechanics
  if (sim.phase === PHASES.IDLE_RATTLE) {
    // Dry off-balance shudder
    sim.drumSpeed = 3.4;
  } else if (sim.phase === PHASES.WASH_TENSE) {
    // Anxiety trap decays only when user genuinely stops rushing or rests finger calmly
    if (holdingCalmly || handsOffCalm) {
      sim.targetAgitation = Math.max(0.08, sim.targetAgitation - dt * 0.34);
      if (sim.targetAgitation < 0.24) {
        enterCalmTwist();
      }
    } else if (sim.agitation > 0.78 && sim.clankCooldown <= 0) {
      // Occasional resonant drum clank while heavily imbalanced
      sim.clankCooldown = 0.72 + Math.random() * 0.35;
      sim.sloshVel += (Math.random() > 0.5 ? 1 : -1) * 1.4;
      audio.playImbalanceClank((Math.random() - 0.5) * 0.4);
    }
    sim.drumSpeed = 1.6 + sim.agitation * 3.8;
  } else if (sim.phase === PHASES.CALM_TWIST) {
    // Mechanic Twist active: 56 BPM warm underwater peace, 03:59 dissolves, keepsake emerges!
    sim.targetAgitation = 0.04;
    sim.calmBlend = Math.min(1.0, sim.calmBlend + dt * 0.52);
    const pace = holdingCalmly ? 1.45 : 1.0; // resting thumb gently warms progress faster
    sim.calmSeconds += dt;
    sim.calmProgress = Math.min(1.0, sim.calmProgress + (dt / 10.5) * pace);

    // Extinguish 03:59 LED digits smoothly one-by-one across first 55% of Calm Twist
    const extinguished = Math.min(5, Math.floor((sim.calmProgress / 0.55) * 5.2));
    syncClockExtinguish(extinguished);

    // Vintage cinema ticket floats gently out of shirt pocket once clock fades
    const targetKeep = sim.calmProgress > 0.22 ? Math.min(1.0, (sim.calmProgress - 0.22) / 0.32) : 0.0;
    sim.keepsakeVis += (targetKeep - sim.keepsakeVis) * Math.min(1, dt * 3.5);

    // Drum locks into gentle hypnotic 56 BPM tumble (~0.93 rad/s)
    sim.drumSpeed = 0.92;

    if (sim.calmProgress >= 1.0) {
      enterReadyLatch();
    }
  } else if (sim.phase === PHASES.READY_LATCH) {
    sim.drumSpeed *= Math.max(0, 1 - dt * 2.5);
    sim.keepsakeVis = Math.max(0.85, sim.keepsakeVis);
  } else if (sim.phase === PHASES.RECEIPT_PRINT) {
    sim.drumSpeed *= Math.max(0, 1 - dt * 3.5);
    sim.keepsakeVis *= Math.max(0, 1 - dt * 1.4);
  }

  // Spring-damper physical integration (snappy initial water gush on coin drop!)
  const waterRate = sim.targetWaterLevel > sim.waterLevel ? 4.8 : 2.2;
  sim.waterLevel += (sim.targetWaterLevel - sim.waterLevel) * Math.min(1, dt * waterRate);
  sim.warmth += (sim.targetWarmth - sim.warmth) * Math.min(1, dt * 4.5);
  sim.agitation += (sim.targetAgitation - sim.agitation) * Math.min(1, dt * 2.6);
  sim.doorOpen += (sim.targetDoorOpen - sim.doorOpen) * Math.min(1, dt * 2.4);
  sim.drumAngle += sim.drumSpeed * dt;

  // Water slosh harmonic spring
  const sloshForce = -sim.sloshTilt * 14.0 - sim.sloshVel * 3.2 + Math.sin(sim.drumAngle * 1.5) * sim.agitation * 2.1;
  sim.sloshVel += sloshForce * dt;
  sim.sloshTilt += sim.sloshVel * dt;

  // Physical heavy-cabinet vibration (zero jitter when calm!)
  const vibAmp =
    sim.phase === PHASES.IDLE_RATTLE
      ? 0.0042
      : Math.max(0, sim.agitation - 0.32) * 0.0085;
  sim.shakeX = Math.sin(sim.time * 47.0) * vibAmp + Math.cos(sim.time * 73.0) * vibAmp * 0.45;
  sim.shakeY = Math.cos(sim.time * 59.0) * vibAmp * 0.55;

  // Persistent thermal condensation fog evolution
  const targetFog =
    sim.phase === PHASES.IDLE_RATTLE
      ? 0.16
      : sim.phase === PHASES.WASH_TENSE
        ? 0.62
        : sim.phase === PHASES.CALM_TWIST
          ? 0.42
          : 0.08;
  renderer.stepFog(
    dt,
    targetFog,
    sim.touchActive,
    sim.touchLx,
    sim.touchLy,
    holdingCalmly ? 0.48 : 0.30
  );

  // Sync continuous spatial audio engine
  audio.updateBed(sim);

  // Render full-bleed WebGL2 PBR frame
  renderer.render(sim);
}

// =========================================================================
// LIFECYCLE & QA INSPECTION HOOKS
// =========================================================================
bridge.init(stage);
bridge.onModeChange(() => {
  handleResize();
  if (bridge.getMode() === 'detail' && sim.phase === PHASES.WASH_TENSE) {
    sim.lastActionTime = sim.time;
  }
});
bridge.onPause(() => audio.suspend());
bridge.onResume(() => audio.resume());

window.addEventListener('resize', handleResize);
handleResize();
updateDialVisual();
updateHardwareLeds();

// Read persisted cloud/local state before first write (Douyin 1.2.2 compliance)
bridge
  .loadState({ cyclesCompleted: 0, dialStep: 1 })
  .then((saved) => {
    if (typeof saved.cyclesCompleted === 'number') {
      sim.cyclesCompleted = saved.cyclesCompleted;
    }
  })
  .catch(() => {});

// Expose clean diagnostic & 4-frame screenshot inspection hooks for QA
window.__DY_QA__ = {
  isWebGL2: () => renderer.isWebGL2(),
  getLastPan: () => audio.getLastPan(),
  getState: () => ({
    phase: sim.phase,
    waterLevel: Number(sim.waterLevel.toFixed(3)),
    agitation: Number(sim.agitation.toFixed(3)),
    calmBlend: Number(sim.calmBlend.toFixed(3)),
    keepsakeVis: Number(sim.keepsakeVis.toFixed(3)),
    rushTaps: sim.rushTaps,
    ledExtinguishedCount: sim.ledExtinguishedCount,
    receiptTorn: sim.receiptTorn,
  }),
  jumpPhase: (targetPhase) => {
    if (targetPhase === 'tense') {
      sim.phase = PHASES.WASH_TENSE;
      sim.waterLevel = sim.targetWaterLevel = 0.78;
      sim.warmth = sim.targetWarmth = 1.0;
      sim.agitation = sim.targetAgitation = 0.92;
      sim.calmBlend = 0;
      sim.keepsakeVis = 0;
      sim.rushTaps = 7;
      coinSlotBtn.classList.remove('is-inviting');
      syncClockExtinguish(0);
      renderer.resetFog(0.50);
      updateHardwareLeds();
    } else if (targetPhase === 'twist') {
      sim.phase = PHASES.CALM_TWIST;
      sim.waterLevel = sim.targetWaterLevel = 0.78;
      sim.warmth = sim.targetWarmth = 1.0;
      sim.agitation = sim.targetAgitation = 0.04;
      sim.calmBlend = 1.0;
      sim.calmProgress = 0.72;
      sim.calmSeconds = 11;
      sim.keepsakeVis = 1.0;
      sim.touchActive = 1.0;
      sim.touchLx = -0.10;
      sim.touchLy = 0.04;
      coinSlotBtn.classList.remove('is-inviting');
      syncClockExtinguish(5);
      renderer.resetFog(0.46);
      renderer.meltFogAt(-0.10, 0.04, 0.56, 0.95);
      updateHardwareLeds();
    } else if (targetPhase === 'receipt') {
      sim.rushTaps = 9;
      sim.calmSeconds = 14;
      sim.warmth = sim.targetWarmth = 1.0;
      sim.calmBlend = 1.0;
      syncClockExtinguish(5);
      startReceiptPrint();
      clearPrintTimers();
      receiptPaper.style.transform = 'translateY(0%)';
      replayBtn.hidden = false;
    }
  },
};

rafId = requestAnimationFrame(tick);
