// The lifts of a building, built here rather than in the model so that they can move: at every landing a granite
// surround with a steel reveal, a call button and a floor indicator over two sliding doors; in each shaft one car
// (steel walls, lit ceiling, handrails, control panel) that travels between the floors. The model only has the
// doorway cut in the shaft wall (tools/dadamiya/build.py, lift_doors).
//
// project.lifts = { door: 0.9, list: [{ id, face, dir, z, depth, width }] }
//   face: x of the shaft wall's lobby face · dir: +1 / -1, the way from the lobby into the shaft along x
//   z: centre of the doorway · depth, width: clear size of the shaft behind the wall · wall: its thickness
// Everything is laid out in a local frame: X from the lobby face into the shaft, Z across the doorway, Y up.
import * as THREE from 'three';
import gsap from 'gsap';

const DOOR_H = 2.1, CAR_H = 2.32;
const std = (o) => new THREE.MeshStandardMaterial(o);

export function createLifts({ scene, building, project, levels, dirty }) {
  const cfg = project.lifts; if (!cfg?.list?.length) return null;
  const W = cfg.door ?? 0.9, T = cfg.wall ?? 0.2;
  const root = new THREE.Group(); root.name = 'Lifts'; scene.add(root);
  const stop = new THREE.Group(); stop.name = 'LiftStops'; building.add(stop);   // unseen: keeps the walk maps out of the shafts
  const M = {
    granite: std({ color: 0x2a2a2c, roughness: 0.25, metalness: 0.1 }),
    steel: std({ color: 0xb4b8bc, roughness: 0.34, metalness: 0.85 }),
    door: std({ color: 0xc3c6c9, roughness: 0.28, metalness: 0.9 }),
    panel: std({ color: 0xd9d6cf, roughness: 0.5, metalness: 0.2 }),
    floor: std({ color: 0x4a4744, roughness: 0.45 }),
    ceil: std({ color: 0xeeeeea, roughness: 0.8 }),
    lamp: std({ color: 0xffffff, emissive: 0xfff3dc, emissiveIntensity: 1.6 }),
    rail: std({ color: 0xdcdfe2, roughness: 0.2, metalness: 1 }),
    off: std({ color: 0x55585c, roughness: 0.4, metalness: 0.6, emissive: 0xffb04a, emissiveIntensity: 0 }),
    unseen: new THREE.MeshBasicMaterial({ visible: false }),
  };
  const box = (g, mat, x0, x1, y0, y1, z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.add(m); return m; };
  const short = (k) => (k === levels[0].key ? 'G' : String(parseInt(k.replace(/\D/g, ''), 10) || k));
  // a small drawn display: the floor the car is at, an arrow while it moves
  const display = () => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const draw = (txt, dir) => { const x = c.getContext('2d'); x.fillStyle = '#0b0c0d'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#ff9a2e'; x.font = 'bold 46px ui-monospace, Menlo, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(txt, dir ? 80 : 64, 34); if (dir) { x.beginPath(); if (dir > 0) { x.moveTo(30, 14); x.lineTo(46, 46); x.lineTo(14, 46); } else { x.moveTo(30, 50); x.lineTo(46, 18); x.lineTo(14, 18); } x.fill(); } t.needsUpdate = true; };
    return { tex: t, draw };
  };
  // the car's control panel: one round button per floor, the chosen one lit
  const buttons = () => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 384; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const draw = (lit) => { const x = c.getContext('2d'); x.fillStyle = '#9da1a5'; x.fillRect(0, 0, 128, 384); x.font = 'bold 26px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const ks = [...levels].reverse(); ks.forEach((l, i) => { const cx = i % 2 ? 90 : 38, cy = 50 + Math.floor(i / 2) * 78, on = l.key === lit;
        x.beginPath(); x.arc(cx, cy, 25, 0, Math.PI * 2); x.fillStyle = on ? '#ffb04a' : '#e9eaeb'; x.fill(); x.lineWidth = 3; x.strokeStyle = on ? '#c46a00' : '#6d7175'; x.stroke(); x.fillStyle = '#1c1d1f'; x.fillText(short(l.key), cx, cy + 1); });
      t.needsUpdate = true; };
    return { tex: t, draw };
  };

  const lifts = {};
  for (const L of cfg.list) {
    const g = new THREE.Group(); g.position.set(L.face, 0, L.z); if (L.dir < 0) g.rotation.y = Math.PI; root.add(g);
    const sg = new THREE.Group(); sg.position.copy(g.position); sg.rotation.copy(g.rotation); stop.add(sg);
    const D = L.depth, H = L.width / 2, ind = display(), cop = buttons(), half = W / 2;
    const indMat = new THREE.MeshBasicMaterial({ map: ind.tex }), copMat = new THREE.MeshBasicMaterial({ map: cop.tex });
    const landings = {};
    for (const lv of levels) {
      const lg = new THREE.Group(); lg.position.y = lv.y; g.add(lg);
      // granite surround on the lobby face, steel lining in the reveal
      box(lg, M.granite, -0.03, 0, 0, DOOR_H, half, half + 0.2); box(lg, M.granite, -0.03, 0, 0, DOOR_H, -half - 0.2, -half); box(lg, M.granite, -0.03, 0, DOOR_H, DOOR_H + 0.34, -half - 0.2, half + 0.2);
      box(lg, M.steel, -0.035, T + 0.01, 0, DOOR_H, half - 0.025, half); box(lg, M.steel, -0.035, T + 0.01, 0, DOOR_H, -half, -half + 0.025); box(lg, M.steel, -0.035, T + 0.01, DOOR_H - 0.025, DOOR_H, -half, half);
      box(lg, M.steel, 0, T + 0.045, -0.03, 0.004, -half, half);   // sill, up to the car: any further and it sweeps through the car as it passes
      // floor indicator over the door, call plate on the jamb
      const im = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), indMat); im.position.set(-0.034, DOOR_H + 0.17, 0); im.rotation.y = -Math.PI / 2; lg.add(im);
      box(lg, M.steel, -0.04, -0.03, 0.98, 1.22, half + 0.06, half + 0.15);
      const btn = std({ color: 0x55585c, roughness: 0.4, metalness: 0.6, emissive: 0xffb04a, emissiveIntensity: 0 });
      box(lg, btn, -0.046, -0.04, 1.075, 1.125, half + 0.08, half + 0.13);
      // landing doors: two leaves that part to the sides, behind the wall
      const a = box(lg, M.door, T + 0.008, T + 0.035, 0, DOOR_H, 0, half + 0.01), b = box(lg, M.door, T + 0.008, T + 0.035, 0, DOOR_H, -half - 0.01, 0);
      box(sg, M.unseen, T * 0.3, T * 0.6, lv.y, lv.y + DOOR_H, -half, half);
      landings[lv.key] = { doors: [a, b], btn };
    }
    // the car
    const car = new THREE.Group(); g.add(car);
    const x0 = T + 0.09, x1 = T + D - 0.06, h = H - 0.06;
    box(car, M.floor, x0, x1, -0.05, 0, -h, h);
    box(car, M.steel, T + 0.05, x0 + 0.21, -0.03, 0.004, -half, half);   // the car's own sill, which travels with it
    box(car, M.steel, x1 - 0.03, x1, 0, CAR_H, -h, h); box(car, M.steel, x0, x1, 0, CAR_H, h - 0.03, h); box(car, M.steel, x0, x1, 0, CAR_H, -h, -h + 0.03);
    box(car, M.panel, x1 - 0.04, x1 - 0.03, 1.0, 2.05, -h + 0.2, h - 0.2);                                  // light panel on the back wall
    box(car, M.steel, x0, x0 + 0.03, 0, CAR_H, half, h); box(car, M.steel, x0, x0 + 0.03, 0, CAR_H, -h, -half); box(car, M.steel, x0, x0 + 0.03, DOOR_H, CAR_H, -half, half);
    box(car, M.granite, x0 + 0.03, x1 - 0.03, 0, 0.1, h - 0.04, h - 0.03); box(car, M.granite, x0 + 0.03, x1 - 0.03, 0, 0.1, -h + 0.03, -h + 0.04); box(car, M.granite, x1 - 0.04, x1 - 0.03, 0, 0.1, -h, h);
    box(car, M.ceil, x0, x1, CAR_H, CAR_H + 0.04, -h, h); box(car, M.lamp, x0 + 0.35, x1 - 0.35, CAR_H - 0.015, CAR_H, -h + 0.3, h - 0.3);
    const lamp = new THREE.PointLight(0xfff1dc, 5, 5, 1.6); lamp.position.set((x0 + x1) / 2, CAR_H - 0.35, 0); car.add(lamp);
    // handrails on the back and side walls
    box(car, M.rail, x1 - 0.1, x1 - 0.065, 0.88, 0.915, -h + 0.25, h - 0.25);
    for (const s of [-1, 1]) { box(car, M.rail, x0 + 0.45, x1 - 0.3, 0.88, 0.915, s * (h - 0.1), s * (h - 0.065)); for (const xx of [x0 + 0.55, x1 - 0.4]) box(car, M.rail, xx, xx + 0.03, 0.885, 0.91, s * (h - 0.07), s * (h - 0.03)); }
    // control panel on the return beside the door, the floor display over the door
    const cm = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.51), copMat); cm.position.set(x0 + 0.034, 1.22, (half + h) / 2); cm.rotation.y = Math.PI / 2; car.add(cm);
    box(car, M.steel, x0 + 0.03, x0 + 0.033, 0.93, 1.5, (half + h) / 2 - 0.11, (half + h) / 2 + 0.11);
    const im2 = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), indMat); im2.position.set(x0 + 0.034, DOOR_H + 0.11, 0); im2.rotation.y = Math.PI / 2; car.add(im2);
    const ca = box(car, M.door, x0 - 0.045, x0 - 0.015, 0, DOOR_H, 0, half + 0.01), cb = box(car, M.door, x0 - 0.045, x0 - 0.015, 0, DOOR_H, -half - 0.01, 0);
    const rec = { L, g, car, lamp, landings, carDoors: [ca, cb], ind, cop, level: levels[0].key, open: 0, busy: false,
      // world points: where a person stands in the car, and just inside the doorway
      stand: [L.face + L.dir * (T + D * 0.5), L.z], sill: [L.face + L.dir * 0.1, L.z] };
    ind.draw('G', 0); cop.draw(null);
    lifts[L.id] = rec; setDoors(rec, 0);
  }
  function setDoors(r, d) {
    r.open = d; const half = W / 2, off = (half / 2) + d * (half + 0.02);
    const set = (pair) => { pair[0].position.z = off; pair[1].position.z = -off; };
    set(r.carDoors);
    for (const [k, l] of Object.entries(r.landings)) { const here = k === r.level; const o = here ? off : half / 2; l.doors[0].position.z = o; l.doors[1].position.z = -o; }
    dirty();
  }
  const yOf = (k) => levels.find((l) => l.key === k)?.y ?? 0;
  const slide = (r, to, dur = 0.9) => new Promise((res) => { const o = { d: r.open }; if (Math.abs(to - r.open) < 0.01) { res(); return; } gsap.to(o, { d: to, duration: dur, ease: 'power2.inOut', onUpdate: () => setDoors(r, o.d), onComplete: res }); });
  // the car travels with its doors shut; the displays count the floors it passes
  const travel = (r, level, onY) => new Promise((res) => {
    const y0 = r.car.position.y, y1 = yOf(level); if (Math.abs(y1 - y0) < 0.01) { r.level = level; r.ind.draw(short(level), 0); res(); return; }
    const o = { y: y0 }, dir = Math.sign(y1 - y0), n = Math.abs(y1 - y0) / 2.7;
    gsap.to(o, { y: y1, duration: Math.max(1.6, 0.6 + n * 1.05), ease: 'sine.inOut', onUpdate: () => {
      r.car.position.y = o.y; let near = levels[0]; for (const l of levels) if (Math.abs(l.y - o.y) < Math.abs(near.y - o.y)) near = l;
      if (near.key !== r.level) { r.level = near.key; }
      r.ind.draw(short(near.key), dir); onY?.(o.y); dirty(); },
      onComplete: () => { r.level = level; r.car.position.y = y1; r.ind.draw(short(level), 0); onY?.(y1); dirty(); res(); } });
  });
  // the residents' name board of the entrance lobby: a framed board, floors by wing, the name slots left empty
  if (project.nameBoard) {
    const nb = project.nameBoard, c = document.createElement('canvas'); c.width = 1024; c.height = 560; const x = c.getContext('2d');
    x.fillStyle = '#1d1e20'; x.fillRect(0, 0, 1024, 560); x.fillStyle = '#d9b36a'; x.textAlign = 'center'; x.font = '600 54px Georgia, serif'; x.fillText(nb.title, 512, 74);
    x.font = '500 24px system-ui, sans-serif'; x.fillStyle = '#b9b4a8'; x.fillText('RESIDENTS', 512, 112);
    const rows = [...levels].slice(1).reverse();
    for (const [wi, wing] of ['WING A', 'WING B'].entries()) { const ox = 40 + wi * 492; x.fillStyle = '#d9b36a'; x.font = '600 26px system-ui, sans-serif'; x.textAlign = 'left'; x.fillText(wing, ox, 160);
      rows.forEach((l, ri) => { const y = 176 + ri * 72; x.fillStyle = '#b9b4a8'; x.font = '600 22px system-ui, sans-serif'; x.fillText(short(l.key), ox, y + 40);
        for (let k = 0; k < 6; k++) { x.fillStyle = '#e9e6df'; x.fillRect(ox + 34 + k * 70, y + 14, 62, 40); } }); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    // hung on the wall the lobby really has: found by looking from the middle of the lobby along nb.dir
    building.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(nb.from[0], nb.y, nb.from[1]), new THREE.Vector3(nb.dir[0], 0, nb.dir[1]).normalize(), 0.05, 6);
    const hit = ray.intersectObject(building, true).find((h) => h.object.visible && h.object.material?.visible !== false), d = (hit ? hit.distance : 1.5) - 0.02;
    const g = new THREE.Group(); g.position.set(nb.from[0] + nb.dir[0] * d, nb.y, nb.from[1] + nb.dir[1] * d); g.rotation.y = Math.atan2(-nb.dir[0], -nb.dir[1]); root.add(g);
    const w = nb.w ?? 1.6, hh = w * 560 / 1024;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, hh + 0.08, 0.03), M.steel));
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: t })); pm.position.z = 0.017; g.add(pm);
  }
  const api = {
    ids: Object.keys(lifts),
    info: (id) => { const r = lifts[id]; return r && { level: r.level, open: r.open, busy: r.busy, stand: r.stand, sill: r.sill, y: r.car.position.y, dir: r.L.dir }; },
    /** put a car at a floor at once, doors shut (or open) */
    setAt(id, level, open = false) { const r = lifts[id]; if (!r || r.busy) return; gsap.killTweensOf(r); r.level = level; r.car.position.y = yOf(level); r.ind.draw(short(level), 0); r.cop.draw(null); for (const l of Object.values(r.landings)) l.btn.emissiveIntensity = 0; setDoors(r, open ? 1 : 0); },
    /** call the car to a landing: the button lights, the car comes, the doors open */
    async call(id, level) { const r = lifts[id]; if (!r || r.busy) return; r.busy = true; const b = r.landings[level]?.btn; if (b) b.emissiveIntensity = 2; dirty();
      try { if (r.level !== level) { await slide(r, 0); await travel(r, level); } await slide(r, 1); } finally { if (b) b.emissiveIntensity = 0; r.busy = false; dirty(); } },
    /** ride to a floor: doors close, the car goes (onY: its floor height, every frame), doors open */
    async ride(id, level, onY) { const r = lifts[id]; if (!r || r.busy) return; r.busy = true; r.cop.draw(level); dirty();
      try { await slide(r, 0); await travel(r, level, onY); await slide(r, 1); } finally { r.cop.draw(null); r.busy = false; dirty(); } },
    async close(id) { const r = lifts[id]; if (!r || r.busy) return; r.busy = true; try { await slide(r, 0); } finally { r.busy = false; } },
    setVisible(v) { if (root.visible !== v) { root.visible = v; dirty(); } },
    group: root,
  };
  return api;
}
