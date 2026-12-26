/**
 * 23:55 无人洗衣房 · 4 号机 — Real-Time WebGL2 PBR Appliance & Fluid Renderer (V2 Polished)
 *
 * Visual polish locked to Frame 0 photographic benchmark:
 * - Matte pine-slate industrial steel cabinet with top header compartment aligned to Braun control bay
 * - Precision machined brushed stainless-steel porthole bezel, 6 hex bolts, tight hinge barrels,
 *   left stainless latch plate & dark matte rubber gasket
 * - Voluminous multi-drape 3D-lit folded white cotton dress shirt filling the lower-right drum
 *   with ridge-folded creases, warm tungsten top bounce & deep bottle-green underwater absorption
 * - Dramatic 12 o'clock warm tungsten interior drum bulb piercing rising volumetric steam mist
 * - Rich sloshing bottle-green water, crisp frothy white meniscus foam, rising bubbles & caustics
 * - Floating vintage cinema ticket keepsake revealed during the "Let Go" Mechanic Twist
 */

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uDrumAngle;
uniform float uWaterLevel;
uniform float uSloshTilt;
uniform float uAgitation;
uniform float uWarmth;
uniform float uCalmBlend;
uniform float uDoorOpen;
uniform vec2 uShake;
uniform vec2 uRipplePos;
uniform float uRippleAge;
uniform float uKeepsakeVis;
uniform vec2 uTouchLocal;
uniform float uTouchActive;
uniform sampler2D uFogTex;

const float PI = 3.14159265359;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += amp * noise2(p);
    p = m * p * 2.03;
    amp *= 0.5;
  }
  return v;
}

// Crisp flowing cotton drapery pleats (sweet spot between rocky noise and smooth dough)
float clothPleat(vec2 p) {
  vec2 w = vec2(
    fbm(p * 1.45 + vec2(1.2, 2.7)),
    fbm(p * 1.45 + vec2(4.6, 1.1))
  ) - 0.5;
  vec2 q = p + w * 0.85;
  // Asymmetric flowing fabric fold waves (sharper troughs, fuller crests like real cotton)
  float f1 = pow(0.5 + 0.5 * sin(q.x * 5.8 - q.y * 3.4), 0.72);
  float f2 = pow(0.5 + 0.5 * sin(q.x * 3.2 + q.y * 6.4 + 1.6), 0.78);
  float f3 = 0.5 + 0.5 * sin((q.x * 0.8 - q.y * 0.6) * 11.5 + w.x * 3.4);
  return f1 * 0.50 + f2 * 0.34 + f3 * 0.16;
}

float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  return sdBox(p, b - vec2(r)) - r;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

// Multi-harmonic sloshing water surface inside porthole (reaches 50% equator when full!)
float getWaterSurfaceY(float x) {
  float baseH = mix(-1.06, 0.10, clamp(uWaterLevel, 0.0, 1.0));
  float tilt = x * uSloshTilt * (0.24 + 0.34 * uAgitation);
  float spd = mix(1.15, 3.8, uAgitation);
  float amp = mix(0.020, 0.068, uAgitation) * smoothstep(0.02, 0.20, uWaterLevel);
  float w1 = sin(x * 4.8 + uTime * spd) * amp;
  float w2 = sin(x * 10.2 - uTime * spd * 1.38 + 1.1) * amp * 0.42;
  float w3 = (noise2(vec2(x * 7.5 + uTime * spd * 0.6, uTime * 0.85)) - 0.5) * amp * 0.85;
  float rip = 0.0;
  if (uRippleAge < 1.8 && uWaterLevel > 0.05) {
    float dx = abs(x - uRipplePos.x);
    rip = sin(dx * 20.0 - uRippleAge * 13.0) * exp(-uRippleAge * 2.4 - dx * 2.2) * 0.036;
  }
  return baseH + tilt + w1 + w2 + w3 + rip;
}

// Voluminous folded white cotton dress shirt with natural draped pleats
vec4 evaluateShirt(vec2 gp, float rGlass) {
  float lift = sin(uDrumAngle * 0.85) * mix(0.055, 0.14, uAgitation);
  float sway = cos(uDrumAngle * 0.65) * mix(0.045, 0.12, uAgitation);
  vec2 center = vec2(0.19 + sway, -0.17 + lift);

  vec2 sp = gp - center;
  float rotAng = -0.22 - sin(uDrumAngle * 0.55) * mix(0.14, 0.36, uAgitation);
  sp = rot2(rotAng) * sp;
  sp /= mix(1.0, 1.09, uCalmBlend);

  // Organic scalloped cloth edge silhouette (never a smooth oval egg!)
  vec2 edgeWarp = (vec2(fbm(sp * 3.1 + 1.4), fbm(sp * 3.1 + 5.2)) - 0.5) * mix(0.16, 0.11, uCalmBlend);
  vec2 wp = sp + edgeWarp;

  float dLayer1 = length((wp - vec2(0.16, 0.25)) * vec2(0.84, 1.18)) - 0.36;
  float dLayer2 = length((wp - vec2(0.06, -0.04)) * vec2(0.76, 0.94)) - 0.46;
  float dLayer3 = length((wp - vec2(-0.30, -0.12)) * vec2(0.95, 1.25)) - 0.26;
  float dLayer4 = length((wp - vec2(0.18, -0.34)) * vec2(0.86, 1.05)) - 0.36;

  float d = smin(dLayer2, dLayer1, 0.14);
  d = smin(d, dLayer3, 0.12);
  d = smin(d, dLayer4, 0.14);
  d = max(d, rGlass - 0.985);

  float mask = smoothstep(0.014, -0.014, d);
  if (mask <= 0.001) return vec4(0.0);

  // Flowing directional cotton pleats (sharper stiff wrinkles -> softer relaxed drapes in Calm Twist)
  float foldFreq = mix(1.85, 1.32, uCalmBlend);
  float h = clothPleat(sp * foldFreq);

  // Finite-difference drapery normal with rich sculptural depth
  float e = 0.020;
  float hx = clothPleat((sp + vec2(e, 0.0)) * foldFreq);
  float hy = clothPleat((sp + vec2(0.0, e)) * foldFreq);
  vec3 foldN = vec3((h - hx) * 3.5, (h - hy) * 3.5, 0.46);
  vec3 macroN = vec3(sp * 0.68, 0.72);
  vec3 nrm = normalize(foldN + macroN * 0.40);

  // 12 o'clock tungsten lighting with crisp cotton fold contrast
  vec3 lightDir = normalize(vec3(-0.10, 0.86, 0.54));
  float ndl = max(dot(nrm, lightDir), 0.0);
  float wrap = clamp((dot(nrm, lightDir) + 0.44) / 1.44, 0.0, 1.0);

  vec3 coldLit = vec3(0.90, 0.93, 0.92);
  vec3 coldShd = vec3(0.30, 0.36, 0.35);
  vec3 warmLit = vec3(0.98, 0.93, 0.85);
  vec3 warmShd = vec3(0.34, 0.35, 0.32);

  vec3 litCol = mix(coldLit, warmLit, uWarmth);
  vec3 shdCol = mix(coldShd, warmShd, uWarmth);

  float edgeAO = smoothstep(0.0, -0.14, d) * 0.28 + 0.72;
  float foldAO = mix(0.56, 1.04, smoothstep(0.12, 0.88, h));
  vec3 col = mix(shdCol, litCol, clamp(wrap * foldAO, 0.0, 1.0)) * edgeAO;

  // Fine cotton poplin weave micro-grain
  float weave = (noise2(sp * 120.0) - 0.5) * 0.020;
  col += vec3(weave);

  // Warm top-ridge catchlight from 12 o'clock bulb
  float topWarm = smoothstep(-0.14, 0.44, gp.y) * uWarmth;
  col += vec3(1.0, 0.82, 0.54) * pow(ndl, 3.2) * topWarm * 0.22;

  // Tiny pearl shirt button tucked naturally on a fold
  float btnD = length(sp - vec2(-0.20, -0.12));
  float btnMask = smoothstep(0.020, 0.014, btnD);
  float btnCenter = smoothstep(0.005, 0.002, btnD);
  col = mix(col, vec3(0.96, 0.97, 0.94), btnMask * 0.78);
  col = mix(col, vec3(0.32, 0.37, 0.35), btnCenter * 0.48);

  col *= smoothstep(1.03, 0.56, rGlass);
  return vec4(col, mask);
}

// Floating vintage cinema ticket keepsake revealed during Mechanic Twist
vec4 evaluateKeepsake(vec2 gp) {
  if (uKeepsakeVis <= 0.005) return vec4(0.0);
  vec2 pos = vec2(
    -0.12 + sin(uTime * 0.62) * 0.06,
    0.04 + cos(uTime * 0.48) * 0.04 + (1.0 - uKeepsakeVis) * -0.28
  );
  float ang = -0.20 + sin(uTime * 0.52) * 0.10;
  vec2 tp = rot2(ang) * (gp - pos);

  vec2 halfSize = vec2(0.185, 0.102);
  float box = sdRoundBox(tp, halfSize, 0.012);
  float notchL = length(tp - vec2(-halfSize.x, 0.0)) - 0.028;
  float notchR = length(tp - vec2(halfSize.x, 0.0)) - 0.028;
  float ticketD = max(box, -min(notchL, notchR));

  float mask = smoothstep(0.008, -0.005, ticketD) * uKeepsakeVis;
  if (mask <= 0.001) return vec4(0.0);

  float paperGrain = (noise2(tp * 95.0) - 0.5) * 0.04;
  vec3 paper = vec3(0.93, 0.92, 0.87) + paperGrain;
  float stripe = smoothstep(-0.122, -0.116, tp.x);
  paper = mix(vec3(0.78, 0.27, 0.21), paper, stripe);

  // Perforated tear line
  float perfX = smoothstep(0.005, 0.001, abs(tp.x + 0.095));
  float perfDots = step(0.45, fract(tp.y * 40.0));
  paper = mix(paper, vec3(0.30, 0.34, 0.32), perfX * perfDots * 0.58);

  // Diegetic printed cinema stub graphics (date, seat 07-09, barcode)
  float b1 = smoothstep(0.004, 0.0, sdBox(tp - vec2(0.032, 0.038), vec2(0.088, 0.012)));
  float b2 = smoothstep(0.004, 0.0, sdBox(tp - vec2(0.012, -0.008), vec2(0.068, 0.009)));
  float b3 = smoothstep(0.004, 0.0, sdBox(tp - vec2(0.045, -0.048), vec2(0.055, 0.008)));
  float ink = clamp(b1 + b2 + b3, 0.0, 1.0);
  paper = mix(paper, vec3(0.12, 0.16, 0.15), ink * 0.78);

  // Warm tungsten surface sheen
  paper *= mix(0.84, 1.06, smoothstep(-0.09, 0.10, tp.y));
  return vec4(paper, mask);
}

void main() {
  float aspect = uRes.x / uRes.y;
  vec2 uv = vUv;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
  vec2 ps = p - uShake;

  // =========================================================================
  // 1. MATTE PINE-SLATE INDUSTRIAL STEEL CABINET CHASSIS
  // =========================================================================
  float brushX = noise2(vec2(ps.x * 16.0, ps.y * 340.0));
  float fineGrain = hash21(floor(gl_FragCoord.xy)) - 0.5;
  vec3 chassisBase = vec3(0.132, 0.174, 0.160); // Deep matte pine-slate steel
  float studioGrad = smoothstep(-0.55, 0.45, ps.y) * 0.062;
  vec3 col = chassisBase + studioGrad + (brushX - 0.5) * 0.014 + fineGrain * 0.011;

  // Subtle side gaps showing adjacent dark laundromat machines at edges
  float sideEdge = abs(uv.x - 0.5);
  float sideSeam = smoothstep(0.478, 0.483, sideEdge);
  col = mix(col, vec3(0.030, 0.042, 0.038), sideSeam);
  float sideRim = smoothstep(0.470, 0.477, sideEdge) * (1.0 - sideSeam);
  col += vec3(0.036, 0.046, 0.042) * sideRim;

  // Top roof bevel cleanly ABOVE 50px status bar; header seam cleanly BELOW Braun control bay
  float roofY = 0.458;
  float topSeamY = 0.285;
  float botSeamY = -0.295;
  float ceilingMask = smoothstep(roofY, roofY + 0.007, ps.y);
  col = mix(col, vec3(0.036, 0.048, 0.044), ceilingMask);
  col += vec3(0.058, 0.072, 0.066) * smoothstep(0.004, 0.001, abs(ps.y - roofY));

  col = mix(col, vec3(0.032, 0.044, 0.040), smoothstep(0.0028, 0.0008, abs(ps.y - topSeamY)));
  col += vec3(0.042, 0.052, 0.048) * smoothstep(0.004, 0.001, abs(ps.y - (topSeamY - 0.003)));
  col = mix(col, vec3(0.032, 0.044, 0.040), smoothstep(0.0028, 0.0008, abs(ps.y - botSeamY)));
  col += vec3(0.035, 0.044, 0.040) * smoothstep(0.004, 0.001, abs(ps.y - (botSeamY - 0.003)));

  // Lower cabinet dark kickplate plinth
  float plinthMask = smoothstep(-0.442, -0.449, ps.y);
  col = mix(col, vec3(0.042, 0.054, 0.050), plinthMask);

  // Corner screws on lower kickplate
  vec2 screwL = ps - vec2(-0.44 * aspect, -0.365);
  vec2 screwR = ps - vec2(0.44 * aspect, -0.365);
  float scD = min(length(screwL), length(screwR));
  col = mix(col, vec3(0.32, 0.36, 0.35), smoothstep(0.0065, 0.0038, scD));
  col = mix(col, vec3(0.06, 0.08, 0.07), smoothstep(0.0028, 0.001, scD));

  // Harsh cold fluorescent overhead wash (vanishes on coin drop!)
  float coldWash = (1.0 - uWarmth) * smoothstep(-0.1, 0.48, ps.y) * 0.085;
  col += vec3(0.75, 0.85, 0.82) * coldWash;

  // =========================================================================
  // 2. PORTHOLE GEOMETRY & BRUSHED STAINLESS STEEL BEZEL
  // =========================================================================
  vec2 dP = ps - uCenter;
  float r = length(dP);
  float ang = atan(dP.y, dP.x);

  float rOuterShadow = uRadius * 1.072;
  float rBezelOut = uRadius;
  float rBezelIn = uRadius * 0.785;
  float rGasketIn = uRadius * 0.728;

  // Subtle warm tungsten reflection near outer steel bezel (keeps pine-slate steel crisp & non-muddy)
  float warmSpill = exp(-max(r - uRadius * 0.76, 0.0) * 7.5) * uWarmth * 0.075;
  col += vec3(0.76, 0.48, 0.22) * warmSpill;

  // Soft recessed cavity shadow under stainless ring
  float ringShadow = smoothstep(rOuterShadow, rBezelOut * 0.96, r);
  col *= mix(1.0, 0.30, ringShadow * (1.0 - smoothstep(rBezelOut, rBezelOut - 0.01, r)));

  // Precision-machined narrow dual stainless hinge barrels on right bezel edge
  vec2 hingeTop = dP - vec2(rBezelOut * 0.985, rBezelOut * 0.33);
  vec2 hingeBot = dP - vec2(rBezelOut * 0.985, -rBezelOut * 0.33);
  float dHinge = min(
    sdRoundBox(hingeTop, vec2(0.0155, 0.036), 0.0035),
    sdRoundBox(hingeBot, vec2(0.0155, 0.036), 0.0035)
  );
  if (dHinge < 0.005) {
    float hShadow = smoothstep(0.005, 0.0, dHinge);
    col *= mix(1.0, 0.45, hShadow);
    float hm = smoothstep(0.0022, -0.0015, dHinge);
    float hx = clamp((dP.x - (rBezelOut * 0.985 - 0.015)) / 0.030, 0.0, 1.0);
    float cyl = 0.20 + 0.52 * sin(hx * PI) + 0.14 * pow(max(0.0, sin(hx * PI)), 5.0);
    vec3 hingeCol = vec3(cyl * 0.94, cyl * 0.99, cyl * 0.97);
    // Crisp horizontal machined knuckle pin seams
    float pin = smoothstep(0.0022, 0.0005, abs(fract((dP.y + 0.008) * 58.0) - 0.5) * 0.017);
    hingeCol *= (1.0 - pin * 0.55);
    col = mix(col, hingeCol, hm);
  }

  // Brushed stainless steel bezel ring
  if (r < rBezelOut + 0.006 && r > rBezelIn - 0.006) {
    float ringMask = smoothstep(rBezelOut + 0.003, rBezelOut - 0.002, r) *
                     smoothstep(rBezelIn - 0.003, rBezelIn + 0.002, r);
    float u = clamp((r - rBezelIn) / (rBezelOut - rBezelIn), 0.0, 1.0);
    float bevel = sin(u * PI);
    float innerLip = smoothstep(0.0, 0.14, u);
    float outerLip = smoothstep(1.0, 0.86, u);

    float aniso = 0.5 + 0.5 * cos(ang * 2.0 + 1.15);
    float aniso2 = 0.5 + 0.5 * cos(ang * 2.0 - 0.45);
    float latheGrain = noise2(vec2(r * 420.0, ang * 8.0)) - 0.5;
    float radialHair = noise2(vec2(ang * 44.0, r * 28.0)) - 0.5;

    float keyDir = 0.5 + 0.5 * cos(ang - 1.75);
    float steelLum = 0.24 + 0.34 * aniso * bevel + 0.16 * pow(keyDir, 2.2) + 0.10 * aniso2;
    steelLum += latheGrain * 0.045 + radialHair * 0.025;
    steelLum *= (0.45 + 0.55 * innerLip * outerLip);

    vec3 steelCol = vec3(steelLum * 0.96, steelLum * 1.00, steelLum * 0.98);
    float innerWarm = (1.0 - u) * smoothstep(0.65, 0.0, u) * uWarmth * (0.55 + 0.45 * sin(ang));
    steelCol += vec3(0.50, 0.31, 0.14) * innerWarm * 0.38;

    float rimSpec = smoothstep(0.06, 0.01, abs(u - 0.92)) * keyDir * 0.36 +
                    smoothstep(0.05, 0.01, abs(u - 0.08)) * (0.28 + 0.22 * uWarmth);
    steelCol += vec3(0.90, 0.93, 0.90) * rimSpec;

    // 6 recessed stainless socket screws around the bezel
    float midR = mix(rBezelIn, rBezelOut, 0.52);
    for (int i = 0; i < 6; i++) {
      float sa = float(i) * (PI / 3.0) + PI / 6.0;
      vec2 sp = vec2(cos(sa), sin(sa)) * midR;
      float sd = length(dP - sp);
      float sRadius = uRadius * 0.035;
      if (sd < sRadius * 1.4) {
        float outerSink = smoothstep(sRadius * 1.35, sRadius * 0.95, sd);
        float head = smoothstep(sRadius * 1.0, sRadius * 0.72, sd);
        float hexSlot = smoothstep(sRadius * 0.45, sRadius * 0.22, sd);
        steelCol = mix(steelCol, vec3(0.08, 0.10, 0.09), outerSink * 0.7);
        steelCol = mix(steelCol, vec3(0.58, 0.62, 0.60), head * 0.85);
        steelCol = mix(steelCol, vec3(0.07, 0.09, 0.08), hexSlot * 0.92);
      }
    }
    col = mix(col, steelCol, ringMask);
  }

  // Left heavy stainless door latch plate
  vec2 latchCenter = vec2(-mix(rBezelIn, rBezelOut, 0.68), 0.0);
  vec2 lp = dP - latchCenter - vec2(-uDoorOpen * 0.014, 0.0);
  float dLatch = sdRoundBox(lp, vec2(uRadius * 0.082, uRadius * 0.17), uRadius * 0.018);
  if (dLatch < 0.012) {
    float lShadow = smoothstep(0.012, 0.0, dLatch);
    col *= mix(1.0, 0.44, lShadow * smoothstep(-0.002, 0.004, dLatch));
    float lMask = smoothstep(0.003, -0.002, dLatch);
    float lGrad = clamp(0.45 + lp.x * 8.0 + lp.y * 2.5, 0.22, 0.72);
    vec3 lCol = vec3(lGrad * 0.94, lGrad * 0.99, lGrad * 0.97);
    float r1 = length(lp - vec2(0.0, uRadius * 0.092));
    float r2 = length(lp - vec2(0.0, -uRadius * 0.092));
    float riv = min(r1, r2);
    lCol = mix(lCol, vec3(0.14, 0.17, 0.16), smoothstep(uRadius * 0.024, uRadius * 0.014, riv));
    float edgeGlint = smoothstep(0.007, 0.001, abs(dLatch + 0.003));
    lCol += vec3(0.32, 0.36, 0.34) * edgeGlint;
    col = mix(col, lCol, lMask);
  }

  // Matte charcoal inner rubber door gasket
  if (r < rBezelIn + 0.004 && r > rGasketIn - 0.004) {
    float gMask = smoothstep(rBezelIn + 0.002, rBezelIn - 0.002, r) *
                  smoothstep(rGasketIn - 0.002, rGasketIn + 0.002, r);
    float gu = clamp((r - rGasketIn) / (rBezelIn - rGasketIn), 0.0, 1.0);
    float gShade = 0.062 + 0.062 * sin(gu * PI) + (noise2(dP * 180.0) - 0.5) * 0.012;
    vec3 gCol = vec3(gShade * 0.92, gShade * 1.02, gShade * 0.98);
    gCol += vec3(0.30, 0.19, 0.08) * (1.0 - gu) * uWarmth * 0.32;
    col = mix(col, gCol, gMask);
  }

  // =========================================================================
  // 3. INSIDE THE CURVED GLASS PORTHOLE (DRUM + WATER + SHIRT + TUNGSTEN STEAM)
  // =========================================================================
  if (r < rGasketIn + 0.004) {
    float glassMask = smoothstep(rGasketIn + 0.002, rGasketIn - 0.002, r);
    vec2 gp = dP / rGasketIn;
    float rG = length(gp);
    vec2 refrGp = gp * (1.0 + 0.085 * rG * rG);

    // --- 3A. Rotating Perforated Stainless Interior Drum Wall ---
    vec2 drumP = rot2(-uDrumAngle) * refrGp;
    float dRad = length(drumP);
    float dAng = atan(drumP.y, drumP.x);

    vec3 drumCol = mix(vec3(0.028, 0.040, 0.037), vec3(0.095, 0.125, 0.115), smoothstep(1.05, 0.14, dRad));
    float ringIdx = floor(dRad * 11.0);
    float holeU = fract(dRad * 11.0) - 0.5;
    float holeV = fract(dAng * (18.0 + ringIdx * 4.0) / (2.0 * PI)) - 0.5;
    float holeMask = smoothstep(0.25, 0.17, length(vec2(holeU, holeV))) * smoothstep(0.24, 0.34, dRad);
    drumCol = mix(drumCol, vec3(0.012, 0.018, 0.016), holeMask * 0.72);

    float paddleSector = abs(sin(dAng * 1.5));
    float paddleMask = smoothstep(0.11, 0.04, paddleSector) * smoothstep(0.32, 0.55, dRad);
    drumCol += vec3(0.070, 0.082, 0.078) * paddleMask;

    // Central recessed stainless hub cap
    float hub = smoothstep(0.23, 0.20, dRad);
    float hubRim = smoothstep(0.24, 0.20, dRad) - smoothstep(0.20, 0.17, dRad);
    drumCol = mix(drumCol, vec3(0.16, 0.18, 0.17) * (0.65 + 0.35 * (0.5 + 0.5 * refrGp.y)), hub);
    drumCol += vec3(0.26, 0.22, 0.16) * hubRim * (0.35 + 0.65 * uWarmth);

    // Recessed 12 o'clock warm tungsten interior drum lamp tucked naturally behind upper gasket rim
    vec2 lampPos = vec2(0.0, 0.98);
    float lampDist = length(refrGp - lampPos);
    float lampCone = exp(-abs(refrGp.x) * (1.7 + max(0.0, 0.85 - refrGp.y) * 1.4)) *
                     smoothstep(-0.25, 0.98, refrGp.y) * uWarmth;
    float lampHalo = exp(-lampDist * 2.2) * uWarmth;
    float lampCore = exp(-lampDist * 5.8) * uWarmth;
    float coldTop  = exp(-length(refrGp - vec2(0.0, 0.82)) * 2.0) * (1.0 - uWarmth);

    drumCol += vec3(0.84, 0.54, 0.24) * lampCone * 0.42;
    drumCol += vec3(0.95, 0.68, 0.34) * lampHalo * 0.68;
    drumCol += vec3(1.00, 0.90, 0.72) * lampCore * 0.82;
    drumCol += vec3(0.54, 0.63, 0.61) * coldTop * 0.38;

    // --- 3B. Evaluate Water Surface ---
    float surfY = getWaterSurfaceY(refrGp.x);
    float depthBelow = surfY - refrGp.y;
    float inWater = smoothstep(-0.012, 0.016, depthBelow) * smoothstep(0.01, 0.06, uWaterLevel);

    vec2 waterWarp = vec2(
      sin(refrGp.y * 14.0 + uTime * 2.6) * 0.012,
      cos(refrGp.x * 12.0 - uTime * 2.1) * 0.008
    ) * inWater * (0.45 + 0.55 * uAgitation);

    // --- 3C. Voluminous Folded White Cotton Dress Shirt ---
    vec4 shirt = evaluateShirt(refrGp + waterWarp, rG);
    vec3 innerCol = mix(drumCol, shirt.rgb, shirt.a);

    // --- 3D. Floating Vintage Cinema Ticket Keepsake (Mechanic Twist!) ---
    vec4 ticket = evaluateKeepsake(refrGp + waterWarp * 0.42);
    innerCol = mix(innerCol, ticket.rgb, ticket.a);

    // --- 3E. Bottle-Green Submerged Water Absorption, Soft Caustics, Foam & Bubbles ---
    if (uWaterLevel > 0.01) {
      vec3 deepWater = vec3(0.026, 0.128, 0.104);
      vec3 midWater  = vec3(0.088, 0.250, 0.206);
      float depthFactor = clamp(depthBelow * 1.15, 0.0, 1.0);
      vec3 waterTint = mix(midWater, deepWater, depthFactor);

      // Soft organic underwater light caustics (broad dappled shimmer, no wire lines)
      float c1 = fbm(vec2(refrGp.x * 4.5 + uTime * 0.55, refrGp.y * 3.8 - uTime * 0.42));
      float c2 = fbm(vec2(refrGp.x * 5.8 - uTime * 0.48, refrGp.y * 4.6 + uTime * 0.35));
      float caustic = smoothstep(0.42, 0.84, c1 * c2 * 2.2);
      vec3 causticCol = mix(vec3(0.30, 0.52, 0.46), vec3(0.76, 0.68, 0.48), uWarmth * 0.58);

      // Preserve crisp submerged cotton folds under rich bottle-green water optical tint
      vec3 submerged = mix(innerCol * vec3(0.54, 0.80, 0.72), waterTint, 0.32 + 0.38 * depthFactor);
      submerged += causticCol * caustic * (1.0 - depthFactor * 0.55) * 0.24 * (0.4 + 0.6 * uWarmth);

      // Sparkling submerged air bubbles
      vec2 bubUv = refrGp * 19.0 + vec2(sin(uTime * 0.75 + refrGp.y * 4.0) * 0.35, -uTime * mix(0.75, 2.6, uAgitation));
      vec2 bubCell = floor(bubUv);
      vec2 bubF = fract(bubUv) - 0.5;
      float bubRand = hash21(bubCell);
      float bubThreshold = mix(0.86, 0.68, uAgitation);
      if (bubRand > bubThreshold) {
        vec2 off = vec2(hash21(bubCell + 7.1), hash21(bubCell + 19.3)) - 0.5;
        float bd = length(bubF - off * 0.55);
        float br = 0.09 + 0.14 * fract(bubRand * 13.7);
        float bubRim = smoothstep(br, br * 0.58, bd) - smoothstep(br * 0.58, br * 0.22, bd);
        submerged += vec3(0.62, 0.78, 0.72) * bubRim * 0.75;
      }

      innerCol = mix(innerCol, submerged, inWater);

      // Lush frothy white meniscus foam crest right along water surface
      float foamBand = exp(-abs(depthBelow) * mix(38.0, 22.0, uAgitation));
      float foamTex = fbm(vec2(refrGp.x * 24.0 + uTime * 1.25, refrGp.y * 28.0));
      float foam = foamBand * smoothstep(0.24, 0.72, foamTex + 0.25 * uAgitation);
      vec3 foamCol = mix(vec3(0.76, 0.84, 0.81), vec3(0.92, 0.90, 0.84), uWarmth);
      innerCol = mix(innerCol, foamCol, clamp(foam * 0.90, 0.0, 0.94));

      // Tungsten specular highlight kissing the water wave crest
      float meniscusSpec = exp(-abs(depthBelow + 0.008) * 95.0) * smoothstep(0.82, 0.0, abs(refrGp.x));
      innerCol += mix(vec3(0.62, 0.72, 0.70), vec3(1.00, 0.82, 0.54), uWarmth) * meniscusSpec * 0.58;
    }

    // --- 3F. Volumetric Warm-Backlit Rising Steam & Touch-Melted Glass Fog ---
    vec2 fogUv = gp * 0.5 + 0.5;
    float fogAmt = texture(uFogTex, fogUv).r;
    float steamWisp = fbm(vec2(gp.x * 3.4 + sin(uTime * 0.32) * 0.28, gp.y * 3.0 - uTime * 0.16));
    float mistAlpha = clamp(fogAmt * (0.55 + 0.45 * steamWisp), 0.0, 0.74);

    // Warm tungsten light scatters richly through the upper glass steam plumes
    vec3 mistCol = mix(
      vec3(0.32, 0.38, 0.36),
      vec3(0.82, 0.66, 0.46) * (0.45 + 0.75 * lampCone + 0.45 * lampHalo),
      uWarmth
    );
    innerCol = mix(innerCol, mistCol, mistAlpha * 0.68);
    // Volumetric warm steam plume drifting near upper left/center bulb
    float plume = fbm(vec2(gp.x * 4.2 + 0.6, gp.y * 3.6 - uTime * 0.22)) *
                  smoothstep(-0.05, 0.82, gp.y) * smoothstep(0.95, 0.1, abs(gp.x + 0.1)) *
                  uWarmth * (0.28 + 0.22 * (1.0 - uCalmBlend));
    innerCol += vec3(0.92, 0.74, 0.50) * plume * 0.42;

    // Fine condensation micro-droplets catching warm lamp specular
    vec2 dropUv = gp * 28.0;
    vec2 dropId = floor(dropUv);
    vec2 dropF = fract(dropUv) - 0.5;
    float dRnd = hash21(dropId);
    if (dRnd > 0.76 && fogAmt > 0.06) {
      vec2 dOff = (vec2(hash21(dropId + 3.7), hash21(dropId + 11.9)) - 0.5) * 0.55;
      float dd = length(dropF - dOff);
      float dr = 0.08 + 0.12 * fract(dRnd * 19.1);
      float dropSpec = smoothstep(dr, dr * 0.28, dd) * smoothstep(0.05, 0.22, fogAmt);
      innerCol += mix(vec3(0.45, 0.52, 0.50), vec3(0.96, 0.80, 0.56), uWarmth) * dropSpec * 0.44;
    }

    // Subtle warm finger-heat halo when thumb rests calmly on glass
    if (uTouchActive > 0.01) {
      float td = length(gp - uTouchLocal);
      float heatRing = exp(-abs(td - 0.18) * 22.0) * uTouchActive * 0.25;
      innerCol += vec3(0.98, 0.78, 0.48) * heatRing;
    }

    // Tap water-glass shock ripple ring
    if (uRippleAge < 1.1) {
      float rd = length(gp - uRipplePos);
      float rWave = exp(-abs(rd - uRippleAge * 0.85) * 30.0) * (1.0 - uRippleAge / 1.1);
      innerCol += vec3(0.78, 0.88, 0.84) * rWave * 0.22;
    }

    // Door Open warm dry-cotton glow lift
    if (uDoorOpen > 0.01) {
      vec3 openHush = vec3(0.28, 0.24, 0.19) * uDoorOpen * 0.40;
      innerCol = mix(innerCol, innerCol * 0.88 + openHush, uDoorOpen * 0.75);
    }

    // --- 3G. Thick Curved Glass Depth Vignette & Crisp Fresnel Reflection ---
    float innerDepthShadow = smoothstep(0.66, 1.0, rG);
    innerCol *= mix(1.0, 0.34, innerDepthShadow * 0.82);

    float fresnel = pow(clamp(rG, 0.0, 1.0), 3.6);
    float arcTopLeft = smoothstep(0.15, 0.85, dot(normalize(gp + 1e-5), normalize(vec2(-0.58, 0.82))));
    float arcBotRight = smoothstep(0.45, 0.95, dot(normalize(gp + 1e-5), normalize(vec2(0.65, -0.76))));
    vec3 glassRefl = mix(vec3(0.72, 0.80, 0.78), vec3(0.94, 0.88, 0.78), uWarmth * 0.45);
    innerCol += glassRefl * fresnel * (arcTopLeft * 0.34 + arcBotRight * 0.16);

    if (uCalmBlend > 0.05) {
      float rainStreak = smoothstep(0.78, 0.96, noise2(vec2(gp.x * 26.0, gp.y * 5.0 + uTime * 0.55)));
      innerCol += vec3(0.42, 0.56, 0.50) * rainStreak * uCalmBlend * 0.08 * (1.0 - innerDepthShadow);
    }

    col = mix(col, innerCol, glassMask);
  }

  float vig = smoothstep(1.26, 0.36, length(p * vec2(0.85, 0.95)));
  col *= mix(0.76, 1.0, vig);

  col = clamp(col, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.15);

  fragColor = vec4(col, 1.0);
}
`;

export function createLaundromatRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });

  if (!gl) {
    throw new Error('WebGL2 context unavailable');
  }

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`Shader compile error: ${log}`);
    }
    return sh;
  }

  const prog = gl.createProgram();
  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  const u = {};
  for (const name of [
    'uRes', 'uTime', 'uCenter', 'uRadius', 'uDrumAngle',
    'uWaterLevel', 'uSloshTilt', 'uAgitation', 'uWarmth',
    'uCalmBlend', 'uDoorOpen', 'uShake', 'uRipplePos',
    'uRippleAge', 'uKeepsakeVis', 'uTouchLocal', 'uTouchActive', 'uFogTex',
  ]) {
    u[name] = gl.getUniformLocation(prog, name);
  }

  const FOG_N = 64;
  const fogData = new Uint8Array(FOG_N * FOG_N);
  const fogFloat = new Float32Array(FOG_N * FOG_N);
  const fogTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, fogTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, FOG_N, FOG_N, 0, gl.RED, gl.UNSIGNED_BYTE, fogData);

  let fogDirty = true;

  function resetFog(baseAmt = 0.14) {
    for (let y = 0; y < FOG_N; y++) {
      const ny = (y / (FOG_N - 1)) * 2 - 1;
      for (let x = 0; x < FOG_N; x++) {
        const nx = (x / (FOG_N - 1)) * 2 - 1;
        const upperBias = Math.max(0, (ny + 0.35) / 1.35);
        const radial = Math.min(1, Math.hypot(nx, ny));
        const val = baseAmt * (0.3 + 0.7 * upperBias) * (0.75 + 0.25 * radial);
        fogFloat[y * FOG_N + x] = val;
        fogData[y * FOG_N + x] = Math.min(255, Math.max(0, (val * 255) | 0));
      }
    }
    fogDirty = true;
  }

  function stepFog(dt, targetFog, touchActive, touchLx, touchLy, meltRadius) {
    const rate = dt * 0.28;
    const meltRate = dt * 2.4;
    let changed = false;

    for (let y = 0; y < FOG_N; y++) {
      const ny = (y / (FOG_N - 1)) * 2 - 1;
      const upperBias = Math.max(0.18, Math.min(1.0, (ny + 0.45) / 1.35));
      for (let x = 0; x < FOG_N; x++) {
        const nx = (x / (FOG_N - 1)) * 2 - 1;
        const idx = y * FOG_N + x;
        let v = fogFloat[idx];
        const desired = targetFog * upperBias;
        v += (desired - v) * rate;

        if (touchActive > 0.01) {
          const dist = Math.hypot(nx - touchLx, ny - touchLy);
          if (dist < meltRadius) {
            const k = 1.0 - dist / meltRadius;
            const melt = k * k * meltRate * touchActive;
            v = Math.max(0, v - melt);
          }
        }
        if (Math.abs(v - fogFloat[idx]) > 0.0008) {
          fogFloat[idx] = v;
          fogData[idx] = Math.min(255, Math.max(0, (v * 255) | 0));
          changed = true;
        }
      }
    }
    if (changed) fogDirty = true;
  }

  function meltFogAt(lx, ly, radius = 0.32, strength = 0.65) {
    for (let y = 0; y < FOG_N; y++) {
      const ny = (y / (FOG_N - 1)) * 2 - 1;
      for (let x = 0; x < FOG_N; x++) {
        const nx = (x / (FOG_N - 1)) * 2 - 1;
        const dist = Math.hypot(nx - lx, ny - ly);
        if (dist < radius) {
          const k = 1 - dist / radius;
          const idx = y * FOG_N + x;
          fogFloat[idx] = Math.max(0, fogFloat[idx] - k * k * strength);
          fogData[idx] = (fogFloat[idx] * 255) | 0;
        }
      }
    }
    fogDirty = true;
  }

  resetFog(0.14);

  let width = 1;
  let height = 1;
  let dpr = 1;
  let portholeCenterX = 0;
  let portholeCenterY = -0.012;
  let portholeRadius = 0.215;

  function resize(cssW, cssH, mode = 'feed') {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, Math.round(cssW * dpr));
    height = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);

    const aspect = width / height;
    const maxRByWidth = aspect * (mode === 'feed' ? 0.37 : 0.405);
    const maxRByHeight = 0.242;
    portholeRadius = Math.min(maxRByWidth, maxRByHeight);
    portholeCenterX = mode === 'feed' ? -aspect * 0.042 : 0.0;
    portholeCenterY = -0.012;
  }

  function getPortholeScreenMetrics(cssW, cssH) {
    const aspect = cssW / cssH;
    const cx = (portholeCenterX / aspect + 0.5) * cssW;
    const cy = (0.5 - portholeCenterY) * cssH;
    const outerR = portholeRadius * cssH;
    const glassR = outerR * 0.728;
    return { cx, cy, outerR, glassR };
  }

  function screenToPortholeLocal(clientX, clientY, rect) {
    const cssW = rect.width || 1;
    const cssH = rect.height || 1;
    const { cx, cy, outerR, glassR } = getPortholeScreenMetrics(cssW, cssH);
    const dx = clientX - rect.left - cx;
    const dy = cy - (clientY - rect.top);
    return {
      lx: dx / glassR,
      ly: dy / glassR,
      distNorm: Math.hypot(dx, dy) / glassR,
      outerNorm: Math.hypot(dx, dy) / outerR,
      pan: Math.max(-0.85, Math.min(0.85, dx / (cssW * 0.45))),
    };
  }

  function render(state) {
    gl.useProgram(prog);
    if (fogDirty) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fogTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FOG_N, FOG_N, gl.RED, gl.UNSIGNED_BYTE, fogData);
      fogDirty = false;
    }

    gl.uniform2f(u.uRes, width, height);
    gl.uniform1f(u.uTime, state.time);
    gl.uniform2f(u.uCenter, portholeCenterX, portholeCenterY);
    gl.uniform1f(u.uRadius, portholeRadius);
    gl.uniform1f(u.uDrumAngle, state.drumAngle);
    gl.uniform1f(u.uWaterLevel, state.waterLevel);
    gl.uniform1f(u.uSloshTilt, state.sloshTilt);
    gl.uniform1f(u.uAgitation, state.agitation);
    gl.uniform1f(u.uWarmth, state.warmth);
    gl.uniform1f(u.uCalmBlend, state.calmBlend);
    gl.uniform1f(u.uDoorOpen, state.doorOpen);
    gl.uniform2f(u.uShake, state.shakeX, state.shakeY);
    gl.uniform2f(u.uRipplePos, state.rippleX, state.rippleY);
    gl.uniform1f(u.uRippleAge, state.rippleAge);
    gl.uniform1f(u.uKeepsakeVis, state.keepsakeVis);
    gl.uniform2f(u.uTouchLocal, state.touchLx, state.touchLy);
    gl.uniform1f(u.uTouchActive, state.touchActive);
    gl.uniform1i(u.uFogTex, 0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    isWebGL2: () => true,
    resize,
    resetFog,
    stepFog,
    meltFogAt,
    getPortholeScreenMetrics,
    screenToPortholeLocal,
    render,
  };
}
