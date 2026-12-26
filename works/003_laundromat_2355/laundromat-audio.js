/**
 * 23:55 无人洗衣房 · 4 号机 — Procedural WebAudio Foley & Acoustic Space Engine
 * - 100% offline procedural synthesis (zero external audio files, zero network calls)
 * - Continuous real-time water tumble & drum rumble morphing smoothly from
 *   140 BPM off-balance agitation to 56 BPM warm underwater calm
 * - Binaural stereo panning for physical touch causality
 * - Clean lifecycle suspension on visibilitychange / pagehide
 */

export function createLaundromatAudio() {
  let ctx = null;
  let masterGain = null;
  let noiseBuf = null;
  let pinkBuf = null;

  // Continuous bed nodes
  let bedStarted = false;
  let waterSrc = null;
  let waterFilter = null;
  let waterGain = null;
  let lfoOsc = null;
  let lfoDepth = null;

  let humOsc1 = null;
  let humOsc2 = null;
  let humGain = null;

  let rainSrc = null;
  let rainFilter = null;
  let rainGain = null;

  let muted = false;
  let lastPan = 0;

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.85;
      masterGain.connect(ctx.destination);

      // Pre-build 3-second white & pink noise buffers once (zero runtime allocation)
      const sr = ctx.sampleRate;
      const len = sr * 3;
      noiseBuf = ctx.createBuffer(2, len, sr);
      pinkBuf = ctx.createBuffer(2, len, sr);

      for (let ch = 0; ch < 2; ch++) {
        const w = noiseBuf.getChannelData(ch);
        const p = pinkBuf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          w[i] = white;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
          b6 = white * 0.115926;
        }
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!bedStarted && ctx) {
      startContinuousBeds();
    }
    return ctx;
  }

  function startContinuousBeds() {
    bedStarted = true;
    const now = ctx.currentTime;

    // 1. Water & drum tumble bed (pink noise -> resonant lowpass -> modulated gain)
    waterSrc = ctx.createBufferSource();
    waterSrc.buffer = pinkBuf;
    waterSrc.loop = true;

    waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.setValueAtTime(320, now);
    waterFilter.Q.setValueAtTime(1.4, now);

    waterGain = ctx.createGain();
    waterGain.gain.setValueAtTime(0.001, now);

    lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'sine';
    lfoOsc.frequency.setValueAtTime(0.93, now); // 56 BPM = 0.933 Hz

    lfoDepth = ctx.createGain();
    lfoDepth.gain.setValueAtTime(0.04, now);
    lfoOsc.connect(lfoDepth);
    lfoDepth.connect(waterGain.gain);

    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(masterGain);
    waterSrc.start(now);
    lfoOsc.start(now);

    // 2. Subtle harsh fluorescent 50Hz + 100Hz hum (Frame 0 before coin drop)
    humOsc1 = ctx.createOscillator();
    humOsc1.type = 'sine';
    humOsc1.frequency.setValueAtTime(50, now);
    humOsc2 = ctx.createOscillator();
    humOsc2.type = 'triangle';
    humOsc2.frequency.setValueAtTime(100, now);
    humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.025, now);
    humOsc1.connect(humGain);
    humOsc2.connect(humGain);
    humGain.connect(masterGain);
    humOsc1.start(now);
    humOsc2.start(now);

    // 3. Distant midnight stereo rain outside laundromat glass (blooms during Calm Twist)
    rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.setValueAtTime(2400, now);
    rainFilter.Q.setValueAtTime(0.65, now);
    rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.0001, now);
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(masterGain);
    rainSrc.start(now);
  }

  function makePanner(panVal) {
    const clamped = Math.max(-0.85, Math.min(0.85, panVal || 0));
    lastPan = clamped;
    if (!ctx) return null;
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = clamped;
      p.connect(masterGain);
      return p;
    }
    return masterGain;
  }

  function updateBed({ waterLevel, agitation, warmth, calmBlend, doorOpen }) {
    if (!ctx || !bedStarted) return;
    const now = ctx.currentTime;
    const tc = 0.14;

    // Harsh fluorescent hum vanishes once coin drops & warm lamp lights up
    const targetHum = Math.max(0.0001, (1 - warmth) * 0.022);
    humGain.gain.setTargetAtTime(targetHum, now, tc);

    // Drum & water tumble bed
    if (doorOpen > 0.35) {
      waterGain.gain.setTargetAtTime(0.0001, now, 0.25);
    } else if (waterLevel < 0.04) {
      // Dry rattling hum
      waterFilter.frequency.setTargetAtTime(210 + agitation * 260, now, tc);
      waterGain.gain.setTargetAtTime(0.05 + agitation * 0.07, now, tc);
      lfoOsc.frequency.setTargetAtTime(1.8 + agitation * 0.7, now, tc);
      lfoDepth.gain.setTargetAtTime(0.03 + agitation * 0.04, now, tc);
    } else {
      // Submerged wash: 140 BPM agitated (2.33 Hz) -> 56 BPM warm underwater calm (0.933 Hz)
      const cutoff = 230 + agitation * 820 - calmBlend * 45;
      const lfoHz = 0.933 + agitation * 1.42;
      const level = 0.16 + waterLevel * 0.14 + agitation * 0.06 - calmBlend * 0.04;
      waterFilter.frequency.setTargetAtTime(Math.max(170, cutoff), now, 0.22);
      waterFilter.Q.setTargetAtTime(1.1 + agitation * 1.6, now, 0.22);
      waterGain.gain.setTargetAtTime(Math.max(0.02, level), now, 0.22);
      lfoOsc.frequency.setTargetAtTime(lfoHz, now, 0.25);
      lfoDepth.gain.setTargetAtTime(0.055 + calmBlend * 0.03, now, 0.25);
    }

    // Distant midnight rain softly enters during Calm Twist & stays when door opens
    const targetRain = (calmBlend * 0.026 + doorOpen * 0.032) * (warmth > 0.2 ? 1 : 0);
    rainGain.gain.setTargetAtTime(Math.max(0.0001, targetRain), now, 0.45);
  }

  function playCoinDrop(pan = -0.3) {
    const c = ensureContext();
    const out = makePanner(pan);
    if (!c || !out) return;
    const now = c.currentTime;

    // Dual metallic brass coin clinks (initial drop + micro bounce)
    const offsets = [0, 0.075, 0.13];
    const amps = [0.22, 0.12, 0.05];
    const partials = [2480, 3810, 5890];

    offsets.forEach((dt, idx) => {
      partials.forEach((freq, pIdx) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * (1 + idx * 0.015), now + dt);
        const peak = amps[idx] / (pIdx + 1);
        g.gain.setValueAtTime(0.0001, now + dt);
        g.gain.exponentialRampToValueAtTime(peak, now + dt + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dt + (0.22 - pIdx * 0.04));
        osc.connect(g);
        g.connect(out);
        osc.start(now + dt);
        osc.stop(now + dt + 0.25);
      });
    });

    // Heavy solenoid latch drop thunk
    const thud = c.createOscillator();
    const tg = c.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(145, now + 0.16);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.26);
    tg.gain.setValueAtTime(0.0001, now + 0.16);
    tg.gain.exponentialRampToValueAtTime(0.32, now + 0.17);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    thud.connect(tg);
    tg.connect(out);
    thud.start(now + 0.16);
    thud.stop(now + 0.30);
  }

  function playWaterFlood() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = pinkBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(220, now);
    f.frequency.exponentialRampToValueAtTime(1180, now + 0.45);
    f.frequency.exponentialRampToValueAtTime(340, now + 1.45);

    const g = c.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.38, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.55);

    src.connect(f);
    f.connect(g);
    g.connect(masterGain);
    src.start(now);
    src.stop(now + 1.6);
  }

  function playGlassTap(pan = 0, agitation = 0.5) {
    const c = ensureContext();
    const out = makePanner(pan);
    if (!c || !out) return;
    const now = c.currentTime;

    // Thick tempered curved glass knock
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    const baseF = 310 + agitation * 85;
    osc.frequency.setValueAtTime(baseF, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.085);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.24, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);

    // Subtle water slosh echo
    const src = c.createBufferSource();
    src.buffer = pinkBuf;
    const bf = c.createBiquadFilter();
    bf.type = 'bandpass';
    bf.frequency.setValueAtTime(480 + agitation * 420, now);
    bf.Q.value = 2.0;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.exponentialRampToValueAtTime(0.11 + agitation * 0.08, now + 0.015);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bf);
    bf.connect(ng);
    ng.connect(out);
    src.start(now);
    src.stop(now + 0.24);
  }

  function playImbalanceClank(pan = 0) {
    const c = ensureContext();
    const out = makePanner(pan);
    if (!c || !out) return;
    const now = c.currentTime;

    // Heavy spring-mounted drum off-balance knock against cabinet wall
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.09);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.30, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);

    // Metallic cabinet rattle ping
    const ping = c.createOscillator();
    const pg = c.createGain();
    ping.type = 'square';
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 980;
    f.Q.value = 4.5;
    ping.frequency.value = 390;
    pg.gain.setValueAtTime(0.0001, now);
    pg.gain.exponentialRampToValueAtTime(0.07, now + 0.003);
    pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    ping.connect(f);
    f.connect(pg);
    pg.connect(out);
    ping.start(now);
    ping.stop(now + 0.07);
  }

  function playDialClick(step = 0) {
    const c = ensureContext();
    const out = makePanner(-0.42);
    if (!c || !out) return;
    const now = c.currentTime;

    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2100 + step * 240;
    f.Q.value = 3.6;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.28, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    src.connect(f);
    f.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + 0.025);

    const body = c.createOscillator();
    const bg = c.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(210 + step * 25, now);
    body.frequency.exponentialRampToValueAtTime(90, now + 0.024);
    bg.gain.setValueAtTime(0.001, now);
    bg.gain.exponentialRampToValueAtTime(0.18, now + 0.002);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    body.connect(bg);
    bg.connect(out);
    body.start(now);
    body.stop(now + 0.03);
  }

  function playCalmChime() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    // Warm damped brass bell resonance
    const freqs = [784, 1568, 2356];
    const gains = [0.16, 0.06, 0.025];
    freqs.forEach((freq, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(gains[i], now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + (2.3 - i * 0.55));
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 2.4);
    });
  }

  function playDoorUnlatch() {
    const c = ensureContext();
    const out = makePanner(-0.35);
    if (!c || !out) return;
    const now = c.currentTime;

    // Stainless latch ka-chunk
    const o1 = c.createOscillator();
    const g1 = c.createGain();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(240, now);
    o1.frequency.exponentialRampToValueAtTime(68, now + 0.07);
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.exponentialRampToValueAtTime(0.28, now + 0.004);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    o1.connect(g1);
    g1.connect(out);
    o1.start(now);
    o1.stop(now + 0.09);

    // Warm dry cotton air sigh
    const src = c.createBufferSource();
    src.buffer = pinkBuf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(920, now + 0.05);
    f.frequency.exponentialRampToValueAtTime(280, now + 0.85);
    const g2 = c.createGain();
    g2.gain.setValueAtTime(0.001, now + 0.05);
    g2.gain.linearRampToValueAtTime(0.18, now + 0.16);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    src.connect(f);
    f.connect(g2);
    g2.connect(masterGain);
    src.start(now + 0.05);
    src.stop(now + 0.95);
  }

  function playPrinterTick() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3400;
    f.Q.value = 4.2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.08, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    src.connect(f);
    f.connect(g);
    g.connect(masterGain);
    src.start(now);
    src.stop(now + 0.02);
  }

  function playPaperTear() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1800, now);
    f.frequency.exponentialRampToValueAtTime(4200, now + 0.18);
    f.Q.value = 1.6;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(f);
    f.connect(g);
    g.connect(masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.04);
    }
  }

  function suspend() {
    if (ctx && ctx.state === 'running') {
      ctx.suspend().catch(() => {});
    }
  }

  function resume() {
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  return {
    unlock: ensureContext,
    updateBed,
    playCoinDrop,
    playWaterFlood,
    playGlassTap,
    playImbalanceClank,
    playDialClick,
    playCalmChime,
    playDoorUnlatch,
    playPrinterTick,
    playPaperTear,
    setMuted,
    isMuted: () => muted,
    getLastPan: () => lastPan,
    suspend,
    resume,
  };
}
