export const VERT = `#version 300 es
uniform vec4 uRect; // x, y, w, h in 0-1 units, origin top left
uniform float uFlip;
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 p = uRect.xy + uv * uRect.zw;
  gl_Position = vec4(p.x * 2.0 - 1.0, (p.y * 2.0 - 1.0) * uFlip, 0.0, 1.0);
}`

const NOISE = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`

/** Draws one friend: a plain tile, a cutout, or the shadow a cutout throws. */
export const PERSON = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D uTex, uMask;
uniform int uMode;     // 0 tile, 1 cutout, 2 shadow
uniform bool uPacked;
uniform bool uMirror;
uniform vec4 uCrop;    // part of the frame shown, for tiles
uniform vec3 uGain;
uniform float uAspect; // frame width / height
vec2 turn(vec2 p) { p = clamp(p, 0.0, 1.0); return uMirror ? vec2(1.0 - p.x, p.y) : p; }
vec3 colourAt(vec2 p) { p = turn(p); return texture(uTex, uPacked ? vec2(p.x, min(p.y, 0.992) * 0.49) : p).rgb; }
float maskAt(vec2 p) { p = turn(p); return uPacked ? texture(uTex, vec2(p.x, 0.51 + max(p.y, 0.008) * 0.49)).r : texture(uMask, p).r; }
vec3 light(vec3 c) { return pow(pow(c, vec3(2.2)) * uGain, vec3(1.0 / 2.2)); }
void main() {
  if (uMode == 0) { o = vec4(light(colourAt(uCrop.xy + uv * uCrop.zw)), 1.0); return; }
  vec2 px = vec2(1.0 / uAspect, 1.0) / 256.0;
  // Fade where the camera frame itself cuts someone off.
  float frame = smoothstep(0.0, 0.045, uv.x) * smoothstep(0.0, 0.045, 1.0 - uv.x) * smoothstep(0.0, 0.02, uv.y);
  if (uMode == 2) {
    float s = 0.0;
    for (int i = 0; i < 24; i++) {
      float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 24.0) * 13.0;
      vec2 p = uv + vec2(cos(a), sin(a)) * r * px;
      s += maskAt(p) * step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y);
    }
    o = vec4(0.05, 0.02, 0.015, s / 24.0 * 0.5 * frame);
    return;
  }
  // The mask is coarse. Let the sharp photo decide which side of the edge each pixel is on.
  vec3 here = colourAt(uv);
  float sum = 0.0, weight = 0.0; vec2 grad = vec2(0.0);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 d = vec2(x, y); vec2 q = uv + d * px * 1.3;
    float m = maskAt(q); vec3 e = colourAt(q) - here;
    float w = exp(-dot(e, e) * 38.0 - dot(d, d) * 0.14);
    sum += m * w; weight += w; grad += d * m;
  }
  float a = smoothstep(0.36, 0.7, sum / weight) * frame;
  if (a < 0.003) discard;
  // Edge pixels carry some of the old room's colour, so borrow from just inside.
  // Only near a real edge: a dim or uncertain mask inside a face must not smear eyes.
  float edge = smoothstep(2.0, 7.0, length(grad));
  vec3 inside = colourAt(uv + normalize(grad + 1e-5) * px * 5.0);
  o = vec4(light(mix(here, inside, edge * (1.0 - smoothstep(0.8, 1.0, a)))), a);
}`

export const BACKDROP = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform int uKind; uniform float uAspect;
${NOISE}
vec3 curtain(vec3 base, float seed) {
  float x = uv.x * uAspect;
  float drift = noise(vec2(x * 2.1 + seed, uv.y * 0.55)) * 0.75 + noise(vec2(x * 5.0 + seed, uv.y * 0.3)) * 0.25;
  float phase = x * 7.5 + drift * 1.7;
  float fold = 0.5 + 0.5 * cos(phase * 6.2832);
  float shade = mix(0.16, 1.0, pow(fold, 0.85)) * (0.8 + 0.2 * noise(vec2(floor(phase) * 7.3, 1.0)));
  float sheen = pow(fold, 9.0) * 0.16;
  float weave = (noise(vec2(x * 420.0, uv.y * 90.0)) - 0.5) * 0.09;
  return base * (shade + weave) * (1.08 - 0.42 * uv.y * uv.y) + sheen * mix(base, vec3(1.0), 0.35);
}
/** Satin: the same folds, lit softly from the front. */
vec3 satin(vec3 base, vec3 deep, float seed) {
  float x = uv.x * uAspect;
  float phase = x * 5.2 + noise(vec2(x * 1.7 + seed, uv.y * 0.6)) * 1.9;
  float fold = 0.5 + 0.5 * cos(phase * 6.2832);
  return mix(deep, base, pow(fold, 0.7)) * (1.05 - 0.16 * uv.y) + pow(fold, 10.0) * 0.17;
}
float heart(vec2 p) { p.y -= 0.12; float a = dot(p, p) - 0.30; return a * a * a - p.x * p.x * p.y * p.y * p.y; }
void main() {
  vec3 c;
  vec2 q = uv * vec2(uAspect, 1.0);
  if (uKind == 0) c = satin(vec3(1.0, 0.60, 0.80), vec3(0.88, 0.33, 0.58), 5.0);
  else if (uKind == 1) {
    float n = fbm(q * vec2(2.3, 3.6) + vec2(3.0, 0.0) + fbm(q * 5.0) * 0.35);
    c = mix(vec3(0.24, 0.60, 0.96), vec3(0.68, 0.88, 1.0), uv.y);
    c = mix(c, vec3(1.0), smoothstep(0.50, 0.72, n) * 0.95) - smoothstep(0.62, 0.9, n) * vec3(0.10, 0.06, 0.02);
  } else if (uKind == 2) {
    c = mix(vec3(0.98, 0.42, 0.52), vec3(1.0, 0.80, 0.48), smoothstep(0.0, 0.95, uv.y));
    float d = length(q - vec2(uAspect * 0.5, 0.56));
    c = mix(c, vec3(1.0, 0.94, 0.72), smoothstep(0.335, 0.33, d)) + 0.20 * exp(-d * 3.2);
    c = mix(c, vec3(0.93, 0.36, 0.46), smoothstep(0.0, 0.01, uv.y - 0.86 - 0.02 * sin(q.x * 9.0)) * 0.6);
  } else if (uKind == 3) {
    vec2 t = floor(q * 7.0);
    c = mix(vec3(1.0, 0.95, 0.90), vec3(1.0, 0.55, 0.74), mod(t.x + t.y, 2.0)) * (1.03 - 0.12 * uv.y);
  } else if (uKind == 4) {
    vec2 g = q * 5.0; g.x += mod(floor(g.y), 2.0) * 0.5;
    vec2 id = floor(g), f = fract(g) - 0.5; f.y = -f.y;
    float turn = (hash(id) - 0.5) * 0.7; f = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * f;
    float h = heart(f * 1.75);
    c = mix(vec3(0.84, 0.05, 0.20), hash(id + 9.0) > 0.35 ? vec3(1.0, 0.70, 0.84) : vec3(1.0, 0.95, 0.92), smoothstep(0.004, -0.004, h));
  } else if (uKind == 5) {
    vec2 g = q * 15.0; vec2 id = floor(g), f = fract(g);
    float r = hash(id), tile = smoothstep(0.0, 0.07, f.x) * smoothstep(0.0, 0.07, f.y) * smoothstep(1.0, 0.93, f.x) * smoothstep(1.0, 0.93, f.y);
    vec3 tone = 0.5 + 0.5 * cos(6.2832 * (hash(id + 4.0) + vec3(0.0, 0.33, 0.67)));
    c = mix(vec3(0.62, 0.66, 0.76), tone, 0.28) * (0.42 + 0.75 * r) * (0.86 + 0.28 * f.x * (1.0 - f.y));
    c = mix(vec3(0.13, 0.13, 0.20), c, tile) + step(0.93, r) * tile * 0.55 * exp(-7.0 * length(f - 0.5));
  } else if (uKind == 6) {
    c = mix(vec3(0.05, 0.08, 0.30), vec3(0.20, 0.22, 0.58), uv.y);
    for (int i = 0; i < 3; i++) {
      float k = 5.0 + float(i) * 5.0; vec2 g = q * k + float(i) * 7.3; vec2 id = floor(g);
      vec2 f = fract(g) - 0.5 - (vec2(hash(id), hash(id + 3.0)) - 0.5) * 0.5; float size = hash(id + 8.0);
      float spark = 0.0022 / (abs(f.x * f.y) + 0.0022) * exp(-dot(f, f) * 34.0);
      c += step(0.55, size) * spark * vec3(1.0, 0.93, 0.62);
    }
  } else if (uKind == 7) {
    vec2 g = q * 4.2; float n = 0.0;
    g += vec2(fbm(g * 0.9), fbm(g * 0.9 + 5.0)) * 1.4;
    for (int i = 0; i < 2; i++) { n += pow(1.0 - abs(noise(g * (1.0 + float(i) * 0.9)) - 0.5) * 2.0, 7.0); }
    c = mix(vec3(0.03, 0.62, 0.78), vec3(0.20, 0.83, 0.88), noise(q * 1.7)) + n * 0.30;
  }
  else if (uKind == 8) c = curtain(vec3(0.56, 0.11, 0.12), 3.0);
  else if (uKind == 9) c = curtain(vec3(0.13, 0.38, 0.41), 11.0);
  else if (uKind == 10) c = curtain(vec3(0.76, 0.52, 0.16), 23.0);
  else {
    vec2 p = uv * vec2(uAspect, 1.0);
    float m = fbm(p * 2.6 + fbm(p * 3.1) * 1.3);
    c = mix(vec3(0.42, 0.40, 0.37), vec3(0.74, 0.70, 0.63), smoothstep(0.2, 0.8, m));
    c *= 1.06 - 0.55 * pow(length((uv - vec2(0.5, 0.42)) * vec2(1.0, 0.9)), 2.0);
    c += (noise(p * 700.0) - 0.5) * 0.035;
  }
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`

/** Picks out bright areas, then blurs them, for light scattering back through the film base. */
export const GLOW = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D uTex; uniform vec2 uStep; uniform bool uPick;
vec3 get(vec2 p) {
  vec3 c = texture(uTex, p).rgb;
  if (!uPick) return c;
  c = pow(c, vec3(2.2));
  float l = max(c.r, max(c.g, c.b));
  return c * smoothstep(0.42, 1.0, l);
}
void main() {
  vec3 s = get(uv) * 0.1964; 
  s += (get(uv + uStep * 1.41) + get(uv - uStep * 1.41)) * 0.2969;
  s += (get(uv + uStep * 3.29) + get(uv - uStep * 3.29)) * 0.0945;
  s += (get(uv + uStep * 5.18) + get(uv - uStep * 5.18)) * 0.0104;
  o = vec4(s, 1.0);
}`

export const FILM = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D uTex, uGlow;
uniform float uAspect, uSeed, uIntensity;
uniform bool uMono;
uniform vec3 uMix, uBalance, uBlack, uMid, uWhite, uHalo;
uniform int uFx;       // 0 none, 1 pixel, 2 glitch, 3 tape, 4 one-ink dots, 5 comic, 6 foil
uniform float uSplit, uLeak;
uniform float uExposure, uSaturation, uCrosstalk, uContrast, uPivot, uHalation, uFlash, uVignette, uGrain, uGrainSize;
${NOISE}
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float sig(float x) { return 1.0 / (1.0 + exp(-uContrast * (x - uPivot))); }
float curve(float x) {
  x = x < 0.82 ? x : 0.82 + 0.18 * tanh((x - 0.82) / 0.18); // highlights roll off, never clip
  float s = (sig(x) - sig(0.0)) / (sig(1.0) - sig(0.0));
  return s;
}
/** Printed dots, turned like a real halftone screen. Bigger where the picture is darker. */
float dots(float dark, float across) {
  vec2 g = mat2(0.866, -0.5, 0.5, 0.866) * (uv * vec2(uAspect, 1.0)) * across;
  float r = sqrt(clamp(dark, 0.0, 1.0)) * 0.74, d = length(fract(g) - 0.5);
  return smoothstep(r + 0.07, r - 0.07, d) * step(0.02, dark);
}
// Steps the brightness only. Stepping each channel turns pale walls cyan and skin green.
vec3 steps(vec3 c, float n) { float l = dot(c, vec3(0.299, 0.587, 0.114)); return clamp(c * (floor(l * n + 0.5) / n) / max(l, 0.03), 0.0, 1.0); }

void main() {
  vec3 original = texture(uTex, uv).rgb;
  vec2 at = uv;
  float beat = floor(uSeed * 9.0);
  if (uFx == 1) { vec2 n = vec2(84.0 * uAspect, 84.0); at = (floor(uv * n) + 0.5) / n; }
  if (uFx == 2) { float b = floor(uv.y * 22.0); if (hash(vec2(b, beat)) > 0.68) at.x += (hash(vec2(b + 3.0, beat)) - 0.5) * 0.16; }
  if (uFx == 3) at.x += (noise(vec2(uv.y * 90.0, beat)) - 0.5) * 0.007 + smoothstep(0.93, 1.0, uv.y) * (noise(vec2(uv.y * 60.0, beat)) - 0.3) * 0.09;
  vec3 seen = vec3(texture(uTex, at + vec2(uSplit, 0.0)).r, texture(uTex, at).g, texture(uTex, at - vec2(uSplit, 0.0)).b);
  vec3 c = toLinear(seen);
  vec2 d = (uv - vec2(0.5, 0.42)) * vec2(uAspect, 1.0) / 1.2;
  float r2 = dot(d, d);
  c *= exp2(uExposure) * uBalance;
  c *= mix(1.0, 1.32 * exp(-r2 * 3.4) + 0.12, uFlash);
  c += texture(uGlow, uv).rgb * uHalo * uHalation;
  // Light that crept in through the back of the camera.
  float creep = uv.x + (noise(vec2(uv.y * 2.4, 4.0)) - 0.5) * 0.5;
  c += uLeak * (vec3(1.0, 0.24, 0.05) * pow(smoothstep(0.62, 1.08, creep), 1.6) + vec3(0.9, 0.42, 0.12) * pow(smoothstep(0.26, -0.12, creep), 2.0));
  if (uMono) c = vec3(dot(c, uMix));
  else {
    c = mix(c, vec3(dot(c, vec3(0.3333))), uCrosstalk);
    c = max(vec3(0.0), mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSaturation));
  }
  vec3 s = toScreen(c);
  s = vec3(curve(s.r), curve(s.g), curve(s.b));
  s *= 1.0 - uVignette * smoothstep(0.12, 0.75, r2);
  // Silver grain: strongest in the mid-tones, absent in clear or fully exposed areas.
  vec2 g = uv * vec2(1050.0, 1050.0 / uAspect) / uGrainSize;
  float n = noise(g + uSeed * 91.7) + noise(g * 1.9 + uSeed * 37.3) * 0.6 + noise(g * 0.45 + uSeed * 13.1) * 0.35 - 0.975;
  float l = dot(s, vec3(0.3, 0.59, 0.11));
  float amount = uGrain * 1.7 * (0.22 + 3.1 * l * (1.0 - l));
  vec3 tint = uMono ? vec3(0.0) : (vec3(noise(g * 1.1 + 5.0 + uSeed), noise(g * 1.1 + 71.0 + uSeed), noise(g * 1.1 + 133.0 + uSeed)) - 0.5) * 0.7;
  s = clamp(s + (n + tint) * amount, 0.0, 1.0);
  if (uFx == 1) s = steps(s, 7.0);
  if (uFx == 3) s *= 0.93 + 0.07 * sin(uv.y * 1500.0);
  if (uFx == 4) s = vec3(1.0 - dots(1.0 - l, 74.0));
  if (uFx == 5) { vec3 flat_ = steps(s, 4.0); s = flat_ * (1.0 - 0.42 * dots(0.95 - l * 1.15, 88.0)); }
  if (uFx == 6) { vec3 foil = 0.5 + 0.5 * cos(6.2832 * (l * 0.9 + uv.x * 0.7 + uv.y * 0.5 + vec3(0.0, 0.33, 0.67))); s = 1.0 - (1.0 - s) * (1.0 - foil * 0.38 * smoothstep(0.05, 0.6, l)); }
  // Dye or toner colours for shadows, mid-tones and paper white.
  vec3 k = 4.0 * uMid - uBlack - uWhite;
  s = uBlack * (1.0 - s) * (1.0 - s) + 0.5 * k * 2.0 * s * (1.0 - s) + uWhite * s * s;
  o = vec4(mix(original, clamp(s, 0.0, 1.0), uIntensity), 1.0);
}`
