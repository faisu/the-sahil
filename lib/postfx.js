// Image finishing for the showroom's real look. One multisampled HDR render of the scene (with its depth
// kept as a texture), then a short chain of full-screen passes written for this stage (lib/fx/shaders.js):
//   contact shading   ground-truth AO (three's GTAOPass, fed the scene's own depth: no second scene render),
//                     applied to the ambient part only so sunlit walls stay clean
//   bloom             13-tap downsample chain + tent upsample on the HDR image: a soft wide veil for lamps,
//                     lit windows and sun glints, not a hard glow
//   sun shafts        open sky near the sun, occluded by scene depth, smeared away from the sun (setSun)
//   depth of field    only while a focus distance is set (setFocus), half size
//   composite         tone mapping with the renderer's own curve and exposure
//   finishing         sharpening (CAS), a hair of edge colour fringe, the grade (S-curve that keeps black and
//                     white, split tone by mood: neutral by day), vignette, fine grain
// Quality comes in tiers; the stage drops a tier when frames run slow, and phones start on the light one.
//   high: AO + shafts + bloom + focus + finishing                mid: the same without AO
//   low:  bloom (after dark only) + grade in one pass             off: tone mapping only
// (all four on one multisampled HDR buffer: 4x, or 2x on a stage that starts on low, as phones do)
// A stage that is created on 'off' draws straight to the screen (plain renderer.render). A stage that steps down
// to 'off' keeps drawing into its buffer and copies it out in one pass: the scene's programs for the screen are
// another compiled form of every material, and making them at that moment froze the picture for seconds.
// Stepping down: the cadence of frames says that they are slow, not why. A display held at 30 Hz (a laptop saving
// power) gives the same cadence as a graphics card that cannot keep up, so before a step down the stage looks at
// the display's own interval (frames in which it drew nothing) and, where the browser has a timer query, at what
// the frame really cost.
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { BloomDown, BloomUp, ShaftMarch, DofBlur, Composite, Finish } from './fx/shaders.js';

const TIERS = ['off', 'low', 'mid', 'high'];
const BLOOM_W = [0.55, 0.8, 1.0, 1.0, 1.15, 1.3];   // weight of each level, sharp to wide
const mat = (def, defines) => new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.clone(def.uniforms), vertexShader: def.vertexShader, fragmentShader: def.fragmentShader,
  defines: defines || {}, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
});
const lerp = (a, b, t) => a + (b - a) * t;
const sat = (v) => Math.max(0, Math.min(1, v));
const sstep = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// hideFromAO is kept for callers: contact shading now reads the scene's own depth, which glow cards, sprites and
// outlines (depthWrite off) never enter.
// eslint-disable-next-line no-unused-vars
export function createPost(renderer, scene, camera, { tier = 'high', hideFromAO = [], onTier = null } = {}) {
  let cur = TIERS.includes(tier) ? tier : 'high';
  let lit = 0, alive = true, frame = 0;
  // Multisampling of the scene's buffer is fixed when the stage is made (phones, which start on the light tier, get
  // 2x; the rest 4x) and never changes with the tier: on Metal and Vulkan every program is specialised for the sample
  // count of what it draws into, and a step down that changed it froze the picture for a second on first use.
  const S0 = cur === 'low' ? 2 : 4;
  let direct = cur === 'off';   // made on 'off': straight to the screen, until another tier is asked for
  let range = 0;                // metres from the eye to the nearest thing of interest (setRange): contact shading is skipped when all is far
  // tunables (also reachable from the screenshot hook as window.__post.params)
  const P = {
    ao: 0.9, aoRes: 0.5, aoMaxW: 960, aoRadius: 0.9, aoThickness: 0.6, aoExp: 1.4, aoScale: 1.25,
    bloom: 0.5, bloomNight: 1.0, bloomThreshold: 1.0, bloomKnee: 0.7, bloomFloor: 0.045,
    shaft: 0.45, shaftLength: 0.92,
    dofK: 1.1, dofMaxR: 7,
    sharp: 0.3, ca: 0.0004, vig: 0.2, grain: 0.008, contrast: 0.1, sat: 1.03, debug: 0,
  };
  // state fed by the atmosphere (all optional)
  const sun = { dir: new THREE.Vector3(0, 1, 0), strength: 0, color: new THREE.Color(1, 0.92, 0.8) };
  const mood = { lit: 0, dark: 0, twi: 0, golden: 0, interior: 0, set: false };
  let focus = null;

  // ---------- materials: all made once, for every tier, and compiled ahead of use ----------
  const quad = new FullScreenQuad(null);
  const M = {
    down: mat(BloomDown), up: mat(BloomUp), shaft: mat(ShaftMarch), dof: mat(DofBlur),
    comp: mat(Composite), compLow: mat(Composite, { GRADE: 1 }), finish: mat(Finish),
  };
  M.comp.uniforms.toneMappingExposure = M.compLow.uniforms.toneMappingExposure = { value: 1 };
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  function precompile(list) {
    // a throwaway scene with one mesh per material: the driver compiles them off the main thread
    try {
      const s = new THREE.Scene(), g = new THREE.PlaneGeometry(2, 2), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      for (const m of list) { const q = new THREE.Mesh(g, m); q.frustumCulled = false; s.add(q); }
      const done = () => g.dispose();
      if (renderer.compileAsync) renderer.compileAsync(s, c).then(done, done); else { renderer.compile(s, c); done(); }
    } catch (e) { /* compiled on first use instead */ }
  }
  precompile(Object.values(M));

  // ---------- buffers ----------
  let sceneRT = null, ldrRT = null, dofRT = null, shaftA = null, shaftB = null, gtao = null, aoK = 1;
  const downs = [], ups = [];
  let bw = 0, bh = 0, bSamples = 0, bTier = null;
  const size = new THREE.Vector2();
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  function freeBuffers() {
    for (const t of [sceneRT, ldrRT, dofRT, shaftA, shaftB, ...downs, ...ups]) t?.dispose();
    sceneRT = ldrRT = dofRT = shaftA = shaftB = null; downs.length = 0; ups.length = 0; bw = bh = 0;
  }
  function makeGtao() {
    // made 1x1 with its own (unused) normal buffer, then pointed at the scene's depth: normals come from depth
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.output = GTAOPass.OUTPUT.Off;
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 7, rings: 2, samples: 16 });
    gtao.updateGtaoMaterial({ samples: 12, screenSpaceRadius: false });
    precompile([gtao.gtaoMaterial, gtao.pdMaterial]);
  }
  function ensure() {
    renderer.getDrawingBufferSize(size);
    const W = Math.max(1, size.x | 0), H = Math.max(1, size.y | 0), samples = P.msaa?.[cur] ?? S0;
    const lite = cur === 'low' || cur === 'off';
    if (W === bw && H === bh && samples === bSamples && bTier === cur) return;
    if (!sceneRT || samples !== bSamples) {
      sceneRT?.dispose();
      const depth = new THREE.DepthTexture(W, H); depth.type = THREE.UnsignedIntType; depth.format = THREE.DepthFormat; depth.minFilter = depth.magFilter = THREE.NearestFilter;
      sceneRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples, depthTexture: depth });
    } else sceneRT.setSize(W, H);
    // display-referred image between composite and finishing (not needed by the one-pass light tier)
    // (tone-mapped and encoded for the screen by then: eight bits hold it)
    if (lite) { ldrRT?.dispose(); ldrRT = null; } else if (!ldrRT) ldrRT = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); else ldrRT.setSize(W, H);
    const levels = cur === 'off' ? 0 : cur === 'low' ? 5 : 6;
    while (downs.length > levels) downs.pop().dispose();
    while (ups.length > Math.max(0, levels - 1)) ups.pop()?.dispose();
    for (let i = 0, lw = W, lh = H; i < levels; i++) {
      lw = Math.max(1, lw >> 1); lh = Math.max(1, lh >> 1);
      if (!downs[i]) downs[i] = new THREE.WebGLRenderTarget(lw, lh, half); else downs[i].setSize(lw, lh);
      if (i < levels - 1) { if (!ups[i]) ups[i] = new THREE.WebGLRenderTarget(lw, lh, half); else ups[i].setSize(lw, lh); }
    }
    if (lite) { shaftA?.dispose(); shaftB?.dispose(); dofRT?.dispose(); shaftA = shaftB = dofRT = null; } else {
      const qw = Math.max(1, W >> 2), qh = Math.max(1, H >> 2);
      if (!shaftA) { shaftA = new THREE.WebGLRenderTarget(qw, qh, half); shaftB = new THREE.WebGLRenderTarget(qw, qh, half); } else { shaftA.setSize(qw, qh); shaftB.setSize(qw, qh); }
      dofRT?.setSize(Math.max(1, W >> 1), Math.max(1, H >> 1));
    }
    if (cur === 'high') {
      if (!gtao) makeGtao();
      gtao.setGBuffer(sceneRT.depthTexture, undefined);
      // contact shading at half size: it is soft by nature, and this is a quarter of the cost
      // (and no larger than a laptop screen's half: on a dense display its cost would grow with pixels nobody can tell apart)
      const ak = Math.min(P.aoRes, P.aoMaxW / W), aw = Math.max(1, Math.round(W * ak)), ah = Math.max(1, Math.round(H * ak));
      gtao.width = aw; gtao.height = ah;
      gtao.gtaoRenderTarget.setSize(aw, ah); gtao.pdRenderTarget.setSize(aw, ah);
      gtao.gtaoMaterial.uniforms.resolution.value.set(aw, ah); gtao.pdMaterial.uniforms.resolution.value.set(aw, ah);
      gtao.pdRenderTarget.texture.minFilter = gtao.pdRenderTarget.texture.magFilter = THREE.NearestFilter;
      M.comp.uniforms.uAOSize.value.set(aw, ah);
    }
    bw = W; bh = H; bSamples = samples; bTier = cur;
  }

  // ---------- one frame ----------
  const v3 = new THREE.Vector3(), sunUv = new THREE.Vector2(0.5, 0.5);
  const tintS = new THREE.Vector3(), tintH = new THREE.Vector3();
  function pass(material, target) { quad.material = material; renderer.setRenderTarget(target); quad.render(renderer); }
  function gradeUniforms(u) {
    const m = mood.set ? mood : { lit, dark: lit, twi: 0, golden: 0, interior: 0 };
    const g = m.golden * (1 - m.interior), tw = m.twi * (1 - m.interior * 0.6), dk = m.dark * (1 - m.interior * 0.6);
    // split tone: opposing pairs, so greys stay near grey. Zero by day: the paint schedule keeps its hue
    tintS.set(-0.010 * g - 0.016 * tw - 0.014 * dk, 0.001 * g + 0.002 * dk, 0.016 * g + 0.030 * tw + 0.030 * dk);
    tintH.set(0.026 * g + 0.010 * tw + 0.020 * dk + 0.006 * m.interior, 0.006 * g - 0.002 * tw + 0.005 * dk + 0.001 * m.interior, -0.028 * g + 0.006 * tw - 0.022 * dk - 0.006 * m.interior);
    u.uShadowTint.value.copy(tintS); u.uHighTint.value.copy(tintH);
    u.uContrast.value = P.contrast + 0.05 * dk + 0.03 * g;
    u.uSat.value = P.sat + 0.05 * g + 0.07 * dk + 0.03 * tw;
    u.uVig.value = P.vig + 0.07 * dk + 0.03 * g;
    u.uGrain.value = P.grain * (1 + 0.5 * dk);
    u.uSeed.value = frame % 64;
    u.uAspect.value = bw / bh;
  }
  function draw() {
    ensure();
    const rt0 = renderer.getRenderTarget(), auto = renderer.autoClear;
    const exposure = renderer.toneMappingExposure, m = mood.set ? mood : { lit, dark: lit, twi: 0, golden: 0, interior: 0 };
    frame++;
    renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
    const comp = cur === 'low' ? M.compLow : M.comp, cu = comp.uniforms, lite = cur === 'low' || cur === 'off';
    cu.tScene.value = sceneRT.texture; cu.tDepth.value = sceneRT.depthTexture;
    cu.uNearFar.value.set(camera.near, camera.far); cu.uExposure.value = cu.toneMappingExposure.value = exposure; cu.uTone.value = renderer.toneMapping; cu.uDebug.value = P.debug | 0; cu.uAspect.value = bw / bh;

    // contact shading (top tier)
    const aoFar = range > 0 ? 1 - sstep(110, 150, range) : 1;   // it fades out by 150 m in the composite: beyond that the pass is not run
    const aoOn = cur === 'high' && gtao && P.ao * aoK * aoFar > 0.01;
    if (aoOn) {
      const gu = gtao.gtaoMaterial.uniforms;
      gu.radius.value = P.aoRadius; gu.thickness.value = P.aoThickness; gu.distanceExponent.value = P.aoExp; gu.scale.value = P.aoScale;
      gtao.render(renderer, null, null);
      cu.tAO.value = gtao.pdRenderTarget.texture;
    } else cu.tAO.value = white;
    cu.uAO.value = aoOn ? P.ao * aoK * aoFar : 0;

    // bloom: phones pay for it only after dark
    const bloomOn = cur !== 'off' && (cur !== 'low' || lit > 0.05);
    if (bloomOn) {
      const du = M.down.uniforms, n = downs.length;
      du.uExposure.value = exposure; du.uThreshold.value = P.bloomThreshold; du.uKnee.value = P.bloomKnee; du.uFloor.value = P.bloomFloor;
      let src = sceneRT, wsum = 0;
      for (let i = 0; i < n; i++) { du.tDiffuse.value = src.texture; du.uTexel.value.set(1 / src.width, 1 / src.height); du.uFirst.value = i === 0 ? 1 : 0; pass(M.down, downs[i]); src = downs[i]; wsum += BLOOM_W[i]; }
      const uu = M.up.uniforms; let top = downs[n - 1];
      for (let i = n - 2; i >= 0; i--) {
        uu.tDiffuse.value = top.texture; uu.uTexel.value.set(1 / top.width, 1 / top.height); uu.tAdd.value = downs[i].texture;
        uu.uWeight.value = BLOOM_W[i]; uu.uSpread.value = top === downs[n - 1] ? BLOOM_W[n - 1] : 1;
        pass(M.up, ups[i]); top = ups[i];
      }
      cu.tBloom.value = top.texture;
      cu.uBloom.value = lerp(P.bloom, P.bloomNight, sat(Math.max(lit, m.dark))) / wsum;
    } else { cu.tBloom.value = black; cu.uBloom.value = 0; }

    // sun shafts: only with the sun in front of the camera and near the frame
    let shaft = 0;
    if (!lite && sun.strength > 0.01 && camera.isPerspectiveCamera) {
      v3.copy(sun.dir).transformDirection(camera.matrixWorldInverse);
      if (v3.z < -0.04) {
        const e = camera.projectionMatrix.elements, nx = v3.x * e[0] / -v3.z, ny = v3.y * e[5] / -v3.z;
        sunUv.set(nx * 0.5 + 0.5, ny * 0.5 + 0.5);
        shaft = P.shaft * sun.strength * sstep(0.04, 0.3, -v3.z) * (1 - sstep(1.0, 2.4, Math.max(Math.abs(nx), Math.abs(ny)))) * (1 + 0.4 * m.golden) * (1 - 0.7 * m.interior);
      }
    }
    if (shaft > 0.004) {
      const su = M.shaft.uniforms;
      su.uSun.value.copy(sunUv); su.uAspect.value = bw / bh; su.uExposure.value = exposure; su.uLength.value = P.shaftLength;
      su.tScene.value = sceneRT.texture; su.tDepth.value = sceneRT.depthTexture; su.uFirst.value = 1; pass(M.shaft, shaftA);
      su.tScene.value = shaftA.texture; su.uFirst.value = 0; su.uLength.value = P.shaftLength / 14; pass(M.shaft, shaftB);
      cu.tShaft.value = shaftB.texture; cu.uSunCol.value.copy(sun.color); cu.uSun.value.copy(sunUv);
    } else cu.tShaft.value = black;
    cu.uShaft.value = shaft > 0.004 ? shaft : 0;

    // depth of field: only while a focus distance is set
    const dofOn = !lite && focus != null && camera.isPerspectiveCamera;
    if (dofOn) {
      if (!dofRT) dofRT = new THREE.WebGLRenderTarget(Math.max(1, bw >> 1), Math.max(1, bh >> 1), half);
      const fu = M.dof.uniforms;
      fu.tScene.value = sceneRT.texture; fu.tDepth.value = sceneRT.depthTexture; fu.uTexel.value.set(1 / bw, 1 / bh);
      fu.uNearFar.value.set(camera.near, camera.far); fu.uFocus.value = focus; fu.uDofK.value = P.dofK; fu.uMaxR.value = P.dofMaxR * bh / 900;
      pass(M.dof, dofRT);
      cu.tDof.value = dofRT.texture; cu.uFocus.value = focus; cu.uDofK.value = P.dofK;
    } else cu.tDof.value = black;
    cu.uDof.value = dofOn ? 1 : 0;

    if (cur === 'off') pass(comp, rt0); else if (cur === 'low') { gradeUniforms(cu); pass(comp, rt0); } else {
      pass(comp, ldrRT);
      const fu = M.finish.uniforms;
      fu.tDiffuse.value = ldrRT.texture; fu.uTexel.value.set(1 / bw, 1 / bh); fu.uSharp.value = P.sharp; fu.uCA.value = P.ca;
      gradeUniforms(fu);
      pass(M.finish, rt0);
    }
    renderer.setRenderTarget(rt0); renderer.autoClear = auto;
  }

  // frame pacing: when the stage is rendering every frame (orbiting, time-lapse), watch the cadence
  let last = 0; const dts = [];
  // the display's own interval: frames between which this stage drew nothing
  let base = 0, baseAt = 0, probing = false, drawn = 0;
  function probe() {
    if (probing || !alive || typeof requestAnimationFrame !== 'function') return;
    probing = true; const ok = []; let n = 0, t0 = 0, d0 = drawn;
    const f = (t) => {
      if (!alive) return;
      if (n++ > 0 && drawn === d0 && t - t0 < 120) ok.push(t - t0);
      t0 = t; d0 = drawn;
      if (ok.length < 12 && n < 90) { requestAnimationFrame(f); return; }
      probing = false;
      if (ok.length >= 6) { ok.sort((p, q) => p - q); base = ok[ok.length >> 1]; baseAt = performance.now(); }
    };
    requestAnimationFrame(f);
  }
  if (cur !== 'off') setTimeout(probe, 1200);
  // what a frame costs: the time the graphics card spent on it (where the browser tells) and the time spent here
  const gl = renderer.getContext(), tq = (() => { try { return gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch (e) { return null; } })();
  let query = null, measuring = false, gpuMs = null, gpuN = 0, cpuMs = 0, wantCost = 0;
  function costBegin() {
    if (query) {
      // (the result of an earlier frame)
      try {
        if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
          const bad = gl.getParameter(tq.GPU_DISJOINT_EXT), ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
          gl.deleteQuery(query); query = null;
          if (!bad && ms > 0) { gpuMs = gpuN ? gpuMs * 0.6 + ms * 0.4 : ms; gpuN++; }
        }
      } catch (e) { query = null; }
    }
    if (tq && wantCost > 0 && !query) { try { query = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, query); measuring = true; wantCost--; } catch (e) { query = null; measuring = false; } }
    return performance.now();
  }
  function costEnd(t0) {
    if (measuring) { try { gl.endQuery(tq.TIME_ELAPSED_EXT); } catch (e) { /* lost context */ } measuring = false; }
    const c = Math.min(performance.now() - t0, 60); cpuMs = cpuMs ? cpuMs * 0.7 + c * 0.3 : c;   // (one long frame, a compile, is not the going rate)
  }
  let slowRuns = 0;
  function pace() {
    const now = performance.now(), dt = now - last; last = now;
    if (dt > 120) { dts.length = 0; return; }   // not consecutive frames
    dts.push(dt);
    if (dts.length < 45) return;
    const sorted = [...dts].sort((a, b) => a - b), med = sorted[sorted.length >> 1]; dts.length = 0;
    // ms: phones may run at 30 fps, desktops should hold more; and never faster than about every other frame of the display
    const limit = Math.max(cur === 'low' || cur === 'off' ? 45 : 30, base * 1.6);
    if (!(med > limit) || cur === 'off') { slowRuns = 0; return; }
    slowRuns++;
    // slow by the clock. Is it the display? Ask what the frames cost (two more windows at most), and look at the display again
    if (now - baseAt > 8000) probe();
    if (tq && slowRuns <= 2 && gpuN < 6) { wantCost = 12; if (slowRuns === 1) { gpuN = 0; gpuMs = null; } return; }
    // (the card and this thread work side by side, so the longer of the two is the frame's cost) cheap enough to
    // have fitted in one display interval fewer: something else holds the cadence, and a lighter tier would not help
    if (tq && gpuMs != null && Math.max(gpuMs, cpuMs) * 1.1 < (base > 0 ? med - base : med * 0.5)) { slowRuns = 0; gpuN = 0; return; }
    slowRuns = 0; gpuN = 0;
    // too slow: a tier down. The contact shading of the top tier is faded out first, so it does not blink off mid-move
    if (cur === 'high' && gtao) easing = true; else stepDown();
  }
  let easing = false;
  function stepDown() {
    easing = false; if (cur === 'off') return;
    cur = TIERS[TIERS.indexOf(cur) - 1];
    onTier?.(cur);
  }
  function ease() { if (!gtao) { easing = false; return; } aoK = Math.max(0, aoK - 0.035); if (aoK <= 0) stepDown(); }

  const api = {
    get tier() { return cur; },
    /** true while the scene is drawn straight to the screen (a stage made on 'off' that has stayed there) */
    get direct() { return direct; },
    setTier(t) { if (TIERS.includes(t) && t !== cur) { easing = false; cur = t; aoK = 1; direct = false; slowRuns = 0; onTier?.(cur); } },
    /** metres from the eye to the nearest thing that matters (the building, the ground), or 0 for unknown */
    setRange(d) { range = d > 0 && Number.isFinite(d) ? d : 0; },
    /** what the pacing knows (for tests): display interval, last frame costs */
    get pacing() { return { base, gpuMs, cpuMs, timer: !!tq }; },
    setLit(v) { lit = v; },
    /** sun for the shafts: unit vector towards it (world), strength 0..1 (0 when it is down), its colour */
    setSun(dir, strength = 1, color = null) { if (dir) sun.dir.copy(dir).normalize(); sun.strength = sat(strength || 0); if (color) sun.color.copy(color); },
    /** mood of the grade, each 0..1 */
    setMood(m) { if (!m) { mood.set = false; return; } for (const k of ['lit', 'dark', 'twi', 'golden', 'interior']) if (m[k] != null) mood[k] = sat(+m[k] || 0); mood.set = true; },
    /** focus distance in metres for the depth of field, or null for none */
    setFocus(d) { focus = d != null && d > 0 && Number.isFinite(d) ? Math.max(0.3, d) : null; },
    /** buffers follow the renderer's drawing buffer (so a capture at another pixel ratio is finished at that size); nothing to do here */
    setSize() {},
    render() { drawn++; if (easing) ease(); else pace(); const t0 = costBegin(); if (!direct) draw(); else renderer.render(scene, camera); costEnd(t0); },
    dispose() { alive = false; if (query) { try { gl.deleteQuery(query); } catch (e) { /* gone */ } query = null; } freeBuffers(); gtao?.dispose(); gtao = null; quad.dispose(); for (const m of Object.values(M)) m.dispose(); black.dispose(); white.dispose(); },
    params: P,
  };
  if (typeof window !== 'undefined' && window.__hook) window.__post = api;
  return api;
}
