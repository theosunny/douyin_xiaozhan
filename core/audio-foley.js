/**
 * V2 Binaural Physical Foley Audio Engine (Zero External Audio Files)
 * - StereoPannerNode spatialization tied to touch X coordinate (-0.75 .. +0.75)
 * - 65ms procedural tabletop reflection ConvolverNode for natural studio room feel
 * - Multi-layer sugar glaze fracture + shard clatter + gelatin core resonance
 * - Machined mechanical crown plunger click + Swiss escapement ticks
 */

export function createFoleyAudio() {
  let ctx = null;
  let muted = false;
  let noiseBuf = null;
  let reverbNode = null;
  let masterGain = null;
  let lastPan = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();

      masterGain = ctx.createGain();
      masterGain.gain.value = 0.92;
      masterGain.connect(ctx.destination);

      // 0.5s white noise buffer for transient snaps
      const len = Math.floor(ctx.sampleRate * 0.5);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // 65ms early-reflection tabletop room impulse response
      const irLen = Math.floor(ctx.sampleRate * 0.068);
      const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = irBuf.getChannelData(ch);
        for (let i = 0; i < irLen; i++) {
          const t = i / irLen;
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * 0.24;
        }
      }
      reverbNode = ctx.createConvolver();
      reverbNode.buffer = irBuf;
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      reverbNode.connect(wet);
      wet.connect(masterGain);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function createPanner(c, normX = 0) {
    const pan = Math.max(-0.78, Math.min(0.78, normX));
    lastPan = pan;
    if (typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      p.connect(masterGain);
      if (reverbNode) p.connect(reverbNode);
      return p;
    }
    return masterGain;
  }

  /**
   * Multi-layer crystalline sugar glaze crackle + gel squish
   * @param {number} normX -1 (left) .. +1 (right)
   * @param {number} intensity 0.3..1.4
   * @param {number} pitch 0.8..1.35
   * @param {number} brokenRatio 0..1 (higher ratio shifts crispness tighter)
   */
  function playGlazeCrack(normX = 0, intensity = 0.9, pitch = 1.0, brokenRatio = 0.2) {
    const c = ensureContext();
    if (!c || !noiseBuf) return;
    const now = c.currentTime;
    const out = createPanner(c, normX);

    // Layer 1: Razor-sharp crystalline glaze micro-fractures (4-7 staggered 4ms-18ms bursts)
    const count = Math.round(4 + intensity * 3);
    for (let i = 0; i < count; i++) {
      const delay = i * (0.005 + Math.random() * 0.011);
      const src = c.createBufferSource();
      src.buffer = noiseBuf;

      const hp = c.createBiquadFilter();
      hp.type = 'bandpass';
      const centerFreq = (3100 + brokenRatio * 1400 + Math.random() * 2900) * pitch;
      hp.frequency.setValueAtTime(centerFreq, now + delay);
      hp.Q.setValueAtTime(3.4 + Math.random() * 2.5, now + delay);

      const g = c.createGain();
      const peak = (0.16 + Math.random() * 0.16) * Math.min(1.25, intensity);
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(peak, now + delay + 0.0018);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.016 + Math.random() * 0.018);

      src.connect(hp);
      hp.connect(g);
      g.connect(out);
      src.start(now + delay, Math.random() * 0.25, 0.045);
    }

    // Layer 2: Glossy shard lacquer clink (tiny resonant sine ping)
    const clink = c.createOscillator();
    const clinkG = c.createGain();
    clink.type = 'triangle';
    clink.frequency.setValueAtTime((2150 + Math.random() * 750) * pitch, now + 0.012);
    clink.frequency.exponentialRampToValueAtTime(1400 * pitch, now + 0.055);
    clinkG.gain.setValueAtTime(0.0001, now + 0.012);
    clinkG.gain.exponentialRampToValueAtTime(0.065 * intensity, now + 0.015);
    clinkG.gain.exponentialRampToValueAtTime(0.0001, now + 0.062);
    clink.connect(clinkG);
    clinkG.connect(out);
    clink.start(now + 0.012);
    clink.stop(now + 0.068);

    // Layer 3: Soft translucent jelly core damped sub-thump
    const sub = c.createOscillator();
    const subG = c.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(175 * pitch, now);
    sub.frequency.exponentialRampToValueAtTime(64 * pitch, now + 0.085);
    subG.gain.setValueAtTime(0.22 * Math.min(1.2, intensity), now);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    sub.connect(subG);
    subG.connect(out);
    sub.start(now);
    sub.stop(now + 0.11);
  }

  /**
   * Full shell release + delicate glass shards clattering on lacquer tray
   */
  function playFullRelease(normX = 0, pitch = 1.0) {
    const c = ensureContext();
    if (!c || !noiseBuf) return;
    playGlazeCrack(normX, 1.35, pitch * 1.08, 1.0);
    const now = c.currentTime;

    // 4 staggered lacquer tabletop shard clinks
    for (let i = 0; i < 4; i++) {
      const t = now + 0.055 + i * (0.042 + Math.random() * 0.03);
      const out = createPanner(c, (Math.random() - 0.5) * 1.2);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime((2600 + i * 380 + Math.random() * 400) * pitch, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.055 / (1 + i * 0.35), t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.082);
    }
  }

  /**
   * Swiss mechanical escapement tick (crisp high-Q metallic impulse)
   */
  function playEscapementTick(accent = false) {
    const c = ensureContext();
    if (!c || !noiseBuf) return;
    const now = c.currentTime;
    const out = createPanner(c, 0);

    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = accent ? 4800 : 3600;
    bp.Q.value = 6.0;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(accent ? 0.14 : 0.065, now + 0.0012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.011);
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 0.2, 0.02);
  }

  /**
   * Physical machined crown plunger detent + harmonic lock tone
   * @param {'god'|'great'|'good'|'miss'} tier
   */
  function playPlungerStop(tier = 'good') {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const out = createPanner(c, 0);

    // Physical brass/steel switch detent double-click (down + latch)
    playEscapementTick(true);
    setTimeout(() => playEscapementTick(false), 18);

    const freqMap = {
      god: [880, 1318.5, 1760],
      great: [659.25, 987.77],
      good: [523.25],
      miss: [220],
    };
    const freqs = freqMap[tier] || freqMap.good;
    freqs.forEach((f, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = tier === 'miss' ? 'triangle' : 'sine';
      const t = now + 0.02 + i * 0.032;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(tier === 'miss' ? 0.06 : 0.085, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (tier === 'god' ? 0.42 : 0.19));
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.46);
    });
  }

  return {
    unlock: ensureContext,
    isMuted: () => muted,
    getLastPan: () => lastPan,
    toggleMute() {
      muted = !muted;
      if (!muted) ensureContext();
      return muted;
    },
    playGlazeCrack,
    playFullRelease,
    playEscapementTick,
    playPlungerStop,
  };
}
