// Where a person can walk inside a furnished flat, worked out from the flat's own model.
//
// The floor is cut into 8 cm cells. Every triangle of the model that stands between ankle and head height
// (walls, door leaves and frames, furniture, sanitary ware) blocks the cells under it, and the blocked cells
// are grown by the half-width of a person, so the eye never comes closer than that to anything. What is left
// and can be reached from a room's own standing point is walkable. Rooms join where the model has an open
// doorway wide enough to pass; where it has none (see README, "Walking inside a flat") each room is its own island.
//
// Everything is in the flat's own frame (metres, x east, z south, floor at y0), before the mirror of a copy.
import * as THREE from 'three';

const S = 0.08;            // cell size (m)
const BODY = 0.12;         // clearance kept from walls and furniture (m)
const LOW = 0.15, HIGH = 1.8;   // what stands between these heights above the floor is in the way
const SKIP = /^(Slab|Ceiling|Lobby|Floor_|Dado_)/;   // never obstacles: floors, lids, the lobby stub, wall tiling

const PLATE = /^Floor_([A-Za-z]*\d+)_([a-z]+)/;

/** root: the flat's scene; toLocal: Matrix4 from world to the flat's frame; stands: { roomKey: [x, z] } where each room is entered.
 *  Open ground has no floor plates: give `opts.box` ([x0, z0, x1, z1]) and `opts.y0` (floor height) instead, and the
 *  walkable ground is what can be reached from the `stands`; `opts.visibleOnly` leaves hidden objects out. */
function* walkSteps(root, toLocal = new THREE.Matrix4(), stands = {}, opts = {}) {
  const plates = [], solids = [];
  const visit = (o, plate, skip) => {
    if (opts.visibleOnly && !o.visible) return;
    if (o.userData?.noWalk) return;   // stand-ins that are drawn in place of something already on the map (lib/cars.js)
    const pm = PLATE.exec(o.name || '');
    if (pm) plate = pm[1];
    if (!plate && SKIP.test(o.name || '')) skip = true;
    if (o.isMesh && o.geometry?.attributes?.position) { if (plate) plates.push([o, plate]); else if (!skip) solids.push(o); }
    for (const c of o.children) visit(c, plate, skip);
  };
  visit(root, null, false);
  // where each mesh stands now: the build may run on over later frames, when the model has been moved
  const mat = new Map(); for (const o of [...plates.map((q) => q[0]), ...solids]) mat.set(o, new THREE.Matrix4().multiplyMatrices(toLocal, o.matrixWorld));
  if (!plates.length && !opts.box) return null;

  const M = new THREE.Matrix4(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const box = new THREE.Box3(), tb = new THREE.Box3();
  if (opts.box) box.set(new THREE.Vector3(opts.box[0], opts.y0, opts.box[1]), new THREE.Vector3(opts.box[2], opts.y0, opts.box[3]));
  else for (const [o] of plates) { tb.setFromObject(o).applyMatrix4(toLocal); box.union(tb); }
  const y0 = box.max.y, x0 = box.min.x - 0.3, z0 = box.min.z - 0.3;
  const nx = Math.ceil((box.max.x + 0.3 - x0) / S), nz = Math.ceil((box.max.z + 0.3 - z0) / S);
  const room = new Int8Array(nx * nz).fill(-1), solid = new Uint8Array(nx * nz), keys = [];

  // every triangle of a mesh, sampled finely enough that no cell under it is missed
  const eachSample = (o, fn, lo, hi, t0, t1) => {
    M.copy(mat.get(o));
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    for (let t = t0; t + 2 < t1; t += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(M);
      b.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(M);
      c.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(M);
      if ((a.y < lo && b.y < lo && c.y < lo) || (a.y > hi && b.y > hi && c.y > hi)) continue;
      if (e1.subVectors(b, a).cross(e2.subVectors(c, a)).length() < 1e-5) continue;   // slivers left by the modeller across openings cover no floor
      const k = Math.min(160, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (S * 0.55))));
      for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
        const u = i / k, v = j / k;
        p.set(a.x + (b.x - a.x) * u + (c.x - a.x) * v, a.y + (b.y - a.y) * u + (c.y - a.y) * v, a.z + (b.z - a.z) * u + (c.z - a.z) * v);
        fn(p);
      }
    }
  };
  // a mesh in runs of triangles, with a pause after each run: a long build can be spread over several frames
  const RUN = 3600;
  const inRuns = function* (o, fn, lo = -Infinity, hi = Infinity) { const n = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count; for (let t = 0; t < n; t += RUN) { eachSample(o, fn, lo, hi, t, Math.min(n, t + RUN)); if (t + RUN < n) yield; } };
  const cell = (x, z) => { const i = Math.floor((x - x0) / S), j = Math.floor((z - z0) / S); return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i; };
  for (const [o, key] of plates) { let k = keys.indexOf(key); if (k < 0) { k = keys.length; keys.push(key); } yield* inRuns(o, (q) => { const ci = cell(q.x, q.z); if (ci >= 0) room[ci] = k; }); }
  for (const o of solids) {
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    tb.copy(o.geometry.boundingBox).applyMatrix4(mat.get(o));
    if (tb.max.y < y0 + LOW || tb.min.y > y0 + HIGH || tb.max.x < x0 || tb.max.z < z0 || tb.min.x > x0 + nx * S || tb.min.z > z0 + nz * S) continue;
    yield* inRuns(o, (q) => { const h = q.y - y0; if (h < LOW || h > HIGH) return; const ci = cell(q.x, q.z); if (ci >= 0) solid[ci] = 1; }, y0 + LOW, y0 + HIGH);
  }

  yield;
  // grow what is in the way by a person's half-width
  const r = Math.ceil(BODY / S), disk = [];
  for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (Math.hypot(di, dj) * S <= BODY + S * 0.5) disk.push([di, dj]);
  const blocked = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (solid[j * nx + i]) for (const [di, dj] of disk) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < nx && jj < nz) blocked[jj * nx + ii] = 1; }
  // the outer ring is never floor, so the walk cannot leave the grid
  for (let i = 0; i < nx; i++) { blocked[i] = 1; blocked[(nz - 1) * nx + i] = 1; }
  for (let j = 0; j < nz; j++) { blocked[j * nx] = 1; blocked[j * nx + nx - 1] = 1; }

  // walkable = not blocked and reachable from the place where a room is entered: the free cell of that room nearest its standing point
  const free = new Uint8Array(nx * nz), start = {};   // free: 0, or the number of the island of floor the cell belongs to
  let islands = 0;
  const flood = (ci) => { if (free[ci]) return; const id = ++islands, st = [ci]; free[ci] = id;
    while (st.length) { const q = st.pop(); for (const d of [-1, 1, -nx, nx]) { const t = q + d; if (t < 0 || t >= nx * nz || blocked[t] || free[t]) continue; free[t] = id; st.push(t); } } };   // the blocked outer ring keeps a step from wrapping round a row end
  keys.forEach((key, k) => {
    let sx = 0, sz = 0, n = 0; for (let q = 0; q < nx * nz; q++) if (room[q] === k) { sx += q % nx; sz += Math.floor(q / nx); n++; }
    const want = stands[key] ? [(stands[key][0] - x0) / S, (stands[key][1] - z0) / S] : [sx / n, sz / n];
    let best = -1, bd = 1e9; for (let q = 0; q < nx * nz; q++) if (room[q] === k && !blocked[q]) { const d = Math.hypot((q % nx) + 0.5 - want[0], Math.floor(q / nx) + 0.5 - want[1]); if (d < bd) { bd = d; best = q; } }
    if (best >= 0) { flood(best); start[key] = [x0 + ((best % nx) + 0.5) * S, z0 + (Math.floor(best / nx) + 0.5) * S]; }
  });
  // standing points off the plates (open ground): the nearest free cell within 2 m
  for (const key of Object.keys(stands)) {
    if (start[key] || keys.includes(key)) continue;
    const wi = Math.floor((stands[key][0] - x0) / S), wj = Math.floor((stands[key][1] - z0) / S), R = Math.ceil(2 / S);
    let best = -1, bd = 1e9;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const i = wi + di, j = wj + dj; if (i < 0 || j < 0 || i >= nx || j >= nz || blocked[j * nx + i]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = j * nx + i; } }
    if (best >= 0) { flood(best); start[key] = [x0 + ((best % nx) + 0.5) * S, z0 + (Math.floor(best / nx) + 0.5) * S]; }
  }
  let area = 0; for (let q = 0; q < nx * nz; q++) if (free[q]) area++; area *= S * S;

  const isFree = (x, z) => { const ci = cell(x, z); return ci >= 0 && free[ci] > 0; };
  const centre = (ci) => [x0 + ((ci % nx) + 0.5) * S, z0 + (Math.floor(ci / nx) + 0.5) * S];
  /** the walkable spot nearest to a point, within `reach` metres (null when there is none); with `from` ([x, z]) only spots that can be walked to from there */
  const nearest = (x, z, reach = 1.2, from = null) => {
    const fc = from ? cell(from[0], from[1]) : -1, id = fc >= 0 ? free[fc] : 0, c0 = cell(x, z);
    if (c0 >= 0 && free[c0] && (!id || free[c0] === id)) return [x, z];
    const ci0 = Math.max(0, Math.min(nx - 1, Math.floor((x - x0) / S))), cj0 = Math.max(0, Math.min(nz - 1, Math.floor((z - z0) / S))), R = Math.ceil(reach / S);
    let best = -1, bd = 1e9;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const i = ci0 + di, j = cj0 + dj; if (i < 0 || j < 0 || i >= nx || j >= nz) continue; const f = free[j * nx + i]; if (!f || (id && f !== id)) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = j * nx + i; } }
    return best < 0 || Math.sqrt(bd) * S > reach ? null : centre(best);
  };
  /** nothing in the way on the straight line between two walkable points */
  const clear = (ax, az, bx, bz) => { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (S * 0.5))); for (let i = 0; i <= n; i++) if (!isFree(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false; return true; };
  /** one step with sliding: the full move, else along x, else along z; returns the new position */
  const step = (x, z, dx, dz) => (isFree(x + dx, z + dz) ? [x + dx, z + dz] : dx && isFree(x + dx, z) ? [x + dx, z] : dz && isFree(x, z + dz) ? [x, z + dz] : [x, z]);
  /** the way from one walkable point to another, as a few straight legs ([[x, z], ...], without the start); null if there is none */
  const path = (ax, az, bx, bz) => {
    const from = cell(ax, az), to = cell(bx, bz); if (from < 0 || to < 0 || !free[from] || !free[to]) return null;
    if (clear(ax, az, bx, bz)) return [[bx, bz]];
    const N = nx * nz, g = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const ti = to % nx, tj = Math.floor(to / nx), h = (q) => Math.hypot((q % nx) - ti, Math.floor(q / nx) - tj);
    const heap = [[h(from), from]]; g[from] = 0;   // binary heap on [f, cell]
    const pushH = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const pa = (i - 1) >> 1; if (heap[pa][0] <= heap[i][0]) break; [heap[pa], heap[i]] = [heap[i], heap[pa]]; i = pa; } };
    const popH = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, rr = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [, q] = popH(); if (done[q]) continue; done[q] = 1; if (q === to) break;
      const i = q % nx;
      for (const [di, dj, w] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]]) {
        if ((di < 0 && i === 0) || (di > 0 && i === nx - 1)) continue;
        const t = q + di + dj * nx; if (t < 0 || t >= N || !free[t] || done[t]) continue;
        if (di && dj && (!free[q + di] || !free[q + dj * nx])) continue;   // no cutting of corners
        const ng = g[q] + w; if (ng < g[t]) { g[t] = ng; prev[t] = q; pushH([ng + h(t), t]); }
      }
    }
    if (!done[to]) return null;
    const cells = []; for (let q = to; q !== -1 && q !== from; q = prev[q]) cells.push(q); cells.reverse();
    // straighten: keep only the corners that are needed
    const pts = cells.map(centre); pts[pts.length - 1] = [bx, bz];
    const out = []; let cx = ax, cz = az, i = 0;
    while (i < pts.length) { let j = pts.length - 1; while (j > i && !clear(cx, cz, pts[j][0], pts[j][1])) j--; out.push(pts[j]); [cx, cz] = pts[j]; i = j + 1; }
    return out;
  };
  /** key of the room whose floor is under a point (null in a doorway or off the plates) */
  const roomAt = (x, z) => { const ci = cell(x, z); return ci >= 0 && room[ci] >= 0 ? keys[room[ci]] : null; };

  return { S, x0, z0, nx, nz, y0, free, room, keys, area, solid, blocked, start, isFree, nearest, clear, step, path, roomAt };
}

/** the walk map of a model, worked out in one go */
export function buildWalkMap(...a) { const g = walkSteps(...a); let r; do r = g.next(); while (!r.done); return r.value; }
/**
 * the same, a few milliseconds at a time between frames, so that it is ready before anyone steps in
 * and no frame waits for it; finish() completes what is left at once and returns the map
 */
export function buildWalkMapIdle(...a) {
  const g = walkSteps(...a); let value, done = false, timer = 0;
  const run = (ms) => { const t = performance.now(); while (!done) { const r = g.next(); if (r.done) { done = true; value = r.value; } else if (performance.now() - t > ms) break; } };
  const tick = () => { run(6); if (!done) timer = setTimeout(tick, 20); };
  timer = setTimeout(tick, 0);
  return { get done() { return done; }, finish() { clearTimeout(timer); run(Infinity); return value; } };
}
