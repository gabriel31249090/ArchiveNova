// HorizonX Drops: this engine is copied unchanged from the HorizonX editor
// (horizonx-frontend src/lib/tools/emberSun.engine.js at 00b7cec).
// Licensed under the HorizonX Drops License in this repository's LICENSE file.
// Do not edit here: change it in horizonx-frontend and run scripts/sync-from-horizonx.mjs.
// --- end of HorizonX Drops banner ---
/**
 * Ember Sun: a burning sun drawn per pixel in one WebGL fragment shader.
 * Original HorizonX code, no libraries and no assets, so the editor and the
 * HTML/React/Svelte exports run the same file.
 *
 *   1. A full ring of fire: domain-warped flame tongues burn evenly round a
 *      torn, rippling rim, with heat haze, a white-hot rim line, bloom and
 *      embers drifting up. Ripples land on the rim at random angles.
 *   2. Inside, the ball is a crust of rock plates (a 3D Voronoi pattern on a
 *      turning sphere) split by glowing magma cracks.
 *   3. The pointer leans the flames toward it, turns and lights the ball and
 *      opens the cracks near it. The plates right under it come unstuck and
 *      float above sockets that show a cold core; when it moves on they settle
 *      back and the seams cool to magma.
 *
 * Two builds of the shader are linked: "calm" without the floating plates for
 * the usual frame, "full" with them while a plate is off the ball.
 */

export const DEFAULT_EMBER_SUN_CONFIG = {
  viewportWidth: 1040,
  viewportHeight: 620,
  size: 0.3,
  background: '#07080a',
  core: '#0d66ff',
  flames: 1,
  embers: 1,
  ripples: 1,
  speed: 1,
  animate: true,
  interactive: true
};

// The sun's radius in shader units. The fire is drawn at a fixed size in these
// units (flames reach 0.17), so the whole sun scales together with `size`.
const R_UNITS = 0.42;

const VERT = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }';

const FRAG = `
precision highp float;
uniform vec2  uRes;
uniform vec2  uArc;      // top of the sun's rim, canvas px (y from bottom); the centre is uRadius below
uniform float uUnit;     // canvas px per unit
uniform float uRadius;   // sun radius in units
uniform float uTime;
uniform float uFlow;     // flame/ember time; runs faster while the wheel spins or the pointer moves
uniform float uClock;    // wall clock for pointer ripples, so they fade even while paused
uniform vec2  uMouse;    // pointer in units, same space as p
uniform float uMouseOn;  // 0..1 pointer influence (fades when idle)
uniform vec2  uMouseVel; // smoothed pointer velocity, units/s
uniform vec3  uPR[4];    // pointer ripples: xy position, z start (uClock)
uniform float uScrollVel;// 0..1.5 smoothed wheel speed
uniform vec4  uSpot[8];  // hovered points of the crust: xyz = point on the turning sphere, w = seconds since hovered
uniform float uLeft[8];  // the spot's age when the pointer left it (1e4 while still over it)
uniform int   uSpotN;    // spots in use; only spots that still hold a plate off the ball are sent
uniform vec3  uBg;       // background, before the tone map
uniform vec3  uCore;     // colour of the core under a lifted plate
uniform float uFlames;   // flame height multiplier
uniform float uEmbers;   // ember density, 0..2
uniform float uRipples;  // ripple strength, 0..2

const float PI = 3.14159265;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}
vec3 fireRamp(float x){
  x = clamp(x, 0.0, 1.0);
  vec3 c = mix(vec3(0.0), vec3(0.38, 0.025, 0.0), smoothstep(0.0, 0.22, x));
  c = mix(c, vec3(0.95, 0.2, 0.02), smoothstep(0.18, 0.5, x));
  c = mix(c, vec3(1.0, 0.52, 0.12), smoothstep(0.48, 0.78, x));
  c = mix(c, vec3(1.0, 0.9, 0.72), smoothstep(0.82, 1.0, x));
  return c;
}

// Torn, rippling rim at arc position s = angle * radius
float rimJag(float s, float t){
  return (fbm(vec2(s * 7.0, t * 0.35)) - 0.5) * 0.026
       + (noise(vec2(s * 40.0, t * 1.5)) - 0.5) * 0.006;
}
// Flame tongues at arc position s: x = noise, yz = domain warp
vec3 flameField(float s, float h, float lean, float fl){
  vec2 fp = vec2(s * 3.6 - lean * max(h, 0.0) * 3.6 * 2.4, h * 2.6 - fl * 0.9);
  vec2 warp = vec2(fbm(fp * 1.25 + vec2(0.0, fl * 0.18)), fbm(fp * 1.25 + vec2(3.7, -fl * 0.14)));
  float n = fbm(fp * 2.2 + warp * 1.8 - vec2(0.0, fl * 0.6));
  return vec3(n, warp);
}
float lavaField(float s, float h, vec2 warp, float t){
  return fbm(vec2(s * 4.0, h * 5.0 + t * 0.22) + warp);
}

vec3 hash3(vec3 p){
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
vec3 cellPoint(vec3 g, float t){
  vec3 o = hash3(g);
  return 0.5 + 0.38 * sin(t * 0.25 + 6.2831 * o);   // plates drift slowly
}
// Distance to the nearest plate border of a 3D Voronoi pattern (two-pass edge distance),
// plus a 0..1 id of the plate the point belongs to and its seed point
vec2 voroEdge(vec3 x, float t, out vec3 seed){
  vec3 n = floor(x), f = fract(x);
  vec3 mr = vec3(0.0), mg = vec3(0.0);
  float md = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 r = g + cellPoint(n + g, t) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = mg + vec3(float(i), float(j), float(k));
    vec3 r = g + cellPoint(n + g, t) - f;
    vec3 dr = r - mr;
    if (dot(dr, dr) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(dr)));
  }
  seed = x + mr;
  return vec2(md, hash3(n + mg).x);
}
// voroEdge() for a point expected on plate id: gives up after the first pass (x = -1) when it is on another plate
vec2 voroEdgeOn(vec3 x, float t, float id){
  vec3 n = floor(x), f = fract(x);
  vec3 mr = vec3(0.0), mg = vec3(0.0);
  float md = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 r = g + cellPoint(n + g, t) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  float pid = hash3(n + mg).x;
  if (abs(pid - id) > 1e-5) return vec2(-1.0, pid);
  md = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = mg + vec3(float(i), float(j), float(k));
    vec3 r = g + cellPoint(n + g, t) - f;
    vec3 dr = r - mr;
    if (dot(dr, dr) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(dr)));
  }
  return vec2(md, pid);
}
// Nearest plate only (first Voronoi pass): x = plate id, yzw = the plate's seed point in crack space
vec4 voroNear(vec3 x, float t){
  vec3 n = floor(x), f = fract(x);
  vec3 mg = vec3(0.0), mp = vec3(0.0);
  float md = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 o = cellPoint(n + g, t);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < md) { md = d; mg = g; mp = o; }
  }
  return vec4(hash3(n + mg).x, n + mg + mp);
}
mat2 rot(float a){ return mat2(cos(a), sin(a), -sin(a), cos(a)); }
// Disc point -> crack space on the turning sphere; N returns the view-space normal
vec3 crustSpace(vec2 s, float ay, float ax, out vec3 N){
  N = vec3(s, sqrt(1.0 - min(dot(s, s), 0.998)));
  vec3 P = N;
  P.xz = rot(ay) * P.xz;
  P.yz = rot(ax) * P.yz;
  vec3 X = P * 2.6;
  return X + (vec3(fbm(X.xy * 1.7 + 3.1), fbm(X.yz * 1.7 + 7.3), fbm(X.zx * 1.7 + 1.9)) - 0.5) * 0.35;   // rocky edges
}
// Crack-space seed point -> where it sits on the disc
vec2 discOf(vec3 X, float ay, float ax){
  vec3 P = normalize(X);
  P.yz = rot(-ax) * P.yz;
  P.xz = rot(-ay) * P.xz;
  return P.xy;
}
/* How far a plate has lifted off the ball. D = direction of the plate's seed on the turning sphere.
   x = 0..1 lift (rises while the pointer is over it, settles back once it leaves),
   y = seconds since that spot was hovered (drives the bobbing), zw = the spot on the disc.
   Plates right under the pointer lift fully, their neighbours only partly. */
vec4 plateLift(vec3 D, float ay, float ax, out float back){
  vec4 r = vec4(0.0);
  back = 0.0;                                                  // 0 while the pointer holds it, 1 once it is home
  for (int i = 0; i < 8; i++) {
    if (i >= uSpotN) break;
    vec4 sp = uSpot[i];
    float d = length(D - sp.xyz);
    if (d > 0.5) continue;                                    // only the plates around the pointer
    float delay = 0.05 + d * 0.7;                              // the plate under the pointer lets go first
    float left = uLeft[i];
    float up = smoothstep(0.0, 0.6, min(sp.w, left) - delay);
    float down = 1.0 - smoothstep(0.0, 0.8, sp.w - left);       // the pointer left: it settles back in place
    float l = up * down * (1.0 - smoothstep(0.18, 0.5, d));
    if (l > r.x) { r = vec4(l, sp.w, discOf(sp.xyz, ay, ax)); back = 1.0 - down; }
  }
  return r;
}
// Where a lifted plate floats to: pushed away from the pointer, a little smaller (it hangs above the ball),
// gently bobbing and swaying. Returns the disc point under it that it came from.
vec2 liftSource(vec2 s, vec2 pc, float pid, vec4 lf){
  float l = lf.x, b = lf.y;
  vec2 away = pc - lf.zw;
  away = dot(away, away) > 1e-4 ? normalize(away) : vec2(cos(pid * 6.283), sin(pid * 6.283));
  vec2 off = away * 0.1 * l + vec2(sin(b * 1.7 + pid * 6.283), cos(b * 1.3 + pid * 9.42)) * 0.02 * l
           + vec2(0.0, 0.025) * l;                             // and drifts up a touch, floating
  float ang = ((pid - 0.5) * 0.3 + 0.06 * sin(b * 1.1 + pid * 12.0)) * l;
  float sc = 1.0 - 0.16 * l;
  return pc + rot(-ang) * (s - pc - off) / sc;
}
/* Plate pid (seed pseed, lift lf) drawn where its float puts it, if that covers disc point s.
   rgb = the piece, a = its coverage (0: not over s). */
vec4 floatingPiece(vec2 s, float pid, vec3 pseed, vec4 lf, float ay, float ax, float t, vec3 L, float flick, float width){
  if (lf.x < 0.01) return vec4(0.0);
  vec2 src = liftSource(s, discOf(pseed, ay, ax), pid, lf);
  if (dot(src, src) > 0.995) return vec4(0.0);
  vec3 Nf;
  vec3 Xf = crustSpace(src, ay, ax, Nf);
  vec2 vf = voroEdgeOn(Xf, t, pid);
  if (vf.x < 0.0) return vec4(0.0);
  float gr = fbm(Xf.xy * 6.0 + Xf.z * 2.0);
  float dl = max(dot(Nf, L), 0.0);
  vec3 piece = vec3(0.075, 0.062, 0.058) * (0.55 + 0.9 * gr) * (0.3 + 0.95 * dl) * (1.0 + 0.35 * lf.x);  // closer to the light
  float lip = 1.0 - smoothstep(0.0, 0.08, vf.x);
  piece += vec3(1.0, 0.4, 0.07) * lip * (0.7 + 0.3 * flick) * (0.6 + 0.7 * lf.x);   // its broken, still molten rim
  return vec4(piece, max(smoothstep(0.0, 0.5 * width, vf.x) * smoothstep(0.01, 0.04, lf.x), 1e-6));
}
/* Cracked crust inside the sun: rock plates split by magma.
   s = position on the disc (0 at the centre, 1 at the rim); md2 = squared distance to the pointer. */
vec3 crackedCrust(vec2 s, float t, float fl, float md2){
  vec2 m = (uMouse - vec2(0.0, -uRadius)) / uRadius;    // pointer relative to the sun's centre
  vec2 tilt = clamp(m, -1.6, 1.6) * 0.32 * uMouseOn;
  float ay = t * 0.05 - tilt.x, ax = tilt.y;

  float nearC = exp(-md2 * 14.0) * uMouseOn;
  float speed = min(length(uMouseVel), 2.0) * uMouseOn;
  float px = 2.6 / (uRadius * uUnit);                    // one screen pixel in crack space
  float width = max(0.045, 1.6 * px) * (1.0 + 1.3 * nearC + 0.35 * speed + 0.5 * min(uScrollVel, 1.0));
  vec3 L = normalize(mix(vec3(-0.45, 0.55, 0.9), vec3(m * 0.9, 0.8), uMouseOn));   // the pointer is the light

  // 1. The crust in place
  vec3 N, seed;
  vec3 X = crustSpace(s, ay, ax, N);
  vec2 vc = voroEdge(X, t, seed);
  float e = vc.x;
  float crack = 1.0 - smoothstep(0.0, width, e);
  float glow = exp(-e * 14.0 / (1.0 + nearC));             // underglow on the plate edges
  float flick = fbm(X.xy * 3.0 + vec2(0.0, -fl * 0.9));    // magma flowing in the cracks
  float dif = max(dot(N, L), 0.0);
  float grain = fbm(X.xy * 6.0 + X.z * 2.0);
  vec3 rock = vec3(0.075, 0.062, 0.058) * (0.55 + 0.9 * grain) * (0.25 + 0.95 * dif);
  float heat = crack * (0.62 + 0.38 * flick) * (0.95 + 0.6 * nearC + 0.25 * speed + 0.3 * min(uScrollVel, 1.0));

#if PLATES
  float back;
  vec4 own = plateLift(normalize(seed), ay, ax, back);
  heat += smoothstep(0.0, 0.3, own.x) * exp(-e * 22.0) * 0.4;   // a plate coming loose: its outline flares
#endif
  vec3 col = rock + vec3(1.0, 0.36, 0.06) * glow * (0.22 + 0.35 * nearC) + fireRamp(heat);

#if PLATES
  // 2. Where a plate lifted off: the core, with the floating plate's shadow on it
  float hole = smoothstep(0.02, 0.15, own.x);
  if (hole > 0.0) {
    float pl = fbm(s * 3.2 + vec2(fl * 0.25, -fl * 0.45));
    vec3 abyss = mix(uCore * uCore * 0.26, uCore, smoothstep(0.2, 0.8, pl))
               + mix(sqrt(uCore), vec3(1.0), 0.25) * smoothstep(0.58, 0.95, pl) * (0.6 + 0.6 * nearC);
    abyss *= (0.75 + 0.25 * smoothstep(0.0, 0.08, e)) * (0.85 + 0.3 * (1.0 - dot(s, s)));
    vec2 sh = s + normalize(L.xy + vec2(1e-3)) * 0.035 * own.x;   // the plate's shadow falls away from the light
    vec3 Ns2;
    vec2 vs = voroEdgeOn(crustSpace(liftSource(sh, discOf(seed, ay, ax), vc.y, own), ay, ax, Ns2), t, vc.y);
    if (vs.x >= 0.0) abyss *= 1.0 - 0.6 * smoothstep(0.0, 0.1, vs.x);
    // the pointer left: the core cools back to magma as the plate settles, so the seams close orange
    abyss = mix(abyss, fireRamp(0.55 + 0.3 * flick) * (0.75 + 0.25 * smoothstep(0.0, 0.08, e)), smoothstep(0.0, 0.2, back));
    col = mix(col, abyss, hole);
  }

  // 3. The floating plates, drawn over everything. A piece seen here came from a little closer to the
  //    spot that lifted it: try the plates along the line toward the nearest spot (then the next one),
  //    undo their float, and keep the pixel if it lands on the same plate.
  if (uSpotN > 0) {
    float d1 = 9.0, d2 = 9.0;
    vec2 a1 = vec2(0.0), a2 = vec2(0.0);
    for (int i = 0; i < 8; i++) {
      if (i >= uSpotN) break;
      vec2 at = discOf(uSpot[i].xyz, ay, ax);
      float d = length(s - at);
      if (d < d1) { d2 = d1; a2 = a1; d1 = d; a1 = at; }
      else if (d < d2) { d2 = d; a2 = at; }
    }
    vec4 fp = floatingPiece(s, vc.y, seed, own, ay, ax, t, L, flick, width);   // the plate right here
    vec4 seen = vec4(vc.y);
    float bk;
    for (int k = 0; k < 2; k++) {
      if (fp.a > 0.0 || (k == 0 ? d1 : d2) > 0.8) break;
      vec2 toward = s - (k == 0 ? a1 : a2);
      toward = dot(toward, toward) > 1e-4 ? -normalize(toward) : vec2(0.0, -1.0);
      vec2 side = vec2(-toward.y, toward.x);
      for (int j = 1; j < 7; j++) {
        float fj = float(j);
        vec2 g = s + (j < 5 ? toward * (0.035 * fj) : side * (fj == 5.0 ? 0.06 : -0.06) + toward * 0.05);
        vec3 N0;
        vec4 gs = voroNear(crustSpace(g, ay, ax, N0), t);
        if (any(lessThan(abs(seen - gs.x), vec4(1e-6)))) continue;
        seen = vec4(gs.x, seen.xyz);
        fp = floatingPiece(s, gs.x, gs.yzw, plateLift(normalize(gs.yzw), ay, ax, bk), ay, ax, t, L, flick, width);
        if (fp.a > 0.0) break;
      }
    }
    col = mix(col, fp.rgb, fp.a);
  }
#endif
  // glass shell: fresnel edge and a highlight that follows the light
  vec3 Ns = vec3(s, sqrt(1.0 - min(dot(s, s), 0.998)));
  col += vec3(1.0, 0.8, 0.6) * pow(1.0 - Ns.z, 4.0) * 0.1;
  col += vec3(1.0, 0.85, 0.7) * pow(max(dot(reflect(-L, Ns), vec3(0.0, 0.0, 1.0)), 0.0), 40.0) * 0.18;
  return col;
}

void main(){
  vec2 p0 = (gl_FragCoord.xy - uArc) / uUnit;  // top of the rim = origin
  vec2 p = p0;
  float t = uTime;
  float fl = uFlow;
  vec2 centre = vec2(0.0, -uRadius);

  // Pointer influence (broad field and a tight core)
  vec2 dm = p0 - uMouse;
  float md2 = dot(dm, dm);
  float near = exp(-md2 * 9.0) * uMouseOn;
  float core = exp(-md2 * 70.0) * uMouseOn;

  /* 1. Ripple impulses dropped on the rim at seeded angles */
  vec2 disp = vec2(0.0);
  float rippleLight = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float period = 4.6 + fi * 0.9;
    float ph = t / period + fi * 0.31;
    float cyc = floor(ph);
    float age = fract(ph);
    float a = hash(vec2(cyc, fi + 1.7)) * 2.0 * PI;
    float rr = uRadius + (hash(vec2(fi + 4.1, cyc)) - 0.35) * 0.3;
    vec2 c = centre + rr * vec2(sin(a), cos(a));
    vec2 dv = p - c;
    float d = length(dv);
    float band = d - age * 0.75;
    float w = sin(band * 52.0) * exp(-band * band * 140.0) * (1.0 - age) * (1.0 - age) * uRipples;
    disp += dv / (d + 1e-3) * w * 0.011;
    rippleLight += abs(w) * (1.0 - age);
  }
  // Ripples dropped by the pointer as it moves
  for (int i = 0; i < 4; i++) {
    vec3 r = uPR[i];
    float age = (uClock - r.z) / 1.5;
    if (age > 0.0 && age < 1.0) {
      vec2 dv = p0 - r.xy;
      float d = length(dv);
      float band = d - age * 0.55;
      float w = sin(band * 46.0) * exp(-band * band * 150.0) * (1.0 - age) * (1.0 - age) * uRipples;
      disp += dv / (d + 1e-3) * w * 0.017;
      rippleLight += abs(w) * (1.0 - age) * 1.6;
    }
  }

  float flameH = 0.17 * uFlames * (1.0 + 0.9 * near + 0.5 * min(uScrollVel, 1.0));

  /* 2. Rising heat haze, only near the fire (beyond it, it would only nudge the faint glow) */
  vec2 q = p + disp;
  bool fire = length(q - centre) - uRadius - 0.05 * exp(-md2 * 6.0) * uMouseOn < flameH * 1.18 + 0.05;
  if (fire) {
    vec2 hz = vec2(fbm(p * 3.2 + vec2(0.0, -t * 0.7)),
                   fbm(p * 3.2 + vec2(5.2, -t * 0.7 + 1.3))) - 0.5;
    q += hz * 0.012 * (1.0 + uScrollVel * 1.4 + near * 1.6);
  }

  /* 3. Burning sun */
  vec2 rel = q - centre;
  float dist = length(rel);
  float ang = atan(rel.x, rel.y);              // 0 at the top, ±PI at the bottom
  float h = dist - uRadius;                    // > 0 outside the disc
  h -= 0.05 * exp(-md2 * 6.0) * uMouseOn;      // rim is pulled toward the pointer

  // The angle jumps from +PI to -PI at the bottom; blend both sides of that seam
  // and restore the noise contrast the average would flatten.
  float s = ang * uRadius;
  float s2 = s - sign(ang) * 2.0 * PI * uRadius;
  float seam = 0.5 * smoothstep(PI - 0.45, PI, abs(ang));
  float keep = inversesqrt((1.0 - seam) * (1.0 - seam) + seam * seam);

  if (fire) {
    float jag = rimJag(s, t);
    if (seam > 0.0) jag = mix(jag, rimJag(s2, t), seam) * keep;
    h += jag;
  }

  // Flames lean toward the pointer and with its motion, along the rim; higher parts bend more
  vec2 tng = vec2(cos(ang), -sin(ang));
  float lean = clamp(dot(uMouse - p0, tng) * 2.2 * near + dot(uMouseVel, tng) * 0.45 * exp(-md2 * 3.0) * uMouseOn, -1.4, 1.4);
  vec3 ff = vec3(0.0);
  if (h > -0.1 && h < flameH * 1.18) {
    ff = flameField(s, h, lean, fl);
    if (seam > 0.0) {
      vec3 ff2 = flameField(s2, h, lean, fl);
      ff = vec3(0.5 + (mix(ff.x, ff2.x, seam) - 0.5) * keep, mix(ff.yz, ff2.yz, seam));
    }
  }
  float n = ff.x;
  vec2 warp = ff.yz;

  float heat = 0.0;
  if (h > 0.0) {
    // Thresholded noise gives separate tongues instead of a uniform haze
    float tongue = n * 1.15 - h / flameH * 0.85 - 0.12;
    heat = smoothstep(0.0, 0.75, tongue) * 1.05;
    heat += exp(-h * 38.0) * 0.3;                 // hot base hugging the rim
  } else {
    float lava = 0.0;
    if (h > -0.1) {
      lava = lavaField(s, h, warp, t);
      if (seam > 0.0) lava = mix(lava, lavaField(s2, h, warp, t), seam);
    }
    heat = exp(h * 48.0) * 0.8 + exp(h * 7.0) * lava * 0.18;
  }
  heat += exp(-abs(h) * 260.0) * 0.6;              // white-hot rim line
  heat += exp(-md2 * 26.0) * exp(-abs(h) * 9.0) * 0.45 * uMouseOn;   // rim flares under the pointer
  heat *= 0.9;

  vec3 col = uBg;
  col += fireRamp(heat);

  // Soft atmospheric bloom around the sun
  if (h > 0.0) col += vec3(1.0, 0.3, 0.05) * 0.16 * exp(-h * 4.5);
  // Warm torchlight around the pointer
  col += vec3(1.0, 0.36, 0.07) * (core * 0.05 + near * 0.025);
  // Disc interior: cracked crust with a faint ember gradient under the rim
  if (h < -0.01) col = mix(col, crackedCrust(rel / uRadius, t, fl, md2) + vec3(0.3, 0.07, 0.0) * exp(h * 6.0), smoothstep(-0.01, -0.1, h));

  /* 4. Embers drifting up from the rim */
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float sc = 13.0 + fk * 10.0;
    // embers are pushed away from the pointer and rise faster while the wheel spins
    vec2 pe = p - dm / (sqrt(md2) + 0.05) * near * 0.04;
    vec2 sp = pe * sc + vec2(fk * 3.1, -fl * (1.2 + fk * 0.7));
    vec2 id = floor(sp);
    vec2 gv = fract(sp) - 0.5;
    float rnd = hash(id + fk * 13.0);
    vec2 off = (vec2(hash(id + 1.3), hash(id + 7.1)) - 0.5) * 0.6
             + vec2(sin(t * 1.7 + rnd * 6.28) * 0.18, 0.0);
    float sp2 = smoothstep(0.07 - fk * 0.02, 0.0, length(gv - off)) * step(1.0 - 0.13 * uEmbers, rnd);
    sp2 *= 0.55 + 0.45 * sin(t * 7.0 + rnd * 40.0);
    float mask = smoothstep(0.5 * uFlames, 0.02, h) * step(0.0, h);
    col += vec3(1.0, 0.55, 0.18) * sp2 * mask * 1.3;
  }

  // Ripple rings catch the firelight near the rim
  col += vec3(1.0, 0.45, 0.12) * rippleLight * 0.12 * exp(-abs(h) * 6.0);

  col += (hash(gl_FragCoord.xy + fract(t) * 100.0) - 0.5) * 0.016;   // film grain
  col = col / (1.0 + col * 0.1);
  gl_FragColor = vec4(col, 1.0);
}`;

const UNIFORMS = ['uRes', 'uArc', 'uUnit', 'uRadius', 'uTime', 'uFlow', 'uClock', 'uMouse', 'uMouseOn', 'uMouseVel',
  'uPR', 'uScrollVel', 'uSpot', 'uLeft', 'uSpotN', 'uBg', 'uCore', 'uFlames', 'uEmbers', 'uRipples'];

function hexToRgb(hex) {
  const n = parseInt(String(hex).slice(1, 7), 16) || 0;
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (cur, target, dt, rate) => cur + (target - cur) * (1 - Math.exp(-dt * rate));

/**
 * Mounts the sun into `root` (the element holding `.esn-stage` and
 * `.esn-status`). Returns an idempotent disposer with update(config); updates
 * keep the GPU context.
 */
export function buildEmberSun(root, config) {
  let disposed = false;
  let values = { ...DEFAULT_EMBER_SUN_CONFIG, ...config };
  const stage = root.querySelector('.esn-stage');
  const status = root.querySelector('.esn-status');
  root.removeAttribute('data-ready');
  root.removeAttribute('data-fallback');
  if (status) status.textContent = '';

  const canvas = document.createElement('canvas');
  // Inline styles survive Svelte scoping.
  Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'A burning sun with a cracked, glowing crust.');
  stage?.append(canvas);

  let gl = null;
  try {
    gl = stage ? canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' }) : null;
  } catch {
    gl = null;
  }

  let ok = false, parallel = null, calm = null, full = null, current = null;
  const fail = () => {
    ok = false;
    canvas.style.display = 'none';
    root.removeAttribute('data-ready');
    root.setAttribute('data-fallback', '');
    if (status) status.textContent = 'The sun needs WebGL. Enable hardware acceleration and reload to see it.';
  };

  // Both programs are queued before either is waited on; "full" finishes in the background where the
  // browser compiles in parallel.
  const program = (plates) => {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const vs = sh(gl.VERTEX_SHADER, VERT);
    const fs = sh(gl.FRAGMENT_SHADER, '#define PLATES ' + plates + '\n' + FRAG);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'a');
    gl.linkProgram(prog);
    return { prog, fs, ready: false, failed: false, u: null };
  };
  // true once P is linked; never blocks while a parallel compile is still running unless asked to wait
  const linked = (P, wait) => {
    if (P.ready || P.failed) return P.ready;
    if (!wait && parallel && !gl.getProgramParameter(P.prog, parallel.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(P.prog, gl.LINK_STATUS)) {
      console.warn(gl.getShaderInfoLog(P.fs) || gl.getProgramInfoLog(P.prog));
      P.failed = true;
      return false;
    }
    P.u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(P.prog, n)]));
    return (P.ready = true);
  };
  const init = () => {
    current = null;
    parallel = gl.getExtension('KHR_parallel_shader_compile');
    calm = program(0);
    full = program(1);
    if (!linked(calm, true)) { fail(); return; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    ok = true;
    canvas.style.display = 'block';
    root.removeAttribute('data-fallback');
    if (status) status.textContent = '';
  };
  if (gl) init(); else fail();

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const listen = { passive: true };

  /* Render resolution, in canvas px per css px. It starts at 1, climbs toward the screen's density (at most
     1.5) while frames keep up, and steps down when they fall behind. A frame cap (a battery saver holding
     the page at 30 fps) is told apart from real load because a smaller canvas does not speed it up, and
     then the resolution is put back instead of blurring the fire for nothing. */
  const MAX_SCALE = Math.min(window.devicePixelRatio || 1, 1.5), MIN_SCALE = 0.5;
  let scale = Math.min(1, MAX_SCALE);
  const pace = { avg: 16.7, n: 0, slow: 0, fast: 0, ceiling: MAX_SCALE, ceilingUntil: 0, probe: null, capUntil: 0, capWait: 30000 };
  const tune = (ms, now) => {                          // true when the canvas has to be resized
    if (++pace.n < 30) return false;                   // the first frames include shader compiles
    pace.avg += (Math.min(ms, 100) - pace.avg) * 0.08;
    if (pace.probe) {                                  // just stepped down: wait, then check it helped
      if (pace.n - pace.probe.n < 45) return false;
      const { scale: before, avg } = pace.probe;
      pace.probe = null;
      if (pace.avg > avg * 0.88) {                     // no faster: a frame cap, not load. Retry later, less often
        scale = before; pace.capUntil = now + pace.capWait; pace.capWait = Math.min(pace.capWait * 2, 300000);
        return true;
      }
    }
    if (pace.avg > 25 && now > pace.capUntil) {        // under ~40 fps
      pace.fast = 0;
      if (++pace.slow > 20 && scale > MIN_SCALE) {
        pace.probe = { scale, avg: pace.avg, n: pace.n };
        pace.ceiling = scale; pace.ceilingUntil = now + 20000;
        scale = Math.max(MIN_SCALE, scale * 0.85); pace.slow = 0;
        return true;
      }
      return false;
    }
    pace.slow = Math.max(0, pace.slow - 1);
    if (pace.avg < 18.5) {                             // keeping up with a 60 Hz screen, or faster
      const up = Math.min(MAX_SCALE, scale * 1.1);
      if (++pace.fast > 90 && up > scale + 0.01 && (now > pace.ceilingUntil || up < pace.ceiling)) {
        scale = up; pace.fast = 0; return true;
      }
    } else pace.fast = 0;
    return false;
  };

  // Sun geometry in css px: the radius is `size` of the stage's short side and the centre sits mid-stage.
  const geo = { w: 1, h: 1, cx: 0, topYCss: 0, unitCss: 500, arcY: 0 };
  const layout = () => {
    const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight);
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const radiusCss = Math.min(w, h) * values.size;
    const topYCss = h / 2 - radiusCss;
    Object.assign(geo, { w, h, cx: w / 2, topYCss, unitCss: radiusCss / R_UNITS, arcY: (h - topYCss) * scale });
  };

  let colors = { bg: [0, 0, 0], core: [0, 0, 1] };
  const paint = () => {
    // The shader tone-maps col / (1 + 0.1 col); feed the background through the inverse so the stage
    // shows exactly the chosen colour and matches the panel around it.
    colors = { bg: hexToRgb(values.background).map((c) => c / (1 - 0.1 * c)), core: hexToRgb(values.core) };
  };

  let raf = 0, last = 0, visible = true;
  let simTime = 8, flow = 8, clock = 0, demoClock = 0;

  /* ---- Pointer: target in sun units, smoothed in the loop so the fire follows with fluid lag ---- */
  const ptr = { tx: 0, ty: 0, x: 0, y: 0, on: 0, onT: 0, vx: 0, vy: 0, lastMove: -1e9, ex: 1e9, ey: 1e9, et: -1e9, ri: 0, over: false };
  const ripples = new Float32Array(12).fill(-100);
  let lastRipple = -1e9, push = 0;
  const scr = { v: 0 };
  const live = () => ok && visible && !document.hidden && !reducedMotion.matches;
  // Editor and gallery stages start without a cursor, so a stand-in one circles the sun until a real
  // pointer arrives; the marker on the root retires it for good.
  const demoing = () => (values.pointerless || values.autoDemo) && values.interactive && root.dataset.hxPointer !== 'real' && !reducedMotion.matches;

  const aim = (ux, uy, tap) => {
    ptr.tx = ux; ptr.ty = uy; ptr.onT = 1; ptr.lastMove = performance.now();
    ptr.over = Math.hypot(ux, uy + R_UNITS) < R_UNITS;            // over the ball: the plates under it lift off
    if (ptr.on < 0.05) { ptr.x = ux; ptr.y = uy; }             // no swoop in from the last position
    const moved = Math.hypot(ux - ptr.ex, uy - ptr.ey);
    if (tap || (moved > 0.07 && clock - ptr.et > 0.14)) {
      ripples.set([ux, uy, clock], (ptr.ri++ % 4) * 3);
      ptr.ex = ux; ptr.ey = uy; ptr.et = clock; lastRipple = clock;
    }
  };
  const release = () => { ptr.onT = 0; ptr.over = false; };
  const toUnits = (e) => {
    const r = root.getBoundingClientRect();
    const x = (e.clientX - r.left) * geo.w / (r.width || 1), y = (e.clientY - r.top) * geo.h / (r.height || 1);
    return [(x - geo.cx) / geo.unitCss, (geo.topYCss - y) / geo.unitCss];
  };
  const onPointer = (e, tap) => {
    if (e.isTrusted) root.dataset.hxPointer = 'real';
    if (!values.interactive || !live()) return;
    const [ux, uy] = toUnits(e);
    aim(ux, uy, tap);
    wake();
  };
  const onMove = (e) => onPointer(e, false);
  const onDown = (e) => onPointer(e, true);
  const onUp = (e) => { if (e.pointerType !== 'mouse') ptr.over = false; };
  const onLeave = () => { release(); wake(); };
  const onWheel = (e) => {
    if (!values.interactive || !live()) return;
    push += Math.abs(e.deltaY) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
    wake();
  };

  /* ---- Hovered spots of the crust. Each is pinned to the turning sphere so it stays on the same plates. ---- */
  const SPOTS = 8, LIFE = 1.0;                        // a spot is dropped LIFE s after the pointer left
  const spots = [];                                   // { x, y, z, born, rel }: rel = when the pointer left (-1 still over)
  const spotBuf = new Float32Array(SPOTS * 4).fill(-1), leftBuf = new Float32Array(SPOTS).fill(1e4);
  let spotN = 0;
  const updateSpots = () => {
    let hov = null;
    const sx = ptr.tx / R_UNITS, sy = (ptr.ty + R_UNITS) / R_UNITS;
    if (ptr.over && sx * sx + sy * sy < 0.95) {
      // same turns as crustSpace() in the shader
      const tiltX = clamp(ptr.x / R_UNITS, -1.6, 1.6) * 0.32 * ptr.on;
      const tiltY = clamp((ptr.y + R_UNITS) / R_UNITS, -1.6, 1.6) * 0.32 * ptr.on;
      const ay = simTime * 0.05 - tiltX, ax = tiltY;
      let x = sx, y = sy, z = Math.sqrt(1 - sx * sx - sy * sy);
      [x, z] = [Math.cos(ay) * x - Math.sin(ay) * z, Math.sin(ay) * x + Math.cos(ay) * z];
      [y, z] = [Math.cos(ax) * y - Math.sin(ax) * z, Math.sin(ax) * y + Math.cos(ax) * z];
      hov = [x, y, z];
    }
    let near = null, nearD = 1e9;
    for (const sp of spots) {
      const d = hov ? Math.hypot(sp.x - hov[0], sp.y - hov[1], sp.z - hov[2]) : 1e9;
      if (d < nearD) { nearD = d; near = sp; }
      if (d > 0.24 && sp.rel < 0) sp.rel = clock;      // the pointer moved on: these plates settle back
    }
    if (hov) {
      if (near && nearD < 0.2 && near.rel < 0) { /* still over it */ }
      else if (near && nearD < 0.2 && clock - near.rel < 0.15) near.rel = -1;  // only a jitter: keep it floating
      else {
        spots.push({ x: hov[0], y: hov[1], z: hov[2], born: clock, rel: -1 });
        if (spots.length > SPOTS) {
          const i = spots.findIndex((sp) => sp.rel >= 0);
          spots.splice(i >= 0 ? i : 0, 1);
        }
      }
    }
    for (let i = spots.length - 1; i >= 0; i--) if (spots[i].rel >= 0 && clock - spots[i].rel > LIFE) spots.splice(i, 1);
    // Only spots that hold a plate off the ball reach the shader (see plateLift).
    spotBuf.fill(-1); leftBuf.fill(1e4); spotN = 0;
    for (const sp of spots) {
      const age = clock - sp.born, left = sp.rel >= 0 ? sp.rel - sp.born : 1e4;
      if (Math.min(age, left) <= 0.05 || age - left >= 0.8) continue;
      spotBuf.set([sp.x, sp.y, sp.z, age], spotN * 4);
      leftBuf[spotN++] = left;
    }
  };

  const step = (dt) => {
    if (demoing()) {
      // a slow figure of eight that crosses the ball and swings out past the rim
      demoClock += dt;
      const ph = demoClock * 0.55;
      aim(R_UNITS * 1.1 * Math.sin(ph), -R_UNITS + R_UNITS * 0.5 * Math.sin(ph * 1.7 + 0.6), false);
    }
    if (performance.now() - ptr.lastMove > 2600) ptr.onT = 0;  // idle: hand control back to the autonomous fire
    const px = ptr.x, py = ptr.y;
    ptr.x = ease(ptr.x, ptr.tx, dt, 7); ptr.y = ease(ptr.y, ptr.ty, dt, 7);
    ptr.on = ease(ptr.on, ptr.onT, dt, ptr.onT > ptr.on ? 5 : 1.6);
    if (dt > 0) { ptr.vx = ease(ptr.vx, (ptr.x - px) / dt, dt, 6); ptr.vy = ease(ptr.vy, (ptr.y - py) / dt, dt, 6); }
    const vel = dt > 0 ? Math.min(push / dt / (window.innerHeight || 800), 1.5) : 0;
    push = 0;
    scr.v = ease(scr.v, vel, dt, vel > scr.v ? 8 : 2.2);
    if (values.animate) {
      const sdt = dt * values.speed;
      simTime += sdt;
      flow += sdt * (1 + scr.v * 1.6 + Math.min(Math.hypot(ptr.vx, ptr.vy), 2) * 0.35 * ptr.on);
    }
    clock += dt;
    updateSpots();
  };

  const draw = () => {
    if (!ok || gl.isContextLost()) return false;
    const P = spotN > 0 && linked(full) ? full : calm;
    if (P !== current) { gl.useProgram(P.prog); current = P; }
    const u = P.u;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u.uRes, canvas.width, canvas.height);
    gl.uniform2f(u.uArc, canvas.width / 2, geo.arcY);
    gl.uniform1f(u.uUnit, geo.unitCss * scale);
    gl.uniform1f(u.uRadius, R_UNITS);
    gl.uniform1f(u.uTime, simTime);
    gl.uniform1f(u.uFlow, flow);
    gl.uniform1f(u.uClock, clock);
    gl.uniform2f(u.uMouse, ptr.x, ptr.y);
    gl.uniform1f(u.uMouseOn, ptr.on);
    gl.uniform2f(u.uMouseVel, ptr.vx, ptr.vy);
    gl.uniform3fv(u.uPR, ripples);
    gl.uniform1f(u.uScrollVel, scr.v);
    gl.uniform4fv(u.uSpot, spotBuf);
    gl.uniform1fv(u.uLeft, leftBuf);
    gl.uniform1i(u.uSpotN, spotN);
    gl.uniform3fv(u.uBg, colors.bg);
    gl.uniform3fv(u.uCore, colors.core);
    gl.uniform1f(u.uFlames, values.flames);
    gl.uniform1f(u.uEmbers, values.embers);
    gl.uniform1f(u.uRipples, values.ripples);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    root.setAttribute('data-ready', '');
    return true;
  };

  // Keeps drawing while the fire plays, the pointer (real or stand-in) is active, or anything it set
  // in motion is still settling; otherwise the last frame holds.
  const busy = () => values.animate
    || (values.interactive && (demoing() || ptr.onT > 0 || ptr.on > 0.002 || spots.length > 0 || scr.v > 0.002 || clock - lastRipple < 1.5));

  function frame(now) {
    raf = 0;
    if (disposed || !ok) return;
    const ms = last ? now - last : 1000 / 60;
    const run = live();
    step(run ? Math.min(ms / 1000, 0.05) : 0);
    // resize before drawing: resizing clears the canvas
    if (run && tune(ms, now)) layout();
    draw();
    // without parallel compiles, finish linking the full shader now rather than on the first hover
    if (pace.n === 3 && !parallel) linked(full, true);
    if (run && busy()) { last = now; raf = requestAnimationFrame(frame); }
    else last = 0;
  }
  const wake = () => { if (!disposed && ok && !raf) raf = requestAnimationFrame(frame); };

  const onLost = (e) => {
    e.preventDefault();
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    fail();
  };
  const onRestored = () => { if (disposed) return; init(); if (ok) { layout(); wake(); } };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  root.addEventListener('pointermove', onMove, listen);
  root.addEventListener('pointerdown', onDown, listen);
  root.addEventListener('pointerup', onUp, listen);
  root.addEventListener('pointercancel', onLeave, listen);
  root.addEventListener('pointerleave', onLeave, listen);
  root.addEventListener('wheel', onWheel, listen);
  reducedMotion.addEventListener?.('change', wake);
  document.addEventListener('visibilitychange', wake);
  // Redraw at once on resize: resizing clears the canvas.
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { layout(); draw(); wake(); }) : null;
  resize?.observe(root);
  // Off-screen suns stop drawing.
  const seen = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => { visible = entries.some((e) => e.isIntersecting); wake(); })
    : null;
  seen?.observe(root);

  paint(); layout(); wake();

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointerup', onUp);
    root.removeEventListener('pointercancel', onLeave);
    root.removeEventListener('pointerleave', onLeave);
    root.removeEventListener('wheel', onWheel);
    reducedMotion.removeEventListener?.('change', wake);
    document.removeEventListener('visibilitychange', wake);
    resize?.disconnect();
    seen?.disconnect();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
    root.removeAttribute('data-ready');
    root.removeAttribute('data-fallback');
    if (status) status.textContent = '';
  };
  cleanup.update = (next) => {
    if (disposed) return;
    const size = values.size;
    values = { ...values, ...next };
    if (!values.interactive) release();
    paint();
    if (values.size !== size) layout();
    wake();
  };
  return cleanup;
}
