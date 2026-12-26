/**
 * V2 Real-Time WebGL2 PBR Soft-Body & Voronoi Fracture Engine
 * Zero external textures/models (~8 KiB GLSL) + graceful pre-baked Canvas2D fallback.
 *
 * Physical features rendered on GPU every frame:
 * 1. True ray-sphere intersection with multi-point local touch dent displacement field (uDents[6])
 * 2. 16-cell Voronoi crystalline glaze shell — cracked cells fracture with beveled normal ridges,
 *    broken cells physically vanish revealing the glossy wobbling jelly core inside
 * 3. Studio dual-softbox IBL specular reflections + Fresnel rim + Subsurface Scattering (SSS)
 * 4. Sumi-Urushi Kyoto lacquer tray backdrop with grounded contact ambient occlusion
 * 5. Zero-allocation Float32Array rigid-body shard overlay for peeled shards bouncing on the tray
 */

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform vec2 uCenter;      // pixel space center
uniform float uRadius;     // pixel space radius
uniform float uTime;
uniform float uEntryScale; // pop-in scale
uniform vec2 uRollOffset;  // ball roll-in offset (px)

// Material palette (linear-ish RGB 0..1)
uniform vec3 uBgCenter;
uniform vec3 uBgEdge;
uniform vec3 uShellColor;
uniform vec3 uShellDeep;
uniform vec3 uCoreColor;
uniform vec3 uCoreGlow;

// Local touch dents: xy = local sphere dir (-1..1), z = depth (0..0.35), w = ripple phase
uniform vec4 uDents[6];

// 16 Voronoi fracture cells on unit hemisphere: xyz = normal dir, w = state (0=intact, 1=cracked, 2=peeled)
uniform vec4 uCells[16];

// Film micro-grain hash (zero external noise texture)
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Compute local surface displacement from touch dents + gentle organic jelly breath
float dentDisp(vec2 lp) {
  float d = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 dt = uDents[i];
    if (dt.z <= 0.001) continue;
    float dist = length(lp - dt.xy);
    // Gaussian indentation + subtle outward elastic ring ripple
    float indent = exp(-dist * dist * 7.5) * dt.z;
    float ripple = sin(dist * 16.0 - dt.w * 14.0) * exp(-dist * 3.8) * dt.z * 0.22;
    d += indent - ripple;
  }
  return d;
}

// Evaluate Voronoi nearest AND second-nearest cell state so exposed jelly core stays 100% smooth!
void evalVoronoi(vec3 n, out int bestIdx, out float edgeDist, out float stateVal, out float neighborState) {
  float d1 = 99.0;
  float d2 = 99.0;
  bestIdx = 0;
  stateVal = 0.0;
  neighborState = 0.0;
  for (int i = 0; i < 16; i++) {
    vec3 c = uCells[i].xyz;
    float d = length(n - c);
    if (d < d1) {
      d2 = d1;
      neighborState = stateVal;
      d1 = d;
      bestIdx = i;
      stateVal = uCells[i].w;
    } else if (d < d2) {
      d2 = d;
      neighborState = uCells[i].w;
    }
  }
  edgeDist = d2 - d1;
}

// Procedural twin studio softbox reflection (crisp photographic gallery lightboxes!)
vec3 studioEnv(vec3 R) {
  // Primary upper-left overhead rectangular window softbox (sharp photographic edge)
  float sb1 = smoothstep(0.84, 0.94, dot(R, normalize(vec3(-0.46, 0.58, 0.67))));
  // Secondary narrow rim accent strip on right
  float sb2 = smoothstep(0.90, 0.97, dot(R, normalize(vec3(0.72, 0.28, 0.63))));
  float bounce = smoothstep(-0.15, -0.88, R.y) * 0.12;
  return vec3(1.0, 0.99, 0.98) * (sb1 * 1.15 + sb2 * 0.62) + uBgCenter * bounce;
}

void main() {
  vec2 px = vec2(vUv.x * uRes.x, (1.0 - vUv.y) * uRes.y);
  vec2 center = uCenter + uRollOffset;
  float rad = max(1.0, uRadius * uEntryScale);

  // 1. Sumi-Urushi Kyoto Lacquer Serving Plate (subtle curved porcelain-lacquer dish rim)
  vec2 bgDelta = (px - vec2(uRes.x * 0.46, uRes.y * 0.42)) / max(uRes.x, uRes.y);
  float bgDist = length(bgDelta);
  vec3 col = mix(uBgCenter, uBgEdge, smoothstep(0.0, 0.85, bgDist));

  // Crisp architectural Kyoto Urushi lacquer plate (recessed interior + razor-thin specular rim, zero blurry halo)
  float dishR = length((px - (uCenter + vec2(0.0, rad * 0.04))) / (rad * 1.54));
  vec2 dishDir = normalize(px - uCenter + vec2(0.001));
  float lipLight = pow(max(0.0, dot(dishDir, normalize(vec2(-0.55, -0.78)))), 2.2);
  float innerBowl = 1.0 - smoothstep(0.96, 1.0, dishR);
  float crispRim = exp(-pow(dishR - 1.0, 2.0) * 3200.0);
  float outerDrop = exp(-pow(dishR - 1.03, 2.0) * 900.0);
  col *= mix(1.0, 0.84, innerBowl);
  col *= (1.0 - outerDrop * 0.35);
  col += vec3(0.32, 0.44, 0.38) * crispRim * (0.12 + 0.42 * lipLight);

  // Grounded contact ambient occlusion shadow beneath sphere
  vec2 shDelta = (px - (center + vec2(rad * 0.08, rad * 0.80))) / vec2(rad * 1.02, rad * 0.32);
  float shDist = length(shDelta);
  float contactAO = exp(-shDist * shDist * 2.3) * 0.72;
  float tightAO = exp(-shDist * shDist * 10.0) * 0.45;
  col *= (1.0 - contactAO * 0.65 - tightAO * 0.35);

  // Subtle ruby/jade caustic light transmitted through translucent glaze onto lacquer tray
  vec2 caustDelta = (px - (center + vec2(rad * 0.24, rad * 0.84))) / vec2(rad * 0.76, rad * 0.24);
  float caustic = exp(-dot(caustDelta, caustDelta) * 3.0) * 0.24;
  col += uCoreGlow * caustic;

  // 2. Sphere Local Coordinates + Gentle Living Jelly Breath
  vec2 lp = (px - center) / rad;
  float breath = sin(uTime * 2.5) * 0.01;
  lp.x /= (1.0 + breath);
  lp.y /= (1.0 - breath);

  float disp = dentDisp(lp);
  float r2 = dot(lp, lp);
  float outerLimit = 1.0 - disp * 0.32;
  float outerDist = sqrt(r2) - outerLimit;

  if (outerDist < 0.015) {
    float aa = 1.0 - smoothstep(-0.012, 0.012, outerDist);

    float z = sqrt(max(0.0001, outerLimit * outerLimit - r2));
    float eps = 0.018;
    float dx = (dentDisp(lp + vec2(eps, 0.0)) - dentDisp(lp - vec2(eps, 0.0))) / (2.0 * eps);
    float dy = (dentDisp(lp + vec2(0.0, eps)) - dentDisp(lp - vec2(0.0, eps))) / (2.0 * eps);

    vec3 N = normalize(vec3(lp.x + dx * 0.48, -(lp.y + dy * 0.48), z));
    vec3 V = vec3(0.0, 0.0, 1.0);

    int cellIdx;
    float edgeDist;
    float cellState;
    float neighborState;
    evalVoronoi(N, cellIdx, edgeDist, cellState, neighborState);

    bool isPeeled = cellState > 1.5;
    bool isCracked = cellState > 0.5 && cellState <= 1.5;
    bool bordersShell = neighborState <= 1.5;

    vec3 L1 = normalize(vec3(-0.46, 0.62, 0.63));
    vec3 L2 = normalize(vec3(0.72, -0.22, 0.65));

    vec3 sphereCol;

    if (isPeeled) {
      // Smooth, dewy translucent crystal jelly core (ZERO fake internal seams!)
      vec3 coreN = normalize(N + vec3(sin(lp.y * 10.0 + uTime * 2.6), cos(lp.x * 10.0 - uTime * 2.2), 0.0) * 0.016);
      float wrapDiff = clamp((dot(coreN, L1) + 0.52) / 1.52, 0.0, 1.0);
      float fresnel = pow(1.0 - max(0.0, dot(coreN, V)), 3.4);
      float sss = pow(1.0 - clamp(length(lp), 0.0, 1.0), 1.35) * 0.62;
      vec3 R = reflect(-V, coreN);
      vec3 spec = studioEnv(R) * (0.24 + 0.62 * fresnel);

      sphereCol = mix(uCoreColor * 0.42, uCoreColor, wrapDiff)
                + uCoreGlow * sss * 0.52
                + spec * 0.72;

      // ONLY cast overhang shadow & sparkling crystalline edge where remaining shell actually meets exposed jelly!
      if (bordersShell) {
        float overhangAO = smoothstep(0.0, 0.085, edgeDist);
        sphereCol *= (0.58 + 0.42 * overhangAO);
        float breakLip = (1.0 - smoothstep(0.0, 0.024, edgeDist)) * 0.72;
        sphereCol += vec3(1.0, 0.98, 0.96) * breakLip;
      }
    } else {
      // High-gloss translucent gemstone sugar shell
      vec3 shellN = N;
      float crackLine = 0.0;
      if (isCracked) {
        crackLine = 1.0 - smoothstep(0.002, 0.036, edgeDist);
        shellN = normalize(shellN + vec3(cos(float(cellIdx) * 2.3), sin(float(cellIdx) * 1.9), 0.15) * crackLine * 0.28);
      }

      float wrapDiff = clamp((dot(shellN, L1) + 0.34) / 1.34, 0.0, 1.0);
      float rimDiff = max(0.0, dot(shellN, L2)) * 0.24;
      float fresnel = pow(1.0 - max(0.0, dot(shellN, V)), 3.8);
      float thickness = clamp(1.0 - z, 0.0, 1.0);
      vec3 bodyCol = mix(uShellColor, uShellDeep, pow(thickness, 1.18));
      bodyCol = mix(bodyCol, uCoreGlow, (1.0 - thickness) * 0.28);

      vec3 R = reflect(-V, shellN);
      vec3 envRefl = studioEnv(R);

      vec3 H1 = normalize(L1 + V);
      float specPeak = pow(max(0.0, dot(shellN, H1)), 140.0) * 1.25;

      sphereCol = bodyCol * (0.26 + 0.74 * wrapDiff + rimDiff)
                + envRefl * (0.16 + 0.86 * fresnel)
                + vec3(1.0, 0.99, 0.98) * specPeak;

      if (crackLine > 0.01) {
        vec3 crackGlow = mix(uCoreGlow, vec3(1.0, 0.99, 0.98), 0.78);
        sphereCol = mix(sphereCol, crackGlow, crackLine * 0.82);
      }
    }

    col = mix(col, sphereCol, aa);
  }

  // Subtle analog film grain
  float grain = (hash12(px + fract(uTime * 7.3) * 19.0) - 0.5) * 0.015;
  col = clamp(col + grain, 0.0, 1.0);
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  fragColor = vec4(col, 1.0);
}`;

function hexToRgb01(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

// Deterministic Fibonacci hemisphere distribution for 16 natural Voronoi shell plates
export function buildVoronoiCells() {
  const cells = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 16; i++) {
    const t = (i + 0.5) / 16;
    const z = 0.22 + (1 - t) * 0.76; // concentrated on front-facing visible hemisphere
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const theta = golden * i * 2.1;
    cells.push({
      x: Math.cos(theta) * r,
      y: Math.sin(theta) * r,
      z,
      state: 0, // 0=intact, 1=cracked, 2=peeled
    });
  }
  return cells;
}

/**
 * Zero-allocation Struct-of-Arrays rigid-body sugar shard pool
 */
export function createShardPool(capacity = 96) {
  const x = new Float32Array(capacity);
  const y = new Float32Array(capacity);
  const vx = new Float32Array(capacity);
  const vy = new Float32Array(capacity);
  const rot = new Float32Array(capacity);
  const vrot = new Float32Array(capacity);
  const size = new Float32Array(capacity);
  const life = new Float32Array(capacity);
  const maxLife = new Float32Array(capacity);
  const colorIdx = new Uint8Array(capacity);
  let activeCount = 0;

  function spawn(px, py, count, opts = {}) {
    const lift = opts.lift ?? 170;
    const spread = opts.spread ?? 360;
    const sMin = opts.sizeMin ?? 6;
    const sMax = opts.sizeMax ?? 16;
    for (let i = 0; i < count; i++) {
      const idx = activeCount < capacity ? activeCount++ : Math.floor(Math.random() * capacity);
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
      const spd = 95 + Math.random() * spread;
      x[idx] = px + (Math.random() - 0.5) * 18;
      y[idx] = py + (Math.random() - 0.5) * 18;
      vx[idx] = Math.cos(a) * spd;
      vy[idx] = Math.sin(a) * spd - lift;
      rot[idx] = Math.random() * Math.PI * 2;
      vrot[idx] = (Math.random() - 0.5) * 16;
      size[idx] = sMin + Math.random() * (sMax - sMin);
      life[idx] = 0;
      maxLife[idx] = 0.65 + Math.random() * 0.55;
      colorIdx[idx] = i % 3;
    }
  }

  function step(dt, floorY) {
    const cdt = Math.min(dt, 0.033);
    for (let i = activeCount - 1; i >= 0; i--) {
      life[i] += cdt;
      if (life[i] >= maxLife[i]) {
        // Swap-remove: O(1), zero GC!
        const last = --activeCount;
        if (i !== last) {
          x[i] = x[last]; y[i] = y[last];
          vx[i] = vx[last]; vy[i] = vy[last];
          rot[i] = rot[last]; vrot[i] = vrot[last];
          size[i] = size[last]; life[i] = life[last];
          maxLife[i] = maxLife[last]; colorIdx[i] = colorIdx[last];
        }
        continue;
      }
      vy[i] += 1080 * cdt;
      x[i] += vx[i] * cdt;
      y[i] += vy[i] * cdt;
      rot[i] += vrot[i] * cdt;
      vx[i] *= 0.985;
      // Physical bounce on the lacquer tray floor!
      if (y[i] > floorY) {
        y[i] = floorY;
        vy[i] = -Math.abs(vy[i]) * 0.38;
        vx[i] *= 0.72;
        vrot[i] *= 0.65;
      }
    }
    return activeCount > 0;
  }

  function draw2D(ctx, palette) {
    for (let i = 0; i < activeCount; i++) {
      const p = life[i] / maxLife[i];
      const alpha = p > 0.65 ? (1 - p) / 0.35 : 0.94;
      const s = size[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(x[i], y[i]);
      ctx.rotate(rot[i]);
      // Translucent faceted sugar shard polygon
      ctx.fillStyle = palette[colorIdx[i] % palette.length];
      ctx.beginPath();
      ctx.moveTo(-s * 0.65, -s * 0.25);
      ctx.lineTo(s * 0.2, -s * 0.62);
      ctx.lineTo(s * 0.68, s * 0.15);
      ctx.lineTo(-s * 0.15, s * 0.52);
      ctx.closePath();
      ctx.fill();
      // Razor specular bevel facet
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.moveTo(-s * 0.42, -s * 0.18);
      ctx.lineTo(s * 0.14, -s * 0.45);
      ctx.lineTo(s * 0.22, -s * 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  return { spawn, step, draw2D, isActive: () => activeCount > 0, clear: () => { activeCount = 0; } };
}

export function createSquishyRenderer(glCanvas, fxCanvas) {
  const gl = glCanvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  const fxCtx = fxCanvas.getContext('2d', { alpha: true });

  let width = 390;
  let height = 844;
  let dpr = 1;
  let prog = null;
  let locs = null;
  let vao = null;
  let fallbackCtx = null;

  const dentData = new Float32Array(6 * 4);
  const cellData = new Float32Array(16 * 4);

  if (gl) {
    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile error');
      }
      return sh;
    }
    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'Program link error');
    }
    vao = gl.createVertexArray();
    locs = {
      uRes: gl.getUniformLocation(prog, 'uRes'),
      uCenter: gl.getUniformLocation(prog, 'uCenter'),
      uRadius: gl.getUniformLocation(prog, 'uRadius'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uEntryScale: gl.getUniformLocation(prog, 'uEntryScale'),
      uRollOffset: gl.getUniformLocation(prog, 'uRollOffset'),
      uBgCenter: gl.getUniformLocation(prog, 'uBgCenter'),
      uBgEdge: gl.getUniformLocation(prog, 'uBgEdge'),
      uShellColor: gl.getUniformLocation(prog, 'uShellColor'),
      uShellDeep: gl.getUniformLocation(prog, 'uShellDeep'),
      uCoreColor: gl.getUniformLocation(prog, 'uCoreColor'),
      uCoreGlow: gl.getUniformLocation(prog, 'uCoreGlow'),
      uDents: gl.getUniformLocation(prog, 'uDents[0]'),
      uCells: gl.getUniformLocation(prog, 'uCells[0]'),
    };
  } else {
    fallbackCtx = glCanvas.getContext('2d', { alpha: false });
  }

  function resize() {
    const rect = glCanvas.getBoundingClientRect();
    width = Math.max(300, Math.round(rect.width || window.innerWidth));
    height = Math.max(480, Math.round(rect.height || window.innerHeight));
    // Cap shader DPR at 2.0 for crispness + locked 60/120fps on high-DPI phones
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    glCanvas.width = Math.round(width * dpr);
    glCanvas.height = Math.round(height * dpr);
    fxCanvas.width = Math.round(width * dpr);
    fxCanvas.height = Math.round(height * dpr);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (gl) {
      gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    } else if (fallbackCtx) {
      fallbackCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  resize();
  window.addEventListener('resize', resize);

  function render({ cx, cy, radius, time, entryScale, rollX, rollY, skin, dents, cells, shardPool, shakeX, shakeY }) {
    if (gl && prog) {
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform2f(locs.uRes, glCanvas.width, glCanvas.height);
      gl.uniform2f(locs.uCenter, (cx + shakeX) * dpr, (cy + shakeY) * dpr);
      gl.uniform1f(locs.uRadius, radius * dpr);
      gl.uniform1f(locs.uTime, time);
      gl.uniform1f(locs.uEntryScale, entryScale);
      gl.uniform2f(locs.uRollOffset, rollX * dpr, rollY * dpr);

      const bgC = hexToRgb01(skin.bgCenter);
      const bgE = hexToRgb01(skin.bgEdge);
      const shC = hexToRgb01(skin.shellColor);
      const shD = hexToRgb01(skin.shellDeep);
      const coC = hexToRgb01(skin.coreColor);
      const coG = hexToRgb01(skin.coreGlow);

      gl.uniform3f(locs.uBgCenter, bgC[0], bgC[1], bgC[2]);
      gl.uniform3f(locs.uBgEdge, bgE[0], bgE[1], bgE[2]);
      gl.uniform3f(locs.uShellColor, shC[0], shC[1], shC[2]);
      gl.uniform3f(locs.uShellDeep, shD[0], shD[1], shD[2]);
      gl.uniform3f(locs.uCoreColor, coC[0], coC[1], coC[2]);
      gl.uniform3f(locs.uCoreGlow, coG[0], coG[1], coG[2]);

      for (let i = 0; i < 6; i++) {
        const dt = dents[i];
        dentData[i * 4] = dt.x;
        dentData[i * 4 + 1] = dt.y;
        dentData[i * 4 + 2] = dt.depth;
        dentData[i * 4 + 3] = dt.phase;
      }
      gl.uniform4fv(locs.uDents, dentData);

      for (let i = 0; i < 16; i++) {
        const c = cells[i];
        cellData[i * 4] = c.x;
        cellData[i * 4 + 1] = c.y;
        cellData[i * 4 + 2] = c.z;
        cellData[i * 4 + 3] = c.state;
      }
      gl.uniform4fv(locs.uCells, cellData);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (fallbackCtx) {
      // Clean software fallback when WebGL2 is explicitly unavailable
      fallbackCtx.fillStyle = skin.bgEdge;
      fallbackCtx.fillRect(0, 0, width, height);
      fallbackCtx.fillStyle = skin.shellColor;
      fallbackCtx.beginPath();
      fallbackCtx.arc(cx + rollX + shakeX, cy + rollY + shakeY, radius * entryScale, 0, Math.PI * 2);
      fallbackCtx.fill();
    }

    // Draw flying peeled shards on transparent top canvas only when active
    fxCtx.clearRect(0, 0, width, height);
    if (shardPool.isActive()) {
      shardPool.draw2D(fxCtx, skin.shardColors);
    }
  }

  return {
    isWebGL2: () => Boolean(gl),
    getSize: () => ({ width, height, dpr }),
    resize,
    render,
  };
}
