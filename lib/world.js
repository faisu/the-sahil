// The showroom's indicative surroundings for the real look (lib/atmosphere.js calls createWorld): one procedural
// ground (worn asphalt, pavers, concrete lanes, packed earth, patchy grass, a far city fabric), a Mumbai-suburb
// neighbourhood of plastered blocks and tiled houses in walled lots, trees made of leaf cards, palms, shrubs and
// grass, street lamps, utility poles with wires, a bus shelter and a far skyline. Nothing here comes from a site plan.
// Everything is instanced: a few draw calls for thousands of parts. All of it lies outside the plot.
//   frame      local x runs along the road, local +z points from the plot to the road (project.road.side)
//   fading     each lot's building and each tree is a unit with a box; update() dithers out the units that stand
//              between the camera and the building (per-instance aFade), context (0..1) dithers out everything
//   night      lamp light comes from a small map (irradiance on the ground and its horizontal direction), read by
//              the ground, the walls and the leaves, so the pools fall on whatever is there; four lamps round the
//              plot are real lights (set by the atmosphere's time of day)
import * as THREE from 'three';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
const fr = (v) => v - Math.floor(v);

const GLSL_H = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

// ---------- textures made here ----------
// four channels of tileable value noise at different scales: every procedural surface reads this (mip-mapped, so
// detail fades with distance instead of shimmering)
function noiseTex() {
  const N = 256, data = new Uint8Array(N * N * 4), r = rng(4711);
  const layer = (cells, oct) => {
    const out = new Float32Array(N * N); let amp = 1, sum = 0;
    for (let o = 0; o < oct; o++) {
      const c = cells << o, lat = new Float32Array(c * c); for (let i = 0; i < c * c; i++) lat[i] = r();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = (x / N) * c, fy = (y / N) * c, ix = Math.floor(fx), iy = Math.floor(fy);
        let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const a = lat[(iy % c) * c + (ix % c)], b = lat[(iy % c) * c + ((ix + 1) % c)], d = lat[((iy + 1) % c) * c + (ix % c)], e = lat[((iy + 1) % c) * c + ((ix + 1) % c)];
        out[y * N + x] += amp * (a + (b - a) * tx + (d - a) * ty + (a - b - d + e) * tx * ty);
      }
      sum += amp; amp *= 0.5;
    }
    for (let i = 0; i < N * N; i++) out[i] /= sum;
    return out;
  };
  const L = [layer(8, 4), layer(16, 3), layer(64, 2), layer(32, 2)];
  for (let i = 0; i < N * N; i++) for (let k = 0; k < 4; k++) data[i * 4 + k] = Math.round(clamp01((L[k][i] - 0.5) * 1.7 + 0.5) * 255);
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// leaf atlas, 2 x 2: broad-leaf spray, fine compound-leaf spray, palm frond, grass tuft. Near-neutral tones: the
// instance colour gives the green (or the pink of a bougainvillea).
function leafAtlas(size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), S = size / 2, r = rng(909), k = S / 256;
  const tone = (l, a = 1) => `hsla(${70 + r() * 30},${14 + r() * 14}%,${l}%,${a})`;
  const leaf = (x, y, len, wid, ang, l) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = tone(l); g.beginPath(); g.moveTo(-len / 2, 0); g.quadraticCurveTo(-len * 0.1, -wid, len / 2, 0); g.quadraticCurveTo(-len * 0.1, wid, -len / 2, 0); g.fill();
    g.strokeStyle = tone(l + 12, 0.7); g.lineWidth = Math.max(1, k); g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke();
    g.restore();
  };
  // 0: broad leaves, dense in the middle
  for (let i = 0; i < 110; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 104 * k, l = 34 + (i / 110) * 44 + r() * 8;
    leaf(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, (26 + r() * 18) * k, (7 + r() * 5) * k, a + (r() - 0.5) * 1.6, l);
  }
  // 1: twigs of small paired leaflets
  g.save(); g.translate(S, 0);
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.283, d0 = r() * 30 * k, len = (60 + r() * 50) * k, l = 36 + (i / 26) * 38;
    const x0 = S / 2 + Math.cos(a) * d0, y0 = S / 2 + Math.sin(a) * d0, bend = (r() - 0.5) * 0.5;
    g.strokeStyle = tone(30); g.lineWidth = 1.4 * k;
    for (let s = 0; s < len; s += 5.5 * k) {
      const aa = a + bend * (s / len), x = x0 + Math.cos(aa) * s, y = y0 + Math.sin(aa) * s;
      if (Math.hypot(x - S / 2, y - S / 2) > 120 * k) break;
      for (const sd of [-1, 1]) leaf(x + Math.cos(aa + sd * 1.3) * 5 * k, y + Math.sin(aa + sd * 1.3) * 5 * k, 11 * k, 3.4 * k, aa + sd * 1.05, l + r() * 10);
    }
  }
  g.restore();
  // 2: palm frond, rib along x
  g.save(); g.translate(0, S);
  g.strokeStyle = tone(48); g.lineWidth = 3.2 * k; g.beginPath(); g.moveTo(4 * k, S / 2); g.lineTo(S - 6 * k, S / 2); g.stroke();
  for (let i = 0; i < 64; i++) {
    const t = i / 63, x = (10 + t * 236) * k, len = (26 + 92 * Math.pow(Math.sin(Math.PI * (0.1 + 0.86 * t)), 0.8)) * k;
    for (const sd of [-1, 1]) {
      const a = sd * (1.05 - t * 0.45) + (r() - 0.5) * 0.12, ex = x + Math.cos(a) * len, ey = S / 2 + Math.sin(a) * len;
      g.fillStyle = tone(38 + r() * 26); g.beginPath(); g.moveTo(x - 2.6 * k, S / 2); g.lineTo(x + 2.6 * k, S / 2); g.lineTo(Math.min(ex, S - 3), Math.max(4, Math.min(S - 4, ey))); g.fill();
    }
  }
  g.restore();
  // 3: grass tuft, growing from the bottom edge
  g.save(); g.translate(S, S);
  for (let i = 0; i < 70; i++) {
    const x = (40 + r() * 176) * k, h = (90 + r() * 140) * k, lean = (r() - 0.5) * 90 * k, w = (2.2 + r() * 2.2) * k;
    g.fillStyle = tone(44 + r() * 32); g.beginPath(); g.moveTo(x - w, S); g.quadraticCurveTo(x + lean * 0.3, S - h * 0.6, x + lean, S - h); g.quadraticCurveTo(x + lean * 0.4, S - h * 0.5, x + w, S); g.fill();
  }
  g.restore();
  const img = g.getImageData(0, 0, size, size), d = new Uint8Array(img.data.buffer);
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 142; d[i + 1] = 150; d[i + 2] = 112; }   // no dark fringe in the small mips
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// ---------- small geometry kit ----------
const buf = () => ({ pos: [], nor: [], uv: [], col: [], idx: [] });
function toGeo(b, withCol) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); if (withCol) g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(b.idx); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
// tapered tube from p to q
function tube(b, p, q, r0, r1, sides = 6) {
  const dir = _a.copy(q).sub(p).normalize(), x = _b.set(1, 0, 0); if (Math.abs(dir.x) > 0.9) x.set(0, 0, 1);
  const u = _c.crossVectors(dir, x).normalize(), v = _d.crossVectors(dir, u), base = b.pos.length / 3;
  for (let i = 0; i <= sides; i++) {
    const a = (i / sides) * Math.PI * 2, cx = Math.cos(a), sx = Math.sin(a), nx = u.x * cx + v.x * sx, ny = u.y * cx + v.y * sx, nz = u.z * cx + v.z * sx;
    b.pos.push(p.x + nx * r0, p.y + ny * r0, p.z + nz * r0, q.x + nx * r1, q.y + ny * r1, q.z + nz * r1);
    b.nor.push(nx, ny, nz, nx, ny, nz); b.uv.push(i / sides, 0, i / sides, 1); b.col.push(1, 1, 1, 1, 1, 1);
    if (i < sides) { const k = base + i * 2; b.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
}
// one leaf card: centre, half-axes, atlas cell, shade, normal
function card(b, c, rx, up, cell, ao, n) {
  const base = b.pos.length / 3, u0 = (cell % 2) * 0.5 + 0.004, v0 = Math.floor(cell / 2) * 0.5 + 0.004, w = 0.492;
  b.pos.push(c.x - rx.x - up.x, c.y - rx.y - up.y, c.z - rx.z - up.z, c.x + rx.x - up.x, c.y + rx.y - up.y, c.z + rx.z - up.z, c.x + rx.x + up.x, c.y + rx.y + up.y, c.z + rx.z + up.z, c.x - rx.x + up.x, c.y - rx.y + up.y, c.z - rx.z + up.z);
  b.uv.push(u0, v0 + w, u0 + w, v0 + w, u0 + w, v0, u0, v0);
  for (let i = 0; i < 4; i++) { b.nor.push(n.x, n.y, n.z); b.col.push(ao, ao, ao); }
  b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function randUnit(r) { const z = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - z * z); return V3(Math.cos(a) * s, z, Math.sin(a) * s); }

// a broad-leaved tree: a trunk that forks twice, sprays of leaf cards at the forks and tips
function makeTree(seed, o) {
  const r = rng(seed), wood = buf(), leaf = buf(), tips = [];
  const grow = (p, dir, len, rad, depth) => {
    const q = p.clone().addScaledVector(dir, len);
    tube(wood, p, q, rad, rad * 0.66, depth === o.depth ? 7 : 5);
    if (depth < o.depth) tips.push([q, depth === 0 ? 1 : 0.7]);
    if (depth === 0) return;
    const n = depth === o.depth ? o.main : 2 + (r() < 0.45 ? 1 : 0), a0 = r() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * 6.283 + (r() - 0.5) * 0.9, tilt = o.tilt * (0.65 + r() * 0.6);
      const side = V3(Math.cos(a), 0, Math.sin(a)), d2 = dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)); d2.y += o.lift; d2.normalize();
      grow(q, d2, len * (0.6 + r() * 0.22), rad * 0.62, depth - 1);
    }
  };
  grow(V3(0, 0, 0), V3((r() - 0.5) * 0.14, 1, (r() - 0.5) * 0.14).normalize(), o.h, o.rad, o.depth);
  const cen = V3(0, 0, 0); for (const [t] of tips) cen.add(t); cen.multiplyScalar(1 / tips.length);
  let R = 0; for (const [t] of tips) R = Math.max(R, t.distanceTo(cen)); R += o.clump;
  for (const [t, k] of tips) {
    const n = Math.round(o.cards * k);
    for (let i = 0; i < n; i++) {
      const c = t.clone().addScaledVector(randUnit(r), o.clump * Math.cbrt(r())); c.y += o.clump * 0.15;
      const rx = randUnit(r), up = randUnit(r).cross(rx).normalize(), s = o.card * (0.75 + r() * 0.5) * 0.5;
      const out = c.clone().sub(cen), dn = out.length() / R; out.normalize(); out.y += 0.35; out.normalize();
      const ao = lerp(0.42, 1, clamp01(dn * 1.1)) * lerp(0.78, 1, clamp01((c.y - cen.y) / R + 0.6));
      card(leaf, c, rx.multiplyScalar(s), up.multiplyScalar(s), o.cell, ao, out);
    }
  }
  return { wood: toGeo(wood), leaf: toGeo(leaf, true), R, top: cen.y + R };
}
// a coconut palm: a leaning trunk, a crown of arched fronds
function makePalm(seed, h) {
  const r = rng(seed), wood = buf(), leaf = buf(), lean = 0.9 + r() * 1.2, la = r() * 6.283;
  const at = (t) => V3(Math.cos(la) * lean * t * t, h * t, Math.sin(la) * lean * t * t);
  for (let i = 0; i < 7; i++) tube(wood, at(i / 7), at((i + 1) / 7), lerp(0.19, 0.115, i / 7) * (i === 0 ? 1.25 : 1), lerp(0.19, 0.115, (i + 1) / 7), 7);
  const top = at(1), u0 = 0.004, v0 = 0.504, w = 0.492;
  for (let f = 0; f < 17; f++) {
    const az = f * 2.399 + r() * 0.3, el = lerp(1.05, -0.5, Math.pow(f / 16, 0.8)) + (r() - 0.5) * 0.15, L = 3.1 + r() * 0.9, segs = 5;
    const dir = V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), p = top.clone(), side = V3(-Math.sin(az), 0, Math.cos(az)), base = leaf.pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, hw = 0.62 * (0.75 + 0.25 * Math.sin(Math.PI * t)), n = _a.crossVectors(side, dir).normalize();
      leaf.pos.push(p.x - side.x * hw, p.y - side.y * hw - 0.12, p.z - side.z * hw, p.x + side.x * hw, p.y + side.y * hw - 0.12, p.z + side.z * hw);
      leaf.uv.push(u0 + w * t, v0, u0 + w * t, v0 + w); leaf.nor.push(n.x, Math.abs(n.y) + 0.3, n.z, n.x, Math.abs(n.y) + 0.3, n.z);
      const ao = lerp(0.7, 1, t); leaf.col.push(ao, ao, ao, ao, ao, ao);
      if (s < segs) { const k = base + s * 2; leaf.idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      p.addScaledVector(dir, L / segs); dir.y -= 0.2 + 0.1 * s; dir.normalize();
    }
  }
  return { wood: toGeo(wood), leaf: toGeo(leaf, true), R: 3.4, top: h + 1.5 };
}
// an ashoka (mast tree): a straight stem in a narrow drooping column of leaves
function makeMast(seed, h) {
  const r = rng(seed), wood = buf(), leaf = buf();
  tube(wood, V3(0, 0, 0), V3(0, h, 0), 0.11, 0.04, 5);
  for (let i = 0; i < 84; i++) {
    const t = Math.pow(r(), 0.8), y = 1.3 + t * (h - 0.9), rad = lerp(1.05, 0.25, t) * (0.5 + r() * 0.5), a = r() * 6.283;
    const out = V3(Math.cos(a), 0, Math.sin(a)), c = V3(out.x * rad, y, out.z * rad), s = 0.62 + r() * 0.3;
    const rx = V3(-out.z, 0, out.x).multiplyScalar(s), up = V3(out.x * -0.45, 0.9, out.z * -0.45).multiplyScalar(s);
    card(leaf, c, rx, up, 0, lerp(0.5, 1, clamp01(rad / 0.8)), V3(out.x, 0.45, out.z).normalize());
  }
  return { wood: toGeo(wood), leaf: toGeo(leaf, true), R: 1.3, top: h + 0.6 };
}
function makeShrub(seed) {
  const r = rng(seed), leaf = buf();
  for (let i = 0; i < 9; i++) {
    const out = randUnit(r); out.y = Math.abs(out.y) * 0.7; const c = V3(out.x * 0.5, 0.25 + out.y * 0.7, out.z * 0.5), s = 0.42 + r() * 0.2;
    const rx = randUnit(r), up = randUnit(r).cross(rx).normalize();
    card(leaf, c, rx.multiplyScalar(s), up.multiplyScalar(s), i % 3 === 0 ? 1 : 0, lerp(0.6, 1, out.y + 0.3), V3(out.x, out.y + 0.6, out.z).normalize());
  }
  return toGeo(leaf, true);
}
function makeTuft() {
  const leaf = buf();
  for (const a of [0.2, 1.3, 2.4]) {
    card(leaf, V3(0, 0.26, 0), V3(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34), V3(0, 0.26, 0), 3, 1, V3(0, 1, 0));
    for (let i = leaf.col.length - 12; i < leaf.col.length - 6; i++) leaf.col[i] = 0.38;   // dark at the foot: it stands on the ground, not over it
  }
  return toGeo(leaf, true);
}
// gable roof, ridge along z, unit size (y from 0 to 1)
function prismGeo() {
  const g = new THREE.BufferGeometry(), p = [], n = [], k = Math.SQRT1_2 * 1.1, m = Math.hypot(k, 0.5);
  const quad = (a, b, c, d, nx, ny, nz) => { p.push(...a, ...b, ...c, ...a, ...c, ...d); for (let i = 0; i < 6; i++) n.push(nx, ny, nz); };
  quad([-0.5, 0, 0.5], [0, 1, 0.5], [0, 1, -0.5], [-0.5, 0, -0.5], -k / m, 0.5 / m, 0);
  quad([0.5, 0, -0.5], [0, 1, -0.5], [0, 1, 0.5], [0.5, 0, 0.5], k / m, 0.5 / m, 0);
  p.push(-0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5, 0, 1, -0.5); n.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

export function createWorld(ctx) {
  const { scene, renderer, project, center, H, shadows, narrow, dirty, ground, nb, tex } = ctx;
  const P = project.bounds.plot, B = project.bounds;
  const side = project.road?.side || '+z';
  const TH = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 }[side] ?? 0, cs = Math.round(Math.cos(TH)), sn = Math.round(Math.sin(TH));
  const pcx = (P.x[0] + P.x[1]) / 2, pcz = (P.z[0] + P.z[1]) / 2;
  const alongX = side === '+z' || side === '-z';
  const hx = (alongX ? P.x[1] - P.x[0] : P.z[1] - P.z[0]) / 2, hz = (alongX ? P.z[1] - P.z[0] : P.x[1] - P.x[0]) / 2;
  const W2 = (x, z) => [pcx + x * cs + z * sn, pcz - x * sn + z * cs];        // local -> world
  const L2 = (wx, wz) => [(wx - pcx) * cs - (wz - pcz) * sn, (wx - pcx) * sn + (wz - pcz) * cs];
  const GY = ground.position.y;                                               // ground level (the plot stands a step above it)
  const Q = narrow ? 0.5 : 1;                                                 // phones: fewer of everything
  const r = rng(20261);
  const root = new THREE.Group(); root.name = 'world'; scene.add(root);
  for (const m of nb.children) m.visible = false;                              // the plain look's boxes: this neighbourhood replaces them

  // ---------- layout (local metres) ----------
  const LANE = 4.4, XR = 172;
  const zK = hz + LANE + 0.2, RW = 7, zR1 = zK + RW, zM0 = zR1 + 2.4;          // kerb, far edge of the road, back of the far footpath
  const zb1 = -(hz + LANE + 30), zb0 = zb1 - 6;                               // the road behind the block
  const MX0 = -64, MX1 = 28, MD = 50;                                         // open ground across the road, opposite the plot
  const XS = [[-96, -90], [70, 76]];                                          // cross streets
  const roads = [[-420, zK, 420, zR1], [-XR, zb0, XR, zb1], [-XR, zM0 + MD, XR, zM0 + MD + 6], [XS[0][0], -190, XS[0][1], 190], [XS[1][0], -190, XS[1][1], 190]];
  const lanes = [[-XR, -hz - LANE, XR, -hz], [-XR, zb0 - 34, XR, zb0 - 30], [-XR, zb0 - 68, XR, zb0 - 64], [-XR, zM0 + 24, MX0, zM0 + 28], [MX1, zM0 + 24, XR, zM0 + 28], [-XR, zM0 + 86, XR, zM0 + 90]];
  const walk = [-hx - LANE, -hz - LANE, hx + LANE, zK];
  const lots = [];
  const row = (z0, z1, front, extra = []) => {
    const holes = [...XS, ...extra].sort((a, b) => a[0] - b[0]); let x = -XR;
    for (const [h0, h1] of [...holes, [XR, XR]]) {
      while (h0 - x > 10) { let w = 15 + r() * 12; if (h0 - x - w < 11) w = h0 - x; lots.push({ x0: x, x1: x + w, z0, z1, front }); x += w; }
      x = Math.max(x, h1);
    }
  };
  row(-hz, hz + 2.0, 1, [[-hx - LANE, hx + LANE]]);
  row(zb1, -hz - LANE, -1); row(zb0 - 30, zb0, 1); row(zb0 - 64, zb0 - 34, -1); row(zb0 - 98, zb0 - 68, 1);
  row(zM0, zM0 + 24, -1, [[MX0, MX1]]); row(zM0 + 28, zM0 + MD, 1, [[MX0, MX1]]);
  row(zM0 + MD + 6, zM0 + 86, -1); row(zM0 + 90, zM0 + 120, 1);
  const gateHot = (() => { let g = null; const seek = (o, d) => { if (!o || typeof o !== 'object' || d > 4 || g) return; if (o.id === 'gate' && Array.isArray(o.at)) { g = o.at; return; } for (const k in o) seek(o[k], d + 1); }; seek(project, 0); return g; })();
  const gateX = gateHot ? L2(gateHot[0], gateHot[1])[0] : 0;

  // ---------- shared uniforms ----------
  const nz = noiseTex();
  const LSPAN = 384, LRES = narrow ? 192 : 320;
  const U = {
    uCtx: { value: 1 }, uLit: { value: 0 }, uNz: { value: nz }, uLamp: { value: null }, uLampF: { value: new THREE.Vector3(pcx, pcz, 1 / LSPAN) },
    uLampCol: { value: new THREE.Color(1, 0.886, 0.74).multiplyScalar(2.3 * 26 / Math.PI) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(0, 0, 0) },
    uPav: { value: tex('square_concrete_pavers', 'diff') }, uPavN: { value: tex('square_concrete_pavers', 'nor') },
  };
  const VERT_FADE = 'vFade = aFade * uCtx; if (vFade < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';
  const FRAG_FADE = 'if (vFade < 0.996) { float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (dn >= vFade) discard; }';
  const depthPatch = (m) => { m.onBeforeCompile = (sh) => { sh.uniforms.uCtx = U.uCtx; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade; uniform float uCtx;').replace('#include <project_vertex>', '#include <project_vertex>\nif (aFade * uCtx < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);'); }; m.customProgramCacheKey = () => 'world-depth'; return m; };
  const depthFade = depthPatch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));

  // ---------- the material of everything built (boxes, cylinders, gables), by kind ----------
  // 0 block with windows · 1 plaster trim · 2 compound wall · 3 kerb stones · 4 raised footpath · 5 painted metal ·
  // 6 roof tiles · 7 concrete
  const builtMat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  builtMat.onBeforeCompile = (sh) => {
    for (const k of ['uCtx', 'uLit', 'uNz', 'uLamp', 'uLampF', 'uLampCol', 'uPav']) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aFade; attribute vec3 aK; uniform float uCtx;
varying float vFade; varying vec3 vBx; varying vec3 vSc; varying vec3 vNl; varying vec3 vK; varying vec3 vWp; varying vec3 vVl; varying vec3 vNw;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
${VERT_FADE}
vec3 wSc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vBx = position * wSc; vSc = wSc; vNl = normal; vK = aK;
vec4 wWp = modelMatrix * instanceMatrix * vec4(position, 1.0); vWp = wWp.xyz;
vec3 wD = wWp.xyz - cameraPosition;
vVl = vec3(dot(wD, instanceMatrix[0].xyz) / wSc.x, dot(wD, instanceMatrix[1].xyz) / wSc.y, dot(wD, instanceMatrix[2].xyz) / wSc.z);
vNw = normalize(mat3(instanceMatrix) * (normal / (wSc * wSc)));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uLit; uniform sampler2D uNz; uniform sampler2D uLamp; uniform sampler2D uPav; uniform vec3 uLampF; uniform vec3 uLampCol;
varying float vFade; varying vec3 vBx; varying vec3 vSc; varying vec3 vNl; varying vec3 vK; varying vec3 vWp; varying vec3 vVl; varying vec3 vNw;
${GLSL_H}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_FADE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float wRough = 0.92, wMetal = 0.0; vec3 wEmis = vec3(0.0);
{
  float k = vK.x, rnd = vK.y;
  vec3 an = abs(vNl);
  float top = vSc.y * 0.5 - vBx.y, v = vBx.y + vSc.y * 0.5;
  bool xf = an.x > an.z;
  float L = xf ? vSc.z : vSc.x, u = (xf ? vBx.z : vBx.x) + L * 0.5;
  float wall = step(an.y, 0.5);
  vec4 n1 = texture2D(uNz, vec2(u + rnd * 37.0, v + rnd * 11.0) * 0.045 + vWp.xz * 0.004);
  vec4 n2 = texture2D(uNz, vec2(u * 0.33 + rnd * 5.0, v * 0.035));
  vec4 nr = texture2D(uNz, vWp.xz * 0.07);
  float age = 0.3 + 0.7 * fract(rnd * 7.31);
  vec3 col = diffuseColor.rgb * (0.88 + 0.24 * n1.r);
  float aw = max(max(fwidth(u), fwidth(v)), 1e-4);
  if (k < 2.5) {
    // plaster: rain streaks from the top edge, damp and splash at the foot
    float streak = smoothstep(0.45, 0.85, n2.g) * exp(-top * (k < 0.5 ? 0.45 : 1.4));
    float foot = 1.0 - smoothstep(0.0, 1.0, v + (n1.g - 0.5) * 0.9);
    // fine grain and trowel marks: a wall a few metres away is not a flat colour (the mip levels take it away with distance)
    col *= (0.93 + 0.14 * texture2D(uNz, vec2(u, v) * 1.3 + rnd).b) * (0.96 + 0.08 * texture2D(uNz, vec2(u, v) * 0.23 + rnd * 3.0).a);
    col *= 1.0 - wall * age * 0.32 * streak;
    col = mix(col, col * vec3(0.5, 0.47, 0.4), wall * foot * age * (k > 1.5 ? 0.75 : 0.5));
    if (k > 1.5 && top < 0.09) col = mix(col, vec3(0.5, 0.49, 0.46) * (0.8 + 0.3 * n1.b), 0.7);
    // the tops of sun shades, bands and slabs gather dust: in a low sun they are not rows of white lights along a wall
    if (k > 0.5 && k < 1.5 && vNl.y > 0.5 && vSc.y < 0.3) col *= vec3(0.5, 0.48, 0.44) * (0.8 + 0.4 * nr.g);
  }
  if (k < 0.5) {
    if (wall > 0.5) {
      // windows set back in the wall: the pane is found where the eye ray meets a plane behind the opening
      float nbay = max(1.0, floor(L / 3.1 + 0.5)), bay = L / nbay;
      vec2 cell = vec2(floor(u / bay), floor(v / 3.0));
      vec2 f = vec2(u - (cell.x + 0.5) * bay, v - cell.y * 3.0);
      vec3 vd = normalize(vVl);
      float sN = xf ? sign(vNl.x) : sign(vNl.z);
      float vn = (xf ? vd.x : vd.z) * sN, vt = xf ? vd.z : vd.x;
      vec2 off = vec2(vt, vd.y) / max(-vn, 0.14) * 0.16;
      float hc = h21(cell + vec2(rnd * 91.7 + (xf ? 13.0 : 0.0), sN * 3.0 + rnd * 17.0));
      float stilt = step(0.62, fract(rnd * 3.7)) * step(cell.y, 0.5);
      vec2 wc = mix(vec2(0.0, 1.6), vec2(0.0, 1.2), stilt), wh = mix(vec2(min(0.78, bay * 0.3), 0.68), vec2(bay * 0.4, 1.2), stilt);
      vec2 da = abs(f - wc) - wh, db = abs(f + off - wc) - wh;
      float open = 1.0 - smoothstep(-aw, aw, max(da.x, da.y));
      float pane = 1.0 - smoothstep(-aw, aw, max(db.x, db.y));
      vec2 g = (f + off - wc) / wh;
      float fine = 1.0 - smoothstep(0.03, 0.12, aw);
      float frame = max(smoothstep(0.86, 0.9, max(abs(g.x), abs(g.y))), 1.0 - smoothstep(0.035, 0.07, abs(g.x))) * fine * (1.0 - stilt);
      float lit = step(hc, 0.44) * uLit * (1.0 - stilt);
      float cover = step(0.4, fract(hc * 17.3)) * step(g.x, mix(-0.3, 0.7, fract(hc * 31.7))) * (1.0 - stilt);
      vec3 curtC = mix(vec3(0.5, 0.44, 0.36), vec3(0.5, 0.53, 0.58), fract(hc * 5.1));
      vec3 frameC = mix(vec3(0.42), vec3(0.13, 0.09, 0.07), step(0.5, fract(rnd * 5.3)));
      vec3 winC = mix(mix(vec3(0.3, 0.34, 0.38), curtC * 0.55, cover), frameC, frame) * (1.0 - 0.94 * stilt);
      vec3 warm = mix(vec3(1.0, 0.6, 0.27), vec3(0.72, 0.86, 1.0), step(0.8, fract(hc * 9.7)));
      wEmis += open * pane * (1.0 - frame) * lit * warm * (0.35 + 1.1 * fract(hc * 3.3)) * mix(1.0, 0.6, cover) * (1.0 - 0.3 * g.y);
      float below = step(abs(f.x), wh.x) * step(f.y, wc.y - wh.y) * smoothstep(1.1, 0.0, wc.y - wh.y - f.y) * smoothstep(0.35, 0.7, n2.r);
      col *= 1.0 - 0.3 * age * below * (1.0 - stilt);
      col = mix(col, mix(col * 0.42, winC, pane), open);
      float glassy = open * pane * (1.0 - frame) * (1.0 - cover) * (1.0 - stilt);
      wRough = mix(wRough, 0.1, glassy); wMetal = mix(0.0, 0.82, glassy);
    } else if (vNl.y > 0.5) {
      // flat roof: weathered waterproofing with darker patches and ponding stains
      col = vec3(0.36, 0.34, 0.31) * (0.8 + 0.4 * nr.g) * (0.88 + 0.24 * n1.r);
      col = mix(col, vec3(0.2, 0.2, 0.2), smoothstep(0.5, 0.85, n1.b + rnd * 0.2) * 0.45);
      col = mix(col, vec3(0.42, 0.37, 0.31), smoothstep(0.5, 0.85, n1.g) * 0.3);
    }
  } else if (k > 2.5 && k < 4.5) {
    // kerb stones painted in bands, worn; the raised footpath carries pavers on top
    float al = vSc.x > vSc.z ? vBx.x : vBx.z;
    float st = step(0.5, fract(al / 1.2));
    vec3 kc = rnd < 0.55 ? mix(vec3(0.035), vec3(0.72, 0.55, 0.05), st) : mix(vec3(0.035), vec3(0.62), st);
    if (rnd > 0.9) kc = vec3(0.36, 0.35, 0.33);
    kc = mix(kc, vec3(0.3, 0.28, 0.25), smoothstep(0.3, 0.75, n1.g + (nr.b - 0.5) * 0.6) * 0.8);
    kc *= 1.0 - 0.5 * (1.0 - smoothstep(0.012, 0.012 + aw, abs(fract(al / 0.6) - 0.5) * 0.6));
    col = kc * (0.85 + 0.3 * n1.r);
    if (k > 3.5 && vNl.y > 0.5 && min(vSc.x * 0.5 - abs(vBx.x), vSc.z * 0.5 - abs(vBx.z)) > 0.28) {
      col = vec3(0.4, 0.385, 0.36) * (dot(texture2D(uPav, vWp.xz / 1.6).rgb, vec3(1.6)) * 0.75 + 0.25) * (0.8 + 0.4 * nr.g);
      col = mix(col, col * vec3(0.8, 0.78, 0.74), smoothstep(0.4, 0.85, nr.r));
    }
    wRough = 0.9;
  } else if (k < 5.5) { wRough = 0.5; wMetal = 0.35; col = diffuseColor.rgb * (0.85 + 0.3 * n1.g); }
  else if (k < 6.5) {
    // roof tiles in courses
    float course = fract(vBx.y * 5.5 / max(vNl.y, 0.3) * 0.5);
    col = diffuseColor.rgb * (0.7 + 0.5 * nr.g) * (0.82 + 0.18 * smoothstep(0.0, 0.25, course));
    col = mix(col, col * vec3(0.62, 0.63, 0.56), smoothstep(0.4, 0.9, nr.r) * 0.6 * age);
    wRough = 0.85;
  } else { col = diffuseColor.rgb * (0.8 + 0.3 * n1.r) * (0.9 + 0.2 * nr.b); }
  vec4 lm = texture2D(uLamp, (vWp.xz - uLampF.xy) * uLampF.z + 0.5);
  float lampE = (an.y < 0.5 ? max(dot(normalize(vNw.xz + 1e-5), lm.gb), 0.0) + 0.12 * lm.r : lm.r * step(0.0, vNl.y)) * smoothstep(12.0, 3.0, vWp.y);
  wEmis += col * (1.0 - wMetal) * uLampCol * lampE * uLit;
  diffuseColor.rgb = col;
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = wRough;')
      // dusty plaster seen across its top towards a low sun does not mirror it: without this every ledge and floor
      // band on a shaded wall carried a broken line of sun-coloured sparks at golden hour
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (vK.x < 2.5 && vNl.y > 0.5) { material.specularF90 = 0.0; material.specularColor *= 0.5; }')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = wMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += wEmis;')
      // the far skyline sits deeper in the day's haze than its distance alone puts it: pale shapes, not toy blocks
      .replace('#include <fog_fragment>', '#include <fog_fragment>\n#if defined( USE_FOG ) && defined( FOG_EXP2 )\n\tif (vK.z > 0.5) gl_FragColor.rgb = mix(gl_FragColor.rgb, hzC, 0.5 * (1.0 - uLit));\n#endif');
  };
  builtMat.customProgramCacheKey = () => 'world-built2';

  // ---------- leaves and bark ----------
  const atlas = leafAtlas(narrow ? 512 : 1024);
  const leafMat = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.72, vertexColors: true, alphaToCoverage: true });
  leafMat.onBeforeCompile = (sh) => {
    for (const k of ['uCtx', 'uLit', 'uLamp', 'uLampF', 'uLampCol', 'uSunDir', 'uSunCol']) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade; uniform float uCtx; varying float vFade; varying vec3 vWp;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_FADE}\nvWp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade; varying vec3 vWp; uniform float uLit; uniform sampler2D uLamp; uniform vec3 uLampF; uniform vec3 uLampCol; uniform vec3 uSunDir; uniform vec3 uSunCol;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_FADE}`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')   // cards are lit as parts of one crown, whichever way they face
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // light coming through the leaves when the sun is behind them, and the street lamps after dark
  vec3 toEye = normalize(cameraPosition - vWp);
  float through = pow(max(dot(toEye, -uSunDir), 0.0), 2.0) * 0.5 + 0.12 * max(-dot(normalize((vec4(normal, 0.0) * viewMatrix).xyz), uSunDir), 0.0);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.15, 1.2, 0.55) * uSunCol * through * 0.3;
  vec4 lm = texture2D(uLamp, (vWp.xz - uLampF.xy) * uLampF.z + 0.5);
  totalEmissiveRadiance += diffuseColor.rgb * uLampCol * lm.r * 0.8 * smoothstep(14.0, 4.0, vWp.y) * uLit;
}`);
  };
  leafMat.customProgramCacheKey = () => 'world-leaf';
  const depthLeaf = depthPatch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.3, side: THREE.DoubleSide }));
  depthLeaf.customProgramCacheKey = () => 'world-depth-leaf';
  const barkMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  barkMat.onBeforeCompile = (sh) => {
    sh.uniforms.uCtx = U.uCtx; sh.uniforms.uNz = U.uNz;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade; uniform float uCtx; varying float vFade; varying vec3 vWp;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_FADE}\nvWp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade; varying vec3 vWp; uniform sampler2D uNz;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_FADE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.6 + 0.8 * texture2D(uNz, vec2(vWp.x + vWp.z, vWp.y * 0.25) * 0.9).g;');
  };
  barkMat.customProgramCacheKey = () => 'world-bark';

  // ---------- instancing ----------
  const units = [];                                                           // { box, fade, items: [[attribute, index]], cast }
  const newUnit = () => { const u = { box: new THREE.Box3(), fade: 1, items: [], cast: true }; units.push(u); return u; };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _bx = new THREE.Box3(), UPV = new THREE.Vector3(0, 1, 0);
  const batches = [];
  function batch(geo, mat, o = {}) {
    if (!geo.boundingBox) geo.computeBoundingBox();
    const mats = [], cols = [], ks = [], us = [];
    const bt = {
      add(m, col, kind = 1, rnd = 0, unit = null) {
        for (let i = 0; i < 16; i++) mats.push(m.elements[i]);
        cols.push(col.r, col.g, col.b); ks.push(kind, rnd, o.far ? 1 : 0); us.push(unit);
        if (unit) unit.box.union(_bx.copy(geo.boundingBox).applyMatrix4(m));
      },
      build() {
        const n = us.length; if (!n) return null;
        const g = geo.clone(), mesh = new THREE.InstancedMesh(g, mat, n);
        mesh.instanceMatrix.array.set(mats); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cols), 3);
        if (o.kinds !== false) g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(ks), 3));
        const fade = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1); fade.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFade', fade);
        us.forEach((u, i) => { if (u) u.items.push([fade, i]); });
        mesh.castShadow = shadows && o.cast !== false; mesh.receiveShadow = shadows && o.receive !== false;
        if (mesh.castShadow) mesh.customDepthMaterial = o.depth || depthFade;
        mesh.computeBoundingSphere(); root.add(mesh); bt.mesh = mesh; return mesh;
      },
    };
    batches.push(bt); return bt;
  }
  const boxGeo = new THREE.BoxGeometry(1, 1, 1), cylGeo = new THREE.CylinderGeometry(1, 1, 1, 10), gableGeo = prismGeo();
  const boxes = batch(boxGeo, builtMat), cyls = batch(cylGeo, builtMat), gables = batch(gableGeo, builtMat);
  const farBoxes = batch(boxGeo, builtMat, { cast: false, receive: false, far: true });
  const col = (hex) => new THREE.Color(hex);
  const tint = (c, k) => c.clone().multiplyScalar(k);
  // a box by its centre (local x, height above the ground, local z) and size; yaw about the vertical
  function box(x, y, z, sx, sy, sz, c, kind = 1, rnd = 0, unit = null, yaw = 0, bt = boxes) {
    const [wx, wz] = W2(x, z);
    _m.compose(_p.set(wx, GY + y, wz), _q.setFromEuler(_e.set(0, yaw + TH, 0)), _s.set(sx, sy, sz)); bt.add(_m, c, kind, rnd, unit);
  }
  function cyl(x, y, z, rad, h, c, kind = 7, unit = null) { const [wx, wz] = W2(x, z); _m.compose(_p.set(wx, GY + y, wz), _q.identity(), _s.set(rad, h, rad)); cyls.add(_m, c, kind, r(), unit); }
  function rod(a, b, rad, c, kind = 5) {   // a cylinder between two local points [x, y, z]
    const [ax, az] = W2(a[0], a[2]), [bx, bz] = W2(b[0], b[2]), p0 = _a.set(ax, GY + a[1], az), p1 = _b.set(bx, GY + b[1], bz), d = _c.copy(p1).sub(p0), len = d.length();
    _m.compose(_p.copy(p0).add(p1).multiplyScalar(0.5), _q.setFromUnitVectors(UPV, d.normalize()), _s.set(rad, len, rad)); cyls.add(_m, c, kind, r(), null);
  }

  // ---------- site map: what the ground is made of inside the lots (R paved, G grass, B tone) ----------
  const SITE = 400, SRES = narrow ? 512 : 1024;
  const siteCv = document.createElement('canvas'); siteCv.width = siteCv.height = SRES;
  const sg = siteCv.getContext('2d'); sg.fillStyle = 'rgb(0,96,128)'; sg.fillRect(0, 0, SRES, SRES);
  const spx = (v) => (v / SITE + 0.5) * SRES;
  const srect = (x0, z0, x1, z1, R, G, Bc) => { sg.fillStyle = `rgb(${R | 0},${G | 0},${Bc | 0})`; sg.fillRect(spx(x0), spx(z0), spx(x1) - spx(x0), spx(z1) - spx(z0)); };

  // ---------- trees ----------
  const KQ = narrow ? 0.6 : 1;
  const TREES = [
    makeTree(11, { h: 3.4, rad: 0.3, depth: 2, main: 4, tilt: 0.85, lift: 0.3, clump: 1.7, cards: Math.round(15 * KQ), card: 2.5, cell: 0 }),    // broad crown
    makeTree(23, { h: 4.3, rad: 0.26, depth: 2, main: 3, tilt: 0.6, lift: 0.45, clump: 1.5, cards: Math.round(14 * KQ), card: 2.3, cell: 0 }),   // taller, tighter
    makeTree(37, { h: 2.9, rad: 0.34, depth: 2, main: 5, tilt: 1.05, lift: 0.22, clump: 1.9, cards: Math.round(13 * KQ), card: 2.9, cell: 1 }),  // spreading, feathery (rain tree, gulmohar)
    makePalm(51, 8.6), makeMast(63, 8.2),
  ];
  const treeB = TREES.map((t) => ({ t, wood: batch(t.wood, barkMat, { kinds: false }), leaf: batch(t.leaf, leafMat, { kinds: false, depth: depthLeaf }) }));
  const GREENS = [0x5f8a3a, 0x4f7a34, 0x6c9440, 0x44702f, 0x7a9a48, 0x3f6a36].map(col);
  const treeAt = [];
  function tree(x, z, type, s = 1, fades = true) {
    if (Math.abs(x) < hx + 0.6 && Math.abs(z) < hz + 0.6) return;
    if (treeAt.some((t) => Math.hypot(t[0] - x, t[1] - z) < 2.2)) return;
    treeAt.push([x, z]);
    const { t, wood, leaf } = treeB[type], [wx, wz] = W2(x, z), u = fades ? newUnit() : null;
    const sy = s * (0.9 + r() * 0.25);
    _m.compose(_p.set(wx, GY - 0.05, wz), _q.setFromEuler(_e.set(0, r() * 6.283, 0)), _s.set(s, sy, s));
    const g = type === 3 ? col(0x6f9446) : type === 4 ? col(0x3f6b33) : GREENS[Math.floor(r() * GREENS.length)];
    wood.add(_m, type === 3 ? col(0x8d8272) : col(0x6b5a48), 0, 0, u); leaf.add(_m, tint(g, 0.85 + r() * 0.35), 0, 0, u);
    if (u) u.box.expandByScalar(0.2);
  }
  const anyTree = () => { const v = r(); return v < 0.34 ? 0 : v < 0.6 ? 1 : v < 0.82 ? 2 : v < 0.93 ? 3 : 4; };
  const shrubG = makeShrub(77), tuftG = makeTuft();
  const shrubs = batch(shrubG, leafMat, { kinds: false, depth: depthLeaf }), tufts = batch(tuftG, leafMat, { kinds: false, cast: false });
  const FLOWER = [0xc2357a, 0xd9538f, 0xe9e2d8, 0xe07a3a].map(col);
  function shrub(x, y, z, s, c) { const [wx, wz] = W2(x, z); _m.compose(_p.set(wx, GY + y, wz), _q.setFromEuler(_e.set(0, r() * 6.283, 0)), _s.set(s, s * (0.8 + r() * 0.4), s)); shrubs.add(_m, c || tint(GREENS[Math.floor(r() * 6)], 0.8 + r() * 0.3)); }
  function tuft(x, z, s = 1) { s *= 0.8; const [wx, wz] = W2(x, z); _m.compose(_p.set(wx, GY, wz), _q.setFromEuler(_e.set(0, r() * 6.283, 0)), _s.set(s, s * (0.6 + r() * 0.6), s)); tufts.add(_m, tint(col(r() < 0.35 ? 0x8a8650 : 0x5d7a3c), 0.7 + r() * 0.35)); }

  // ---------- lots: a walled compound with a block or a house in it ----------
  const PLASTER = [0xe6d9b8, 0xe8d58f, 0xe2b6a4, 0xb9cfd8, 0xbfd3b0, 0xe9e6dc, 0xc9c6bd, 0xd6a85c, 0xc98f6b, 0xc9bfd6, 0xdcc7a0, 0xd9d2c4].map(col);
  const TILE = [0xa5573a, 0x8f4a33, 0xb0683f, 0x9a9a94].map(col), GATE = [0x1e2a3a, 0x24382a, 0x1b1b1d, 0x4a1f1f, 0x2f3f55].map(col);
  const WHITE = col(0xe4e1d8), CONC = col(0x9a978f), TANK = [0x1a1a1c, 0x1a1a1c, 0xd8d8d2, 0x2f5f9a].map(col);
  const STOREYS = [1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 6, 7];
  // next to the plot the neighbours are pale (off-white, grey, the faintest green or blue): nothing beside the
  // building is more saturated than its own paint. Stronger colours start a street away.
  const NEARPAL = [0xe7e4da, 0xdcd9d0, 0xe4ddcd, 0xd6dcd5, 0xd8dce1, 0xe2d8cb].map(col), NEAR_R = Math.max(hx, hz) + 30;
  const soften = (c, k) => { const l = c.r * 0.3 + c.g * 0.5 + c.b * 0.2, o = c.clone(); o.r = lerp(c.r, l * 1.04, k); o.g = lerp(c.g, l * 1.02, k); o.b = lerp(c.b, l * 0.97, k); return o; };
  const roofCorners = [];                                                      // where a service wire can land
  for (const lot of lots) {
    const { x0, x1, z0, z1, front } = lot, w = x1 - x0, d = z1 - z0, lx = (x0 + x1) / 2, lz = (z0 + z1) / 2;
    const dist = Math.hypot(Math.max(Math.abs(lx) - w / 2, 0), Math.max(Math.abs(lz) - d / 2, 0)), near = dist < 78 && !narrow, mid = dist < 135;
    const open = r() < 0.1, paved = r() < 0.62, toneB = 40 + r() * 200;
    srect(x0, z0, x1, z1, open || !paved ? 0 : 255, open ? 190 : paved ? 10 : 110, toneB);
    const wallC0 = r() < 0.45 ? WHITE : PLASTER[Math.floor(r() * PLASTER.length)], wallC = dist < NEAR_R ? soften(wallC0, 0.7) : dist < NEAR_R + 40 ? soften(wallC0, 0.35) : wallC0, wh = 1.5 + r() * 0.6, wr = r(), IN = 0.14, T = 0.22;
    const zf = front > 0 ? z1 - IN : z0 + IN, zbk = front > 0 ? z0 + IN : z1 - IN, gw = 3.2, gx = lerp(x0 + 3, x1 - 3, r());
    if (!open || r() < 0.5) {
      box(lx, wh / 2, zbk, w - 2 * IN, wh, T, wallC, 2, wr);
      box(x0 + IN, wh / 2, lz, T, wh, d - 2 * IN, wallC, 2, wr + 0.01); box(x1 - IN, wh / 2, lz, T, wh, d - 2 * IN, wallC, 2, wr + 0.02);
      const la = gx - gw / 2 - (x0 + IN), lb = x1 - IN - (gx + gw / 2);
      if (la > 0.3) box(x0 + IN + la / 2, wh / 2, zf, la, wh, T, wallC, 2, wr + 0.03);
      if (lb > 0.3) box(x1 - IN - lb / 2, wh / 2, zf, lb, wh, T, wallC, 2, wr + 0.04);
      if (mid) {
        for (const sx of [-1, 1]) box(gx + sx * (gw / 2 + 0.2), (wh + 0.3) / 2, zf, 0.42, wh + 0.3, 0.42, wallC, 1, wr);
        box(gx, (wh - 0.1) / 2 + 0.08, zf, gw, wh - 0.2, 0.05, GATE[Math.floor(r() * GATE.length)], 5, r());
      }
      // bougainvillea and creepers over the wall, grass at its foot
      if (near && r() < 0.4) { const fc = r() < 0.75 ? FLOWER[Math.floor(r() * FLOWER.length)] : null, n = 3 + Math.floor(r() * 4), xa = lerp(x0 + 2, x1 - 6, r()); for (let i = 0; i < n; i++) shrub(xa + i * 0.9 + r() * 0.4, wh - 0.25 + r() * 0.3, zf - front * 0.15, 1.1 + r() * 0.5, fc && tint(fc, 0.8 + r() * 0.4)); }
      if (near) for (let i = 0; i < w * 0.5; i++) if (r() < 0.5) tuft(x0 + r() * w, zf + front * (0.25 + r() * 0.25), 0.7 + r() * 0.6);
    }
    if (open) {
      const n = 2 + Math.floor(r() * 4); for (let i = 0; i < n; i++) tree(lerp(x0 + 2.5, x1 - 2.5, r()), lerp(z0 + 2.5, z1 - 2.5, r()), anyTree(), 0.8 + r() * 0.5);
      if (mid) for (let i = 0; i < 14 * Q; i++) shrub(lerp(x0 + 1, x1 - 1, r()), 0, lerp(z0 + 1, z1 - 1, r()), 0.8 + r() * 0.9);
      if (near) for (let i = 0; i < 60; i++) tuft(lerp(x0 + 0.5, x1 - 0.5, r()), lerp(z0 + 0.5, z1 - 0.5, r()), 0.8 + r() * 0.8);
      continue;
    }
    // the building
    const mx = 1.6 + r() * 2.0, mf = 2.4 + r() * 2.6, mb = 1.6 + r() * 2;
    const bw = Math.max(7, w - 2 * mx); let bd = d - mf - mb; if (bd > 17) bd = 11 + r() * 6;
    const bx = lx, bz = front > 0 ? z1 - mf - bd / 2 : z0 + mf + bd / 2;
    const st = STOREYS[Math.floor(r() * STOREYS.length)], h = st * 3, c0 = PLASTER[Math.floor(r() * PLASTER.length)], rnd = r(), unit = newUnit();
    const c = dist < NEAR_R ? NEARPAL[Math.floor(fr(rnd * 13.7) * NEARPAL.length)] : dist < NEAR_R + 40 ? soften(c0, 0.4) : c0;
    const trim = r() < 0.5 ? WHITE : tint(c, 0.8), stilt = fr(rnd * 3.7) > 0.62;
    box(bx, h / 2, bz, bw, h, bd, c, 0, rnd, unit);
    const house = st <= 2 && r() < 0.7;
    if (house) {
      const alongZ = bd > bw, tc = TILE[Math.floor(r() * TILE.length)], rh = 1.5 + r() * 1.1;
      const [wx, wz] = W2(bx, bz);
      _m.compose(_p.set(wx, GY + h, wz), _q.setFromEuler(_e.set(0, TH + (alongZ ? 0 : Math.PI / 2), 0)), _s.set((alongZ ? bw : bd) + 1.0, rh, (alongZ ? bd : bw) + 1.0)); gables.add(_m, tc, 6, r(), unit);
      box(bx, h + 0.04, bz, bw + 0.5, 0.1, bd + 0.5, trim, 1, rnd, unit);
    } else {
      const ph = 0.85, pt = 0.14;
      box(bx, h + ph / 2, bz - bd / 2 + pt / 2, bw, ph, pt, c, 1, rnd, unit); box(bx, h + ph / 2, bz + bd / 2 - pt / 2, bw, ph, pt, c, 1, rnd, unit);
      box(bx - bw / 2 + pt / 2, h + ph / 2, bz, pt, ph, bd - 2 * pt, c, 1, rnd, unit); box(bx + bw / 2 - pt / 2, h + ph / 2, bz, pt, ph, bd - 2 * pt, c, 1, rnd, unit);
      if (mid) {
        const sx = bx + (r() - 0.5) * (bw - 4.5), sz = bz + (r() < 0.5 ? -1 : 1) * (bd / 2 - 2.1);
        box(sx, h + 1.3, sz, 3.2, 2.6, 3.6, c, 1, rnd, unit); box(sx, h + 2.66, sz, 3.6, 0.12, 4.0, trim, 1, rnd, unit);
        const nt = 1 + Math.floor(r() * 3);
        for (let i = 0; i < nt; i++) {
          const tx = sx + (i - (nt - 1) / 2) * 1.5, ty = h + 2.72, tr = 0.5 + r() * 0.18, tc = TANK[Math.floor(r() * TANK.length)];
          cyl(tx, ty + 0.6, sz, tr, 1.2, tc, 5, unit); cyl(tx, ty + 1.25, sz, tr * 0.45, 0.1, tc, 5, unit);
        }
        roofCorners.push([bx - front * 0 + (r() - 0.5) * bw * 0.6, h + ph, bz + front * (bd / 2 - 0.1), lot]);
      }
    }
    if (mid) for (let s = 1; s <= st; s++) box(bx, s * 3 - (s === st && !house ? 0.1 : 0.07), bz, bw + 0.16, 0.14, bd + 0.16, trim, 1, rnd, unit);   // (the top one ends under the roof: two faces in one plane flicker)
    if (near) {
      // sun shades over the windows, stacked balconies on the street face and one side
      const faces = [[bw, 0, 1], [bw, 0, -1], [bd, 1, 1], [bd, 1, -1]];
      faces.forEach(([L, ax, sg_], fi) => {
        const n = Math.max(1, Math.floor(L / 3.1 + 0.5)), bay = L / n;
        const isFront = ax === 0 && sg_ === front, balc = new Set();
        if (st >= 2 && !house && (isFront || (fi === 2 && r() < 0.5))) for (let i = 0; i < n; i++) if (r() < (isFront ? 0.45 : 0.3)) balc.add(i);
        const put = (a, o, y, len, hgt, dep, cc, kd = 1) => (ax === 0 ? box(bx + a, y, bz + sg_ * (bd / 2 + o), len, hgt, dep, cc, kd, rnd, unit) : box(bx + sg_ * (bw / 2 + o), y, bz + a, dep, hgt, len, cc, kd, rnd, unit));
        for (let i = 0; i < n; i++) {
          const a = (i + 0.5) * bay - L / 2;
          for (let s = stilt ? 1 : 0; s < st; s++) {
            if (balc.has(i) && s >= 1) {
              const bwid = bay * 0.86;
              put(a, 0.55, s * 3 - 0.02, bwid, 0.12, 1.1, trim); put(a, 1.06, s * 3 + 0.52, bwid, 1.0, 0.09, c);
              put(a - bwid / 2 + 0.045, 0.55, s * 3 + 0.52, 0.09, 1.0, 1.1, c); put(a + bwid / 2 - 0.045, 0.55, s * 3 + 0.52, 0.09, 1.0, 1.1, c);
              if (s === st - 1) put(a, 0.6, st * 3 - 0.3, bwid + 0.2, 0.08, 1.25, trim);
            } else put(a, 0.24, s * 3 + 2.4, Math.min(1.56, bay * 0.6) + 0.5, 0.07, 0.48, trim);
          }
        }
      });
    }
    // what grows in the compound
    const nTree = mid ? (r() < 0.75 ? 1 : 0) + (r() < 0.35 ? 1 : 0) : (r() < 0.5 ? 1 : 0);
    for (let i = 0; i < nTree; i++) {
      const cx = r() < 0.5 ? x0 + 1.3 : x1 - 1.3, cz = r() < 0.6 ? zbk + front * 1.4 : zf - front * 1.4;
      tree(cx, cz, anyTree(), 0.7 + r() * 0.45);
    }
    if (mid && r() < 0.22) { const sx = r() < 0.5 ? x0 + 0.9 : x1 - 0.9, n = 3 + Math.floor(r() * 4); for (let i = 0; i < n; i++) tree(sx, lerp(z0 + 2, z1 - 2, (i + 0.5) / n), 4, 0.8 + r() * 0.3); }
    if (near && !paved) for (let i = 0; i < 25; i++) { const tx = lerp(x0 + 0.5, x1 - 0.5, r()), tz = lerp(z0 + 0.5, z1 - 0.5, r()); if (Math.abs(tx - bx) > bw / 2 + 0.3 || Math.abs(tz - bz) > bd / 2 + 0.3) tuft(tx, tz, 0.7 + r() * 0.7); }
    if (near && r() < 0.5) for (let i = 0; i < 5; i++) shrub(lerp(x0 + 1, x1 - 1, r()), 0, zf - front * (0.9 + r() * 0.5), 0.7 + r() * 0.5);
  }

  // ---------- the open ground across the road ----------
  {
    const z0 = zM0, z1 = zM0 + MD, cxm = (MX0 + MX1) / 2, czm = (z0 + z1) / 2;
    srect(MX0, z0, MX1, z1, 0, 205, 120);
    const grd = sg.createRadialGradient(spx(cxm), spx(czm), 0, spx(cxm), spx(czm), spx(34) - spx(0)); grd.addColorStop(0, 'rgba(0,30,150,1)'); grd.addColorStop(0.55, 'rgba(0,70,135,0.85)'); grd.addColorStop(1, 'rgba(0,205,120,0)');
    sg.fillStyle = grd; sg.fillRect(spx(MX0), spx(z0), spx(MX1) - spx(MX0), spx(z1) - spx(z0));
    srect(cxm - 10, czm - 1.5, cxm + 10, czm + 1.5, 0, 0, 235);                 // the pitch
    const wc = col(0xcfc9bb), wh = 0.55;
    box(cxm, wh / 2, z1 - 0.2, MX1 - MX0, wh, 0.25, wc, 2, 0.3); box(MX0 + 0.2, wh / 2, czm, 0.25, wh, MD, wc, 2, 0.4); box(MX1 - 0.2, wh / 2, czm, 0.25, wh, MD, wc, 2, 0.5);
    for (const [a, b] of [[MX0, MX0 + 30], [MX0 + 36, MX1 - 22], [MX1 - 16, MX1]]) box((a + b) / 2, wh / 2, z0 + 0.2, b - a, wh, 0.25, wc, 2, 0.6);
    for (let x = MX0 + 4; x < MX1 - 2; x += 10 + r() * 5) tree(x, z1 - 2.5 - r() * 2, r() < 0.5 ? 2 : anyTree(), 1 + r() * 0.35);
    for (let z = z0 + 5; z < z1 - 6; z += 10 + r() * 5) { tree(MX0 + 2.5 + r() * 2, z, r() < 0.5 ? 2 : anyTree(), 1 + r() * 0.3); tree(MX1 - 2.5 - r() * 2, z, anyTree(), 0.95 + r() * 0.3); }
    for (const x of [MX0 + 7, MX0 + 18, MX1 - 6, MX1 - 14]) tree(x, z0 + 2.6 + r() * 1.5, x < 0 ? 2 : 3, 1 + r() * 0.3);
    for (let i = 0, n = narrow ? 320 : 4200; i < n; i++) { const x = lerp(MX0 + 0.6, MX1 - 0.6, r()), z = lerp(z0 + 0.6, z1 - 0.6, r()), e = Math.hypot((x - cxm) / 46, (z - czm) / 25); if (r() < 0.12 + e * e) tuft(x, z, narrow ? 0.8 + r() * 0.9 : 0.4 + r() * r() * 0.9); }   // a field of small tufts, thin over the worn middle
    for (let i = 0; i < 26 * Q; i++) { const along = r() < 0.5; shrub(along ? lerp(MX0 + 1, MX1 - 1, r()) : (r() < 0.5 ? MX0 + 1 : MX1 - 1), 0, along ? z1 - 0.9 : lerp(z0 + 1, z1 - 1, r()), 0.8 + r() * 0.8); }
    const post = col(0xd8d6cf);
    for (const gx of [cxm - 30, cxm + 30]) { rod([gx, 0, czm - 3.6], [gx, 2.4, czm - 3.6], 0.05, post); rod([gx, 0, czm + 3.6], [gx, 2.4, czm + 3.6], 0.05, post); rod([gx, 2.4, czm - 3.6], [gx, 2.4, czm + 3.6], 0.05, post); }
  }
  { const blur = document.createElement('canvas'); blur.width = blur.height = SRES; const bg = blur.getContext('2d'); bg.filter = 'blur(1.5px)'; bg.drawImage(siteCv, 0, 0); sg.drawImage(blur, 0, 0); }
  const siteTex = new THREE.CanvasTexture(siteCv); siteTex.flipY = false; siteTex.colorSpace = THREE.NoColorSpace; siteTex.wrapS = siteTex.wrapT = THREE.ClampToEdgeWrapping; siteTex.anisotropy = 4;

  // ---------- kerbs and footpaths ----------
  {
    const KH = 0.16, kc = col(0xffffff), gap = [gateX - 3.4, gateX + 3.4];
    const kerb = (a, b, z, rnd) => { if (b - a > 0.4) box((a + b) / 2, KH / 2, z, b - a, KH, 0.3, kc, 3, rnd); };
    kerb(-hx, Math.max(-hx, gap[0]), zK - 0.15, 0.2); kerb(Math.min(hx, gap[1]), hx, zK - 0.15, 0.2);
    const segs = (x0, x1, holes) => { const out = []; let x = x0; for (const [a, b] of holes.filter((hh) => hh[1] > x0 && hh[0] < x1).sort((p, q) => p[0] - q[0])) { if (a > x) out.push([x, a]); x = Math.max(x, b); } if (x1 > x) out.push([x, x1]); return out; };
    for (const [a, b] of segs(-XR, XR, [...XS, [-hx - LANE, hx + LANE]])) box((a + b) / 2, KH / 2, (hz + 2 + zK) / 2, b - a, KH, zK - hz - 2, kc, 4, 0.2);     // near side, beyond the plot
    for (const [a, b] of segs(-XR, XR, XS)) box((a + b) / 2, KH / 2, (zR1 + zM0) / 2, b - a, KH, zM0 - zR1, kc, 4, 0.7);                                       // far side
    for (const [a, b] of segs(-XR, XR, XS)) { box((a + b) / 2, 0.06, zb1 + 0.12, b - a, 0.12, 0.24, kc, 3, 0.95); box((a + b) / 2, 0.06, zb0 - 0.12, b - a, 0.12, 0.24, kc, 3, 0.95); }
    // grass and weeds where paving meets a wall
    if (!narrow) {
      for (let i = 0; i < 220; i++) { const s = Math.floor(r() * 3), t = r(); if (s === 0) tuft(lerp(-hx - LANE, hx + LANE, t), -hz - LANE + 0.15 + r() * 0.25, 0.6 + r() * 0.6); else tuft((s === 1 ? -1 : 1) * (hx + LANE - 0.15 - r() * 0.25), lerp(-hz - LANE, hz, t), 0.6 + r() * 0.6); }
      for (let i = 0; i < 160; i++) tuft(lerp(-90, 70, r()), zM0 - 0.1 - r() * 0.2, 0.6 + r() * 0.7);
    }
    // street trees on the near footpath, beyond the plot's own frontage
    for (let x = hx + LANE + 7; x < XR - 5; x += 15 + r() * 6) if (!XS.some(([a, b]) => x > a - 3 && x < b + 3)) tree(x, hz + 3.0, r() < 0.3 ? 2 : anyTree(), 0.85 + r() * 0.35);
    for (let x = -hx - LANE - 7; x > -XR + 5; x -= 15 + r() * 6) if (!XS.some(([a, b]) => x > a - 3 && x < b + 3)) tree(x, hz + 3.0, r() < 0.3 ? 2 : anyTree(), 0.85 + r() * 0.35);
  }

  // ---------- street lamps ----------
  // round the plot they stand where they always did (the atmosphere's four real lights sit on four of them)
  const PW = 3.2, gx0 = P.x[0] - 1.2, gx1 = P.x[1] + 1.2, gz0 = P.z[0] - 1.2, gz1 = P.z[1] + 1.2;
  const lampPts = [];
  const along = (xa, za, xb, zb) => { const L = Math.hypot(xb - xa, zb - za), n = Math.max(1, Math.round(L / 13)); for (let i = 0; i <= n; i++) lampPts.push([lerp(xa, xb, i / n), lerp(za, zb, i / n)]); };
  const lx0 = gx0 - PW * 0.75, lx1 = gx1 + PW * 0.75, lz0 = gz0 - PW * 0.75, lz1 = gz1 + PW * 0.75;
  along(lx0, lz1, lx1, lz1); along(lx1, lz1 - 13, lx1, lz0); along(lx1 - 13, lz0, lx0, lz0); along(lx0, lz0 + 13, lx0, lz1 - 13);
  const uniq = lampPts.filter((p, i) => lampPts.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 4) === i);
  const POLE_H = 6;
  const lampsAll = uniq.map(([x, z]) => { const [lx, lz] = L2(x, z); return { x: lx, z: lz, ang: Math.atan2(-lz, -lx), ring: true }; });
  const realIdx = new Set();   // (four of them used to be real point lights; every surface reads the lamp map now, and the light loop is four lights shorter)
  {
    const clear = (x) => !XS.some(([a, b]) => x > a - 2 && x < b + 2);
    for (let x = hx + LANE + 15; x < XR; x += 28) if (clear(x)) lampsAll.push({ x, z: zK - 0.7, ang: Math.PI / 2 });
    for (let x = -hx - LANE - 15; x > -XR; x -= 28) if (clear(x)) lampsAll.push({ x, z: zK - 0.7, ang: Math.PI / 2 });
    for (let x = -XR + 12; x < XR; x += 34) if (clear(x)) { lampsAll.push({ x, z: zb1 + 0.5, ang: -Math.PI / 2 }); lampsAll.push({ x: x + 17, z: zM0 + MD - 0.5, ang: Math.PI / 2 }); }
    for (const [a, b] of XS) for (let z = -150; z < 160; z += 33) if (Math.abs(z - (zK + zR1) / 2) > 9) lampsAll.push({ x: z % 2 ? a - 0.5 : b + 0.5, z, ang: z % 2 ? 0 : Math.PI });
  }
  const poleC = col(0x4a4f55), headMat = new THREE.MeshStandardMaterial({ color: 0x9a9a92, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
  const lensGeo = new THREE.BoxGeometry(0.5, 0.05, 0.2), heads = new THREE.InstancedMesh(lensGeo, headMat, lampsAll.length);
  const haloPos = new Float32Array(lampsAll.length * 3);
  lampsAll.forEach((l, i) => {
    const dx = Math.cos(l.ang), dz = Math.sin(l.ang), arm = 1.25;
    rod([l.x, 0, l.z], [l.x, 0.5, l.z], 0.12, poleC); rod([l.x, 0.5, l.z], [l.x, POLE_H - 0.5, l.z], 0.065, poleC);
    rod([l.x, POLE_H - 0.5, l.z], [l.x + dx * 0.35, POLE_H - 0.05, l.z + dz * 0.35], 0.05, poleC); rod([l.x + dx * 0.35, POLE_H - 0.05, l.z + dz * 0.35], [l.x + dx * arm, POLE_H + 0.08, l.z + dz * arm], 0.04, poleC);
    box(l.x + dx * (arm + 0.2), POLE_H + 0.06, l.z + dz * (arm + 0.2), 0.62, 0.11, 0.26, col(0x8a8d90), 5, 0.5, null, -l.ang);
    const [wx, wz] = W2(l.x + dx * (arm + 0.2), l.z + dz * (arm + 0.2));
    _m.compose(_p.set(wx, GY + POLE_H - 0.01, wz), _q.setFromEuler(_e.set(0, -l.ang + TH, 0)), _s.set(1, 1, 1)); heads.setMatrixAt(i, _m);
    haloPos.set([wx, GY + POLE_H - 0.06, wz], i * 3); l.wx = wx; l.wz = wz;
  });
  root.add(heads);
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,236,204,1)'); gr.addColorStop(0.1, 'rgba(255,224,180,0.55)'); gr.addColorStop(0.3, 'rgba(255,212,160,0.12)'); gr.addColorStop(0.65, 'rgba(255,204,150,0.025)'); gr.addColorStop(1, 'rgba(255,200,140,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const poolMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 });   // kept for the time-of-day code: the pools are in the lamp map now
  const haloMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0 });   // its opacity drives the halos below
  const haloGeo = new THREE.BufferGeometry(); haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
  const halos = new THREE.Points(haloGeo, new THREE.PointsMaterial({ map: glowTex, size: 2.4, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  const pools = new THREE.Group(); pools.add(halos); root.add(pools);
  const streetLights = [...realIdx].map((i) => { const l = lampsAll[i], pl = new THREE.PointLight(0xffe2bd, 0, 34, 1.6); pl.position.set(l.wx, POLE_H - 0.3, l.wz); scene.add(pl); return pl; });
  const stiltLight = new THREE.PointLight(0xffe0b0, 0, 28, 1.4); stiltLight.position.set(center.x, 1.9, center.z); scene.add(stiltLight);
  // lamp map (world axes): R irradiance on the ground per candela, GB the same as a horizontal vector toward the lamps
  {
    const N = LRES, data = new Uint16Array(N * N * 4), hL = POLE_H - 0.1 - GY, hf = THREE.DataUtils.toHalfFloat, RNG = 30;
    const acc = new Float32Array(N * N * 3), cell = LSPAN / N;
    lampsAll.forEach((l, i) => {
      if (realIdx.has(i)) return;
      const cxp = (l.wx - pcx) / cell + N / 2, czp = (l.wz - pcz) / cell + N / 2, rad = Math.ceil(RNG / cell);
      for (let y = Math.max(0, Math.floor(czp - rad)); y <= Math.min(N - 1, Math.ceil(czp + rad)); y++) for (let x = Math.max(0, Math.floor(cxp - rad)); x <= Math.min(N - 1, Math.ceil(cxp + rad)); x++) {
        const dx = l.wx - (pcx + (x + 0.5 - N / 2) * cell), dz = l.wz - (pcz + (y + 0.5 - N / 2) * cell), d2 = dx * dx + dz * dz + hL * hL, dd = Math.sqrt(d2);
        const win = clamp01(1 - Math.pow(dd / RNG, 4)); if (win <= 0) continue;
        const k = (win * win) / (d2 * dd) * 1.5 * (hL / dd), o = (y * N + x) * 3;   // a luminaire throws its light down: strongest under it
        acc[o] += k * hL; acc[o + 1] += k * dx; acc[o + 2] += k * dz;
      }
    });
    for (let i = 0; i < N * N; i++) { data[i * 4] = hf(acc[i * 3]); data[i * 4 + 1] = hf(acc[i * 3 + 1]); data[i * 4 + 2] = hf(acc[i * 3 + 2]); data[i * 4 + 3] = hf(1); }
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uLamp.value = t;
  }

  // ---------- utility poles with sagging wires, a bus shelter, blank boards ----------
  const wirePts = [];
  const sag = (a, b, drop, n = 10) => { for (let i = 0; i < n; i++) for (const t of [i / n, (i + 1) / n]) { const [wx, wz] = W2(lerp(a[0], b[0], t), lerp(a[2], b[2], t)); wirePts.push(wx, GY + lerp(a[1], b[1], t) - drop * 4 * t * (1 - t), wz); } };
  {
    const pc = col(0x8d8a84), runs = [[zM0 - 0.35, 1], [zb0 - 0.4, -1]];
    for (const [z, sgn] of runs) {
      let prev = null;
      for (let x = -XR + 6; x <= XR - 4; x += 31) {
        if (sgn > 0 && x > -hx - LANE - 14 && x < hx + LANE + 14) { prev = null; continue; }   // nothing strung across the view of the frontage
        const xx = XS.some(([a, b]) => x > a - 1.5 && x < b + 1.5) ? x + 5 : x, hp = 8.4;
        rod([xx, 0, z], [xx, hp, z], 0.1, pc, 7); box(xx, hp - 0.5, z, 0.09, 0.09, 1.7, pc, 7, 0.3); box(xx, hp - 1.3, z, 0.07, 0.07, 1.1, pc, 7, 0.3);
        for (const o of [-0.75, 0, 0.75]) rod([xx, hp - 0.46, z + o], [xx, hp - 0.3, z + o], 0.035, col(0x6a4a3a), 5);
        if (r() < 0.25) box(xx + 0.45, hp - 2.6, z, 0.7, 0.9, 0.55, col(0x6f747a), 5, 0.4);
        if (prev != null) { for (const o of [-0.75, 0, 0.75]) sag([prev, hp - 0.3, z + o], [xx, hp - 0.3, z + o], 0.55 + r() * 0.15); for (const o of [-0.45, 0.45]) sag([prev, hp - 1.26, z + o], [xx, hp - 1.26, z + o], 0.8 + r() * 0.2); }
        // a service line or two to the nearest roofs
        const cand = roofCorners.filter((c) => Math.abs(c[0] - xx) < 16 && Math.sign(c[2] - z) === sgn && Math.abs(c[2] - z) < 22);
        for (const c of cand.slice(0, 2)) sag([xx, hp - 1.3, z], [c[0], c[1] + 0.2, c[2]], 0.7, 8);
        prev = xx;
      }
    }
    // bus shelter on the far footpath, clear of the plot's frontage: posts, roof, bench, a blank panel and a blank flag
    const sx = MX1 + 9, sz = zM0 - 1.0, mc = col(0x6d7378);
    for (const dx of [-1.9, 1.9]) for (const dz of [-0.55, 0.55]) rod([sx + dx, 0.16, sz + dz], [sx + dx, 2.5, sz + dz], 0.04, mc);
    box(sx, 2.56, sz - 0.1, 4.4, 0.08, 1.7, col(0x9aa0a6), 5, 0.6); box(sx, 1.45, sz + 0.58, 3.8, 1.5, 0.04, col(0x3d5a78), 5, 0.6); box(sx, 0.62, sz + 0.25, 3.2, 0.06, 0.4, mc, 5, 0.6);
    rod([sx - 3.2, 0.16, sz], [sx - 3.2, 2.7, sz], 0.035, mc); box(sx - 3.2, 2.45, sz, 0.5, 0.5, 0.03, col(0xb9a13a), 5, 0.6);
    // blank street-name boards at the cross streets
    for (const [a] of XS) { rod([a - 0.6, 0.16, zK - 0.6], [a - 0.6, 2.4, zK - 0.6], 0.03, mc); box(a - 0.6, 2.2, zK - 0.6, 0.9, 0.24, 0.03, col(0x2f5a8f), 5, 0.6); }
  }
  const wireGeo = new THREE.BufferGeometry(); wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
  const wireMat = new THREE.LineBasicMaterial({ color: 0x0c0c0e });
  const wires = new THREE.LineSegments(wireGeo, wireMat); root.add(wires);

  // ---------- far skyline and tree masses, dissolving into the haze ----------
  {
    const n = Math.round(380 * Q), far = farBoxes;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = 215 + Math.pow(r(), 1.5) * 720, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(x) < XR + 22 && Math.abs(z) < 190) continue;
      const tower = d > 330 && r() < 0.1, st = tower ? 11 + Math.floor(r() * 12) : 2 + Math.floor(r() * 6), w = tower ? 16 + r() * 10 : 12 + r() * 22, dd = tower ? 14 + r() * 8 : 10 + r() * 12;
      const c = tint(PLASTER[Math.floor(r() * PLASTER.length)], 0.8 + r() * 0.2), yaw = r() < 0.75 ? (r() < 0.5 ? 0 : Math.PI / 2) : r() * 3.14, rnd = r() * 0.6;
      box(x, st * 1.5, z, w, st * 3, dd, c, 0, rnd, null, yaw, far);
      if (st > 3) box(x, st * 3 + 1.2, z, 3.5, 2.4, 3.5, c, 1, rnd, null, yaw, far);
      if (tower) { if (r() < 0.6) box(x, st * 3 + 3, z, w * 0.62, 6, dd * 0.7, c, 0, rnd, null, yaw, far); if (r() < 0.6) box(x + (r() - 0.5) * w * 0.4, st * 3 + (r() < 0.5 ? 7.4 : 3.6), z, 4.5, 2.6, 4.5, tint(c, 0.9), 1, rnd, null, yaw, far); }
    }
  }
  const blobGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.22 * Math.sin(p.getX(i) * 7.1 + p.getY(i) * 5.3) * Math.sin(p.getZ(i) * 6.7 + 1.3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); } g.computeVertexNormals(); return g; })();
  const blobs = batch(blobGeo, barkMat, { kinds: false, cast: false, receive: false });
  for (let i = 0; i < 420 * Q; i++) {
    const a = r() * 6.283, d = 190 + Math.pow(r(), 1.4) * 560, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.abs(x) < XR + 8 && Math.abs(z) < 178) continue;
    const s = 3.5 + r() * 4, [wx, wz] = W2(x, z);
    _m.compose(_p.set(wx, GY + s * 0.9 + 1.5, wz), _q.setFromEuler(_e.set(0, r() * 6.283, 0)), _s.set(s * (1 + r() * 0.6), s, s * (1 + r() * 0.6))); blobs.add(_m, tint(col(0x55783a), 0.75 + r() * 0.5));
  }

  // ---------- parked cars on the road (project.cars) ----------
  const roadG = new THREE.Group(); { const [wx, wz] = W2(0, (zK + zR1) / 2); roadG.position.set(wx, 0, wz); roadG.rotation.y = TH; } root.add(roadG);
  if (project.cars !== false && project.cars !== 'stilt') {
    const carGlass = new THREE.MeshStandardMaterial({ color: 0x151b22, roughness: 0.08, metalness: 0.2, envMapIntensity: 1.6 }), tyre = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9 });
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14).rotateX(Math.PI / 2);
    const mkCar = (c, x, len = 4.2) => {
      const g = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, metalness: 0.55, envMapIntensity: 1.3 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(len, 0.62, 1.72), paint); body.position.y = 0.62;
      const cabinShape = new THREE.Shape([[-len * 0.3, 0], [len * 0.26, 0], [len * 0.14, 0.52], [-len * 0.2, 0.52]].map(([a, b]) => new THREE.Vector2(a, b)));
      const cabin = new THREE.Mesh(new THREE.ExtrudeGeometry(cabinShape, { depth: 1.5, bevelEnabled: false }).translate(0, 0.93, -0.75), carGlass);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(len * 0.36, 0.05, 1.52), paint); roof.position.set(-len * 0.03, 1.47, 0);
      g.add(body, cabin, roof);
      for (const [wx, wz] of [[-len * 0.3, 0.8], [len * 0.3, 0.8], [-len * 0.3, -0.8], [len * 0.3, -0.8]]) { const wh = new THREE.Mesh(wheelGeo, tyre); wh.position.set(wx, 0.32, wz); g.add(wh); }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = shadows; o.receiveShadow = shadows; } });
      g.position.set(x, GY + 0.02, -RW / 2 + 1.25); roadG.add(g); return g;
    };
    const off = gateX > 0 ? -1 : 1;   // keep clear of the gate
    mkCar(0xc9ccd1, off * 14); mkCar(0x1b1d21, off * -9.5 - 28 * off, 4.5); mkCar(0x7d1f24, off * 31, 3.9);
  }

  for (const b of batches) b.build();

  // ---------- the ground itself ----------
  const NR = roads.length, NL = lanes.length;
  const groundMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  const UG = { uSite: { value: siteTex }, uFrame: { value: new THREE.Vector4(pcx, pcz, cs, sn) }, uRoad: { value: roads.map((q) => new THREE.Vector4(...q)) }, uLane: { value: lanes.map((q) => new THREE.Vector4(...q)) }, uWalk: { value: new THREE.Vector4(...walk) }, uMain: { value: new THREE.Vector4((zK + zR1) / 2, RW / 2, SITE, gateX) } };
  groundMat.onBeforeCompile = (sh) => {
    for (const k of ['uCtx', 'uLit', 'uNz', 'uLamp', 'uLampF', 'uLampCol', 'uPav', 'uPavN']) sh.uniforms[k] = U[k];
    Object.assign(sh.uniforms, UG);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp;
uniform float uCtx; uniform float uLit; uniform sampler2D uNz; uniform sampler2D uLamp; uniform sampler2D uPav; uniform sampler2D uPavN; uniform sampler2D uSite;
uniform vec3 uLampF; uniform vec3 uLampCol; uniform vec4 uFrame; uniform vec4 uRoad[${NR}]; uniform vec4 uLane[${NL}]; uniform vec4 uWalk; uniform vec4 uMain;
${GLSL_H}
float rectM(vec2 p, vec4 q, float aa) { vec2 a = smoothstep(q.xy - aa, q.xy + aa, p), b = 1.0 - smoothstep(q.zw - aa, q.zw + aa, p); return a.x * a.y * b.x * b.y; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float gRough = 1.0; vec2 gBump = vec2(0.0); vec3 gLamp = vec3(0.0);
{
  vec2 gp = vWp.xz - uFrame.xy, lp = vec2(gp.x * uFrame.z - gp.y * uFrame.w, gp.x * uFrame.w + gp.y * uFrame.z);
  float aa = clamp(max(length(dFdx(lp)), length(dFdy(lp))), 0.002, 40.0), ae = aa * 0.7;
  float fine = 1.0 - smoothstep(0.04, 0.5, aa);
  vec4 nA = texture2D(uNz, lp * 0.0104), nB = texture2D(uNz, lp.yx * 0.047 + 0.37), nC = texture2D(uNz, lp * 0.31 + nA.xy * 0.2);
  vec4 nD = texture2D(uNz, vec2(lp.x * 0.8 + lp.y * 0.6, lp.y * 0.8 - lp.x * 0.6) * 1.9);
  float road = 0.0; for (int i = 0; i < ${NR}; i++) road = max(road, rectM(lp, uRoad[i], ae));
  float lane = 0.0; for (int i = 0; i < ${NL}; i++) lane = max(lane, rectM(lp, uLane[i], ae));
  float walkM = rectM(lp, uWalk, ae);
  vec4 site = texture2D(uSite, lp / uMain.z + 0.5);
  float inSite = 1.0 - smoothstep(uMain.z * 0.44, uMain.z * 0.49, max(abs(lp.x), abs(lp.y)));
  site = mix(vec4(0.0, 0.38, 0.5, 1.0), site, inSite);
  // packed earth and patchy grass
  vec3 earth = mix(vec3(0.27, 0.21, 0.15), vec3(0.4, 0.33, 0.24), nA.r) * (0.8 + 0.4 * nC.g) * mix(0.82, 1.3, site.b);
  earth = mix(earth, earth * vec3(0.72, 0.68, 0.62), smoothstep(0.55, 0.75, nB.a));
  earth *= 0.92 + 0.16 * nD.b;
  float gAmt = smoothstep(0.4, 0.6, site.g * 1.05 + (nB.r - 0.5) * 0.8 + (nC.r - 0.5) * 0.4 + (nD.g - 0.5) * 0.25 * fine);
  vec3 grass = mix(vec3(0.055, 0.085, 0.03), vec3(0.12, 0.15, 0.05), nC.b) * (0.7 + 0.6 * nD.g);
  grass = mix(grass, vec3(0.2, 0.185, 0.085), smoothstep(0.4, 0.8, nB.g) * 0.6);
  // close to the eye: grit and pebbles in the earth, blades and clumps in the grass
  float fine2 = 1.0 - smoothstep(0.008, 0.07, aa);
  vec4 nE = texture2D(uNz, lp * 0.93 + nA.zw * 0.3), nF = texture2D(uNz, lp.yx * 0.41 + 0.5);
  earth *= 1.0 + fine2 * ((nE.b - 0.5) * 0.55 + (nF.a - 0.5) * 0.3);
  earth = mix(earth, vec3(0.44, 0.41, 0.36), fine2 * smoothstep(0.72, 0.8, nE.a) * 0.4);
  grass *= 1.0 + fine2 * ((nE.b - 0.5) * 0.9 + (nF.b - 0.5) * 0.5);
  grass = mix(grass, vec3(0.16, 0.19, 0.06), fine2 * smoothstep(0.62, 0.8, nE.r) * 0.5);
  vec3 col = mix(earth, grass, gAmt);
  gBump = ((nD.rg - 0.5) * mix(0.55, 1.1, gAmt) + (nC.ba - 0.5) * 0.4) * fine + (nE.ba - 0.5) * 1.3 * fine2;
  // concrete: paved compounds and the lanes, with joints, stains and patches
  float pv = max(site.r, lane);
  vec3 conc = mix(vec3(0.36, 0.345, 0.32), vec3(0.5, 0.47, 0.42), mix(site.b, 0.55, lane)) * (0.78 + 0.34 * nB.g) * (0.9 + 0.2 * nC.r);
  vec2 jq = abs(fract(lp / vec2(3.6, 3.0) + 0.5) - 0.5) * vec2(3.6, 3.0);
  float joint = (1.0 - smoothstep(0.012, 0.014 + aa, min(jq.x, jq.y))) * fine;
  conc *= 1.0 - 0.5 * joint;
  conc = mix(conc, conc * vec3(0.78, 0.76, 0.73), smoothstep(0.35, 0.8, nA.b * 0.6 + nB.g * 0.4 + (nC.a - 0.5) * 0.2));
  conc = mix(conc, earth * 0.9, smoothstep(0.6, 0.9, nA.a + (nC.g - 0.5) * 0.3) * 0.35);
  float cck = (1.0 - smoothstep(0.003, 0.009 + aa * 0.04, abs(nB.r + nC.g * 0.2 - 0.6))) * fine;
  conc *= 1.0 - 0.5 * cck * smoothstep(0.4, 0.6, nA.b);
  col = mix(col, conc, pv); gRough = mix(gRough, 0.88, pv); gBump = mix(gBump, (nD.ba - 0.5) * 0.3 * fine, pv);
  // pavers round the plot
  vec3 pvr = vec3(0.4, 0.385, 0.36) * (dot(texture2D(uPav, lp / 1.6).rgb, vec3(1.6)) * 0.75 + 0.25) * (0.8 + 0.4 * nB.g);
  pvr = mix(pvr, pvr * vec3(0.8, 0.78, 0.74), smoothstep(0.35, 0.8, nA.a * 0.6 + nB.r * 0.4 + (nC.r - 0.5) * 0.2));
  vec3 pn = texture2D(uPavN, lp / 1.6).xyz * 2.0 - 1.0;
  col = mix(col, pvr, walkM); gRough = mix(gRough, 0.82, walkM); gBump = mix(gBump, pn.xy * vec2(1.0, -1.0) * 0.9 * fine, walkM);
  // far away the neighbourhood is a fabric of roofs, yards and trees
  vec2 cq = lp / 17.0, ci = floor(cq), cf = fract(cq);
  vec3 fab = mix(vec3(0.3, 0.28, 0.25), vec3(0.44, 0.42, 0.38), h21(ci));
  fab = mix(fab, vec3(0.08, 0.125, 0.05), step(0.62, h21(ci + 9.1)));
  fab = mix(vec3(0.17, 0.165, 0.16), fab, step(0.14, cf.x) * step(0.14, cf.y));
  fab = mix(fab * (0.8 + 0.4 * nA.g), vec3(0.2, 0.2, 0.15), smoothstep(2.0, 12.0, aa));
  col = mix(fab, col, inSite);
  // asphalt: worn, patched, cracked, dusty at the edges
  vec3 asp = vec3(0.105, 0.102, 0.098) * (0.78 + 0.44 * nA.g) * (0.85 + 0.3 * nC.r) * (0.88 + 0.24 * nD.b);
  vec2 pc = lp / vec2(7.3, 3.3), pi = floor(pc), pf = fract(pc);
  float ph = h21(pi);
  vec2 pd = (abs(pf - 0.5 - (vec2(h21(pi + 1.3), h21(pi + 2.9)) - 0.5) * 0.3) - vec2(0.22 + 0.2 * h21(pi + 3.1), 0.2 + 0.22 * h21(pi + 7.7))) * vec2(7.3, 3.3);
  float pdm = max(pd.x, pd.y), isP = step(ph, 0.2) * fine;
  asp = mix(asp, vec3(0.05, 0.05, 0.053) * (0.8 + 0.4 * nD.b), isP * (1.0 - smoothstep(-aa, aa, pdm)) * 0.85);
  asp *= 1.0 - 0.45 * isP * (1.0 - smoothstep(0.0, 0.05 + aa, abs(pdm)));
  float crack = (1.0 - smoothstep(0.003, 0.008 + aa * 0.04, abs(nB.g + nC.g * 0.18 - 0.56))) * smoothstep(0.42, 0.58, nA.b) * fine;
  asp *= 1.0 - 0.6 * crack;
  float aRough = mix(0.9, 0.68, isP * (1.0 - smoothstep(-aa, aa, pdm)));
  float zr = lp.y - uMain.x, onMain = step(abs(zr), uMain.y + 0.3);
  float wear = smoothstep(0.3, 0.7, nB.g + (nC.b - 0.5) * 0.6);
  float cl = (1.0 - smoothstep(0.055, 0.055 + aa, abs(zr))) * step(fract(lp.x / 9.0), 0.36) * (1.0 - smoothstep(0.6, 2.5, aa));
  float el = 1.0 - smoothstep(0.05, 0.05 + aa, abs(abs(zr) - (uMain.y - 0.4)));
  float paint = max(cl * (0.3 + 0.6 * wear), el * (0.12 + 0.45 * wear) * (1.0 - smoothstep(0.3, 1.5, aa))) * onMain;
  asp = mix(asp, asp * (1.0 + 0.16 * exp(-pow((abs(zr) - 1.75) / 0.55, 2.0))), onMain);
  asp = mix(asp, vec3(0.6, 0.58, 0.52), paint); aRough = mix(aRough, 0.6, paint);
  float dust = smoothstep(uMain.y - 1.2, uMain.y, abs(zr) + (nC.r - 0.5) * 0.7) * onMain;
  asp = mix(asp, vec3(0.27, 0.235, 0.18) * (0.8 + 0.4 * nD.g), dust * 0.5);
  vec2 mh = vec2(mod(lp.x + 6.0, 23.0) - 11.5, zr + 1.65); float mr = length(mh);
  float cover = (1.0 - smoothstep(0.33, 0.33 + aa, mr)) * onMain * fine;
  asp = mix(asp, vec3(0.055, 0.05, 0.045) * (0.6 + 0.8 * step(0.5, fract(mh.x * 7.0)) * step(0.5, fract(mh.y * 7.0))), cover);
  asp *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.04 + aa, abs(mr - 0.38))) * onMain * fine;
  vec2 dg = vec2(mod(lp.x + 2.0, 17.0) - 8.5, zr + uMain.y - 0.32);
  float grate = step(abs(dg.x), 0.3) * step(abs(dg.y), 0.2) * onMain * fine;
  asp = mix(asp, vec3(0.04) * (0.4 + 1.2 * step(0.5, fract(dg.x * 11.0))), grate);
  aRough = mix(aRough, 0.5, max(cover, grate));
  col = mix(col, asp, road); gRough = mix(gRough, aRough, road); gBump = mix(gBump, (nD.rg - 0.5) * 0.55 * fine, road);
  // with the surroundings put away the ground is a plain neutral floor
  vec3 plain = vec3(0.36, 0.355, 0.34) * (0.94 + 0.12 * nA.r);
  col = mix(plain, col, uCtx); gRough = mix(0.95, gRough, uCtx); gBump *= uCtx;
  vec4 lm = texture2D(uLamp, (vWp.xz - uLampF.xy) * uLampF.z + 0.5);
  gLamp = (col * 2.2 + 0.025) * uLampCol * lm.r * uLit * uCtx;   // (a little of it comes back off any surface at this angle, however dark)
  diffuseColor.rgb = col;
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec2 bw = vec2(gBump.x * uFrame.z + gBump.y * uFrame.w, -gBump.x * uFrame.w + gBump.y * uFrame.z); normal = normalize((viewMatrix * vec4(normalize(vec3(-bw.x, 1.0, -bw.y)), 0.0)).xyz); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gLamp;');
  };
  groundMat.customProgramCacheKey = () => 'world-ground';
  const groundMat0 = ground.material; ground.material = groundMat;

  // ---------- fading: what stands between the camera and the building steps aside ----------
  const fadeUnits = units.filter((u) => !u.box.isEmpty() && u.box.max.y > 3.2 && u.items.length);
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), v4 = new THREE.Vector4();
  const RB = Math.hypot(B.x[1] - B.x[0], B.z[1] - B.z[0]) / 2;
  const bBox = new THREE.Box3(new THREE.Vector3(B.x[0], 0, B.z[0]), new THREE.Vector3(B.x[1], H + 3.5, B.z[1]));
  const rect = [0, 0, 0, 0], brect = [0, 0, 0, 0];
  // the screen rectangle of a box; false when part of it is behind the eye (then it may cover anything)
  function ndcRect(box, out) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      v4.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z, 1).applyMatrix4(pv);
      if (v4.w < 0.05) return false;
      const x = v4.x / v4.w, y = v4.y / v4.w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    out[0] = x0; out[1] = y0; out[2] = x1; out[3] = y1; return true;
  }
  const getContext = ctx.context || (() => 1);
  let lastCtx = -1, lastT = 0; const born = performance.now();
  function update(camera, look) {
    let changed = false;
    // by the clock, not by the frame (slow frames while a model loads would stretch it), and at once while the
    // page is still coming up: nothing is seen half-faded in a first picture
    const now = performance.now(), kf = now - born < 2500 ? 1 : 1 - Math.exp(-Math.min(100, Math.max(4, now - lastT)) / 60); lastT = now;
    const context = getContext(), d = camera.position.distanceTo(look), reach = d - RB * 0.6;
    if (context !== lastCtx) {
      lastCtx = context; U.uCtx.value = context;
      heads.visible = pools.visible = wires.visible = roadG.visible = context > 0.5;
      root.visible = context > 0.004;
      const cast = context > 0.5; for (const b of batches) if (b.mesh && b.mesh.customDepthMaterial) b.mesh.castShadow = shadows && cast;
      renderer.shadowMap.needsUpdate = true;
    }
    if (reach > 0 && context > 0.02) { camera.updateMatrixWorld(); pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pv); }
    const whole = reach > 0 && context > 0.02 ? !ndcRect(bBox, brect) : false;
    for (const u of fadeUnits) {
      let to = 1;
      if (reach > 0 && context > 0.02 && u.box.distanceToPoint(camera.position) < reach && frustum.intersectsBox(u.box)) {
        // nearer than the building and over it on screen: it would stand in front of it
        if (whole || !ndcRect(u.box, rect)) to = 0;
        else if (rect[0] < brect[2] + 0.05 && rect[2] > brect[0] - 0.05 && rect[1] < brect[3] + 0.05 && rect[3] > brect[1] - 0.08) to = 0;
      }
      if (u.fade === to) continue;
      const was = u.fade;
      u.fade = Math.abs(u.fade - to) > 0.02 && kf < 1 ? u.fade + (to - u.fade) * kf : to;
      for (const [attr, i] of u.items) { attr.array[i] = u.fade; attr.needsUpdate = true; }
      if ((was >= 0.5) !== (u.fade >= 0.5)) renderer.shadowMap.needsUpdate = true;   // its shadow goes and comes with it
      changed = true;
    }
    return changed;
  }

  // ---------- time of day ----------
  function setTime(t) {
    U.uLit.value = t.lit;
    U.uSunDir.value.copy(t.dir).normalize();
    U.uSunCol.value.copy(t.sunColor).multiplyScalar(t.sunK ?? 0);
    halos.material.opacity = haloMat.opacity;
    wireMat.color.setScalar(lerp(lerp(0.012, 0.02, t.twi || 0), 0.004, t.dark || 0));
  }

  return {
    update, setTime, headMat, poolMat, haloMat, streetLights, stiltLight, pools, nbMats: [],
    lampU: { uLamp: U.uLamp, uLampF: U.uLampF, uLampCol: U.uLampCol, uLit: U.uLit },
    get stats() { return { lots: lots.length, units: fadeUnits.length, lamps: lampsAll.length, instances: batches.reduce((s, b) => s + (b.mesh ? b.mesh.count : 0), 0) }; },
    dispose() {
      ground.material = groundMat0; scene.remove(root); for (const l of [...streetLights, stiltLight]) scene.remove(l);
      for (const b of batches) b.mesh?.geometry.dispose();
      for (const t of [nz, atlas, siteTex, glowTex, U.uLamp.value]) t?.dispose();
      for (const m of [builtMat, leafMat, barkMat, groundMat, depthFade, depthLeaf, headMat, poolMat, haloMat, halos.material, wireMat]) m.dispose();
      for (const g of [boxGeo, cylGeo, gableGeo, lensGeo, haloGeo, wireGeo, blobGeo, shrubG, tuftG, ...TREES.flatMap((t) => [t.wood, t.leaf])]) g.dispose();
    },
  };
}
