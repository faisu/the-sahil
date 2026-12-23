// Shaders of the showroom's image finishing (lib/postfx.js). All are full-screen passes drawn with
// three's FullScreenQuad; none has compile-time variants except COMPOSITE's GRADE define (the one-pass
// form used by the light tier), so nothing recompiles when an effect switches on or off.
import * as THREE from 'three';

export const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const LUMA = 'const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);';
// interleaved gradient noise (Jimenez): stable per pixel, no texture
const IGN = 'float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';

// ---------- bloom: 13-tap downsample chain, 9-tap tent upsample (the "dual filter" of current engines) ----------
export const BloomDown = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 }, uExposure: { value: 1 }, uThreshold: { value: 1.0 }, uKnee: { value: 0.6 }, uFloor: { value: 0.05 } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uFirst, uExposure, uThreshold, uKnee, uFloor; varying vec2 vUv; ${LUMA}
    // first level: exposed, clamped, soft-knee threshold over a low floor (the floor is the wide veil of a real lens)
    vec3 pre(vec3 c) {
      c = min(c * uExposure, vec3(48.0));
      float l = dot(c, LUMA);
      float soft = clamp(l - uThreshold + uKnee, 0.0, 2.0 * uKnee); soft = soft * soft / (4.0 * uKnee + 1e-4);
      float k = max(soft, l - uThreshold) / max(l, 1e-4);
      return c * (uFloor + (1.0 - uFloor) * clamp(k, 0.0, 1.0));
    }
    vec3 tap(vec2 o) { vec3 c = texture2D(tDiffuse, vUv + o * uTexel).rgb; return uFirst > 0.5 ? pre(c) : c; }
    // Karis average on the first level stops single hot pixels (sun glints) from flickering
    float kw(vec3 c) { return uFirst > 0.5 ? 1.0 / (1.0 + dot(c, LUMA)) : 1.0; }
    void main() {
      vec3 a = tap(vec2(-2.0, 2.0)), b = tap(vec2(0.0, 2.0)), c = tap(vec2(2.0, 2.0));
      vec3 d = tap(vec2(-2.0, 0.0)), e = tap(vec2(0.0, 0.0)), f = tap(vec2(2.0, 0.0));
      vec3 g = tap(vec2(-2.0, -2.0)), h = tap(vec2(0.0, -2.0)), i = tap(vec2(2.0, -2.0));
      vec3 j = tap(vec2(-1.0, 1.0)), k = tap(vec2(1.0, 1.0)), l = tap(vec2(-1.0, -1.0)), m = tap(vec2(1.0, -1.0));
      vec3 g0 = (j + k + l + m) * 0.25, g1 = (a + b + d + e) * 0.25, g2 = (b + c + e + f) * 0.25, g3 = (d + e + g + h) * 0.25, g4 = (e + f + h + i) * 0.25;
      float w0 = 0.5 * kw(g0), w1 = 0.125 * kw(g1), w2 = 0.125 * kw(g2), w3 = 0.125 * kw(g3), w4 = 0.125 * kw(g4);
      gl_FragColor = vec4((g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);
    }`,
};
export const BloomUp = {
  uniforms: { tDiffuse: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 }, uSpread: { value: 1 } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse, tAdd; uniform vec2 uTexel; uniform float uWeight, uSpread; varying vec2 vUv;
    void main() {
      vec2 t = uTexel;
      vec3 s = texture2D(tDiffuse, vUv).rgb * 4.0;
      s += (texture2D(tDiffuse, vUv + vec2(t.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(t.x, 0.0)).rgb + texture2D(tDiffuse, vUv + vec2(0.0, t.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, t.y)).rgb) * 2.0;
      s += texture2D(tDiffuse, vUv + t).rgb + texture2D(tDiffuse, vUv - t).rgb + texture2D(tDiffuse, vUv + vec2(t.x, -t.y)).rgb + texture2D(tDiffuse, vUv + vec2(-t.x, t.y)).rgb;
      gl_FragColor = vec4(s / 16.0 * uSpread + texture2D(tAdd, vUv).rgb * uWeight, 1.0);
    }`,
};

// ---------- sun shafts: sky seen past the scene's depth, smeared away from the sun (two radial passes) ----------
export const ShaftMarch = {
  uniforms: { tScene: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 }, uFirst: { value: 1 }, uLength: { value: 0.9 }, uExposure: { value: 1 }, uReach: { value: 0.6 } },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tScene, tDepth; uniform vec2 uSun; uniform float uAspect, uFirst, uLength, uExposure, uReach; varying vec2 vUv; ${LUMA} ${IGN}
    const int N = 20;
    // first pass: light that reaches the eye at uv = open sky near the sun; second pass: the first pass again, finer
    float src(vec2 uv) {
      if (uFirst < 0.5) return texture2D(tScene, uv).r;
      vec2 q = clamp(uv, 0.0, 1.0);
      float sky = step(0.99999, texture2D(tDepth, q).x);
      vec2 d = (uv - uSun) * vec2(uAspect, 1.0);
      float near = 1.0 - smoothstep(0.0, uReach, length(d)); near *= near * near;
      float l = dot(texture2D(tScene, q).rgb, LUMA) * uExposure;
      return sky * near * clamp(l * 0.6, 0.25, 1.0);
    }
    void main() {
      vec2 dir = (uSun - vUv) * uLength / float(N);
      float j = uFirst > 0.5 ? ign(gl_FragCoord.xy) : 0.5;
      vec2 p = vUv + dir * j; float sum = 0.0, wsum = 0.0, w = 1.0;
      for (int i = 0; i < N; i++) { sum += src(p) * w; wsum += w; w *= uFirst > 0.5 ? 0.955 : 1.0; p += dir; }
      gl_FragColor = vec4(vec3(sum / wsum), 1.0);
    }`,
};

// ---------- depth of field: a small gather at half size; pixels in focus do not leak into the blur ----------
export const DofBlur = {
  uniforms: { tScene: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uNearFar: { value: new THREE.Vector2(0.1, 1000) }, uFocus: { value: 10 }, uDofK: { value: 1.2 }, uMaxR: { value: 6 } },
  vertexShader: VERT,
  fragmentShader: `#include <packing>
    uniform sampler2D tScene, tDepth; uniform vec2 uTexel, uNearFar; uniform float uFocus, uDofK, uMaxR; varying vec2 vUv; ${IGN}
    float coc(vec2 uv) { float z = -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNearFar.x, uNearFar.y); return clamp(uDofK * abs(1.0 / uFocus - 1.0 / z), 0.0, 1.0); }
    void main() {
      float c0 = coc(vUv), r = c0 * uMaxR;
      vec3 sum = texture2D(tScene, vUv).rgb; float wsum = 1.0;
      for (int i = 0; i < 16; i++) {
        float fi = float(i), rad = sqrt((fi + 0.5) / 16.0) * r, th = fi * 2.3999632;
        vec2 uv = vUv + vec2(cos(th), sin(th)) * rad * uTexel;
        float w = clamp(coc(uv) / max(c0, 0.02), 0.03, 1.0);
        sum += min(texture2D(tScene, uv).rgb, vec3(24.0)) * w; wsum += w;
      }
      gl_FragColor = vec4(sum / wsum, c0);
    }`,
};

// ---------- the grade, shared by the composite (light tier) and the finishing pass ----------
// Works on display values. Contrast is a luminance S-curve that leaves black and white where they are, the
// split tone is a pair of small opposing tints (zero by day, so paint keeps its hue), then vignette and grain.
const GRADE = `uniform vec3 uShadowTint, uHighTint; uniform float uContrast, uSat, uVig, uGrain, uSeed, uAspect;
  ${LUMA}
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec3 grade(vec3 c, vec2 uv, vec2 frag) {
    c = clamp(c, 0.0, 1.0);
    float l = dot(c, LUMA);
    float s = l * l * (3.0 - 2.0 * l);
    c *= mix(l, s, uContrast) / max(l, 1e-4);
    float sh = (1.0 - l) * (1.0 - l), hi = smoothstep(0.3, 0.75, l) * (1.0 - 0.75 * smoothstep(0.82, 1.0, l));
    c += uShadowTint * sh * smoothstep(0.0, 0.08, l) + uHighTint * hi;
    l = dot(c, LUMA);
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
    c = mix(vec3(l), c, 1.0 + (uSat - 1.0) * (1.0 - (mx - mn)));   // vibrance: what is already vivid is left alone
    vec2 d = (uv - 0.5) * vec2(mix(1.0, uAspect, 0.5), 1.0);
    c *= 1.0 - uVig * smoothstep(0.18, 1.0, dot(d, d) * 2.2);
    float n = hash12(frag + uSeed * 17.0) + hash12(frag * 1.7 + 31.0 + uSeed * 29.0) - 1.0;   // triangular, fine
    c += n * (uGrain * (0.35 + 0.65 * (1.0 - l)) + 0.6 / 255.0);
    return c;
  }`;

// ---------- composite: scene x contact shading + bloom + shafts (+ focus blur), tone mapped to display values ----------
export const Composite = {
  uniforms: {
    tScene: { value: null }, tDepth: { value: null }, tAO: { value: null }, tBloom: { value: null }, tShaft: { value: null }, tDof: { value: null },
    uAO: { value: 0 }, uBloom: { value: 0 }, uShaft: { value: 0 }, uDof: { value: 0 }, uSunCol: { value: new THREE.Color(1, 0.9, 0.75) }, uTone: { value: 4 }, uExposure: { value: 1 },
    uNearFar: { value: new THREE.Vector2(0.1, 1000) }, uFocus: { value: 10 }, uDofK: { value: 1.2 }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 }, uDebug: { value: 0 }, uAOSize: { value: new THREE.Vector2(1, 1) },
    uShadowTint: { value: new THREE.Vector3() }, uHighTint: { value: new THREE.Vector3() }, uContrast: { value: 0.1 }, uSat: { value: 1 }, uVig: { value: 0.2 }, uGrain: { value: 0.01 }, uSeed: { value: 0 },
  },
  vertexShader: VERT,
  fragmentShader: `#include <packing>
    #include <tonemapping_pars_fragment>
    uniform sampler2D tScene, tDepth, tAO, tBloom, tShaft, tDof; uniform float uAO, uBloom, uShaft, uDof, uExposure, uFocus, uDofK; uniform vec3 uSunCol; uniform int uTone, uDebug; uniform vec2 uNearFar, uSun, uAOSize; varying vec2 vUv;
    ${GRADE}
    vec3 tone(vec3 c) {
      if (uTone == 4) return ACESFilmicToneMapping(c);
      if (uTone == 6) return AgXToneMapping(c);
      if (uTone == 7) return NeutralToneMapping(c);
      if (uTone == 1) return LinearToneMapping(c);
      if (uTone == 2) return ReinhardToneMapping(c);
      if (uTone == 3) return CineonToneMapping(c);
      return c;
    }
    void main() {
      vec4 src = texture2D(tScene, vUv);
      vec3 col = src.rgb;
      float depth = texture2D(tDepth, vUv).x;
      if (uDof > 0.0) {
        float z = -perspectiveDepthToViewZ(depth, uNearFar.x, uNearFar.y);
        float c = clamp(uDofK * abs(1.0 / uFocus - 1.0 / z), 0.0, 1.0);
        vec4 b = texture2D(tDof, vUv);
        col = mix(col, b.rgb, uDof * smoothstep(0.06, 0.4, max(c, b.a * 0.6)));
      }
      if (uAO > 0.0) {
        float z0 = -perspectiveDepthToViewZ(depth, uNearFar.x, uNearFar.y);
        // contact shading belongs to the ambient light: it steps back where direct light dominates, and far away
        // the half-size buffer is read back edge-aware: of its four texels round this pixel, those at this pixel's depth count
        vec2 fp = vUv * uAOSize - 0.5, base = (floor(fp) + 0.5) / uAOSize, fr = fract(fp);
        float ao = 0.0, wsum = 0.0;
        for (int i = 0; i < 4; i++) {
          vec2 o = vec2(float(i - (i / 2) * 2), float(i / 2));
          vec2 uvq = base + o / uAOSize;
          float zq = -perspectiveDepthToViewZ(texture2D(tDepth, uvq).x, uNearFar.x, uNearFar.y);
          float wq = mix(1.0 - fr.x, fr.x, o.x) * mix(1.0 - fr.y, fr.y, o.y) / (0.02 + abs(zq - z0) / z0 * 60.0);
          ao += texture2D(tAO, uvq).r * wq; wsum += wq;
        }
        ao /= wsum;
        float le = dot(col, LUMA) * uExposure;
        float z = z0;
        float k = uAO * (1.0 - 0.55 * smoothstep(0.2, 1.1, le)) * (1.0 - smoothstep(60.0, 150.0, z));
        ao = mix(1.0, ao, k);
        col *= ao;
      }
      vec3 add = vec3(0.0);
      if (uBloom > 0.0) add += texture2D(tBloom, vUv).rgb * uBloom;
      if (uShaft > 0.0) {
        float s = texture2D(tShaft, vUv).r;
        // light scattered on the way to the eye: little of it in front of what is near
        float zs = -perspectiveDepthToViewZ(depth, uNearFar.x, uNearFar.y);
        add += uSunCol * (s * s * 0.7 + s * 0.3) * uShaft * (0.3 + 0.7 * smoothstep(3.0, 70.0, zs));
      }
      col += add / max(uExposure, 1e-3);
      col = tone(col);
      if (uDebug == 1) col = vec3(texture2D(tAO, vUv).r); else if (uDebug == 2) col = tone(texture2D(tBloom, vUv).rgb * uBloom / max(uExposure, 1e-3)); else if (uDebug == 3) col = vec3(texture2D(tShaft, vUv).r);
      col = sRGBTransferOETF(vec4(clamp(col, 0.0, 1.0), 1.0)).rgb;
      #ifdef GRADE
        col = grade(col, vUv, gl_FragCoord.xy);
      #endif
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// ---------- finishing: edge-only colour fringe, contrast-adaptive sharpening, then the grade ----------
export const Finish = {
  uniforms: {
    tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uSharp: { value: 0.5 }, uCA: { value: 0.0012 },
    uShadowTint: { value: new THREE.Vector3() }, uHighTint: { value: new THREE.Vector3() }, uContrast: { value: 0.1 }, uSat: { value: 1 }, uVig: { value: 0.2 }, uGrain: { value: 0.01 }, uSeed: { value: 0 }, uAspect: { value: 1 },
  },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uSharp, uCA; varying vec2 vUv;
    ${GRADE}
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 a = texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb, b = texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb;
      vec3 d = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb, e = texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb;
      // contrast-adaptive sharpening (AMD CAS, the 5-tap form): strong where the picture is soft, nil on hard edges
      vec3 mn = min(c, min(min(a, b), min(d, e))), mx = max(c, max(max(a, b), max(d, e)));
      vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
      vec3 w = amp * -mix(0.0, 0.2, uSharp);
      vec3 col = (c + (a + b + d + e) * w) / (1.0 + 4.0 * w);
      // lateral colour: red and blue part company towards the corners only
      vec2 q = vUv - 0.5; float r2 = dot(q, q);
      vec2 off = q * r2 * uCA * 4.0;
      if (uCA > 0.0) { vec3 delta = col - c; col.r = texture2D(tDiffuse, vUv + off).r + delta.r; col.b = texture2D(tDiffuse, vUv - off).b + delta.b; }
      gl_FragColor = vec4(grade(col, vUv, gl_FragCoord.xy), 1.0);
    }`,
};
