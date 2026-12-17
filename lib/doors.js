// The entrance doors of the flats, hung here rather than in the model so that they can stand shut and be opened for
// the visitor: on every flat floor, for every flat, a frame in the doorway, a leaf on its hinge with a lever handle,
// and a number plate on the lobby face. The model leaves these leaves out (tools/dadamiya/build.py, entry_doors).
//
// project.entryDoors = { h: 2.1, wall: 0.4, list: { <type>: { hinge: [x, z], end: [x, z], in: [dx, dz] } }, number(level, flat) }
//   hinge, end: the two jambs of the doorway of the unmirrored flat of that type, on the wall's centre line
//   in: the way into the flat. A mirrored flat mirrors all three.
import * as THREE from 'three';
import gsap from 'gsap';

const std = (o) => new THREE.MeshStandardMaterial(o);

export function createDoors({ scene, building, project, levels, flats, dirty }) {
  const cfg = project.entryDoors; if (!cfg?.list || !flats?.length) return null;
  const H = cfg.h ?? 2.1, WALL = cfg.wall ?? 0.4, T = 0.045;
  const root = new THREE.Group(); root.name = 'EntryDoors'; scene.add(root);
  const stop = new THREE.Group(); stop.name = 'DoorStops'; building.add(stop);   // unseen: a shut door is not walked through
  const M = {
    leaf: std({ color: 0x6f4d31, roughness: 0.55 }), frame: std({ color: 0x3f2c1d, roughness: 0.6 }),
    steel: std({ color: 0xc9ccd0, roughness: 0.3, metalness: 0.9 }), unseen: new THREE.MeshBasicMaterial({ visible: false }),
  };
  const box = (g, mat, x0, x1, y0, y1, z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.add(m); return m; };
  const plate = (txt) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#1d1f22'; x.fillRect(0, 0, 256, 128); x.strokeStyle = '#c8a25a'; x.lineWidth = 5; x.strokeRect(7, 7, 242, 114);
    x.fillStyle = '#f1e7d2'; x.font = '600 76px Georgia, "Times New Roman", serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 128, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  };
  const doors = {}, groups = {};   // 'level|flat key' -> door record; level -> group
  for (const lv of levels) {
    const lg = new THREE.Group(); lg.position.y = lv.y; root.add(lg); groups[lv.key] = lg;
    for (const f of flats) {
      const d = cfg.list[f.type]; if (!d) continue;
      const hx = d.hinge[0] * f.sx, hz = d.hinge[1] * f.sz, ex = d.end[0] * f.sx - hx, ez = d.end[1] * f.sz - hz, w = Math.hypot(ex, ez);
      const ix = d.in[0] * f.sx, iz = d.in[1] * f.sz, phi = Math.atan2(-ez, ex);
      const fr = new THREE.Group(); fr.position.set(hx, 0, hz); fr.rotation.y = phi; lg.add(fr);
      // local frame: X from the hinge to the other jamb, Z across the wall
      box(fr, M.frame, 0, 0.03, 0, H, -WALL / 2 - 0.012, WALL / 2 + 0.012); box(fr, M.frame, w - 0.03, w, 0, H, -WALL / 2 - 0.012, WALL / 2 + 0.012); box(fr, M.frame, 0, w, H - 0.03, H + 0.02, -WALL / 2 - 0.012, WALL / 2 + 0.012);
      box(fr, M.steel, 0.03, w - 0.03, -0.004, 0.006, -WALL / 2, WALL / 2);   // threshold
      const pv = new THREE.Group(); pv.position.set(0.035, 0, 0); fr.add(pv);
      const lw = w - 0.07; box(pv, M.leaf, 0, lw, 0.008, H - 0.035, -T / 2, T / 2);
      // local +Z in the world is (sin phi, cos phi): the lobby is on the side away from `in`
      const out = Math.sin(phi) * -ix + Math.cos(phi) * -iz > 0 ? 1 : -1;
      for (const s of [1, -1]) { box(pv, M.steel, lw - 0.11, lw - 0.05, 0.97, 1.09, s * (T / 2), s * (T / 2 + 0.012)); box(pv, M.steel, lw - 0.2, lw - 0.06, 1.035, 1.055, s * (T / 2 + 0.04), s * (T / 2 + 0.056)); box(pv, M.steel, lw - 0.085, lw - 0.065, 1.035, 1.055, s * (T / 2 + 0.012), s * (T / 2 + 0.05)); }
      const no = cfg.number ? cfg.number(lv.key, f) : null;
      if (no) { const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), plate(String(no))); pm.position.set(lw / 2, 1.58, out * (T / 2 + 0.003)); pm.rotation.y = out > 0 ? 0 : Math.PI; pv.add(pm); }
      // the leaf swings into the flat: which way round that is depends on the mirroring
      const swing = out;   // a positive turn carries the leaf towards local -Z: into the flat when the lobby is on +Z
      const blk = box(stop, M.unseen, -0.02, w + 0.02, 0, H, -0.12, 0.12); blk.position.set(hx + ex / 2, lv.y + H / 2, hz + ez / 2); blk.rotation.y = phi; blk.name = 'DoorStop';
      const cx = hx + ex / 2, cz = hz + ez / 2;
      doors[lv.key + '|' + f.key] = { pv, blk, swing, open: 0, no, y: lv.y, c: [cx, cz], in: [ix, iz], w,
        stand: [cx - ix * (WALL / 2 + 1.15), cz - iz * (WALL / 2 + 1.15)], inside: [cx + ix * (WALL / 2 + 1.0), cz + iz * (WALL / 2 + 1.0)] };
    }
  }
  const setA = (r, a) => { r.open = a; r.pv.rotation.y = r.swing * a * 1.72; dirty(); };
  const v3 = new THREE.Vector3();
  return {
    group: root,
    info(level, key) { const r = doors[level + '|' + key]; return r ? { c: r.c, in: r.in, stand: r.stand, inside: r.inside, open: r.open > 0.5, no: r.no, y: r.y } : null; },
    open(level, key, dur = 1.1) { const r = doors[level + '|' + key]; if (!r) return Promise.resolve(); gsap.killTweensOf(r); const o = { a: r.open };
      return new Promise((res) => gsap.to(o, { a: 1, duration: dur * (1 - r.open) + 0.01, ease: 'power2.inOut', onUpdate: () => setA(r, o.a), onComplete: res })); },
    /** every door shut again (all of them, or all but one) */
    shut(except = null) { for (const [k, r] of Object.entries(doors)) if (k !== except && r.open) { gsap.killTweensOf(r); setA(r, 0); } },
    setOpen(level, key, v) { const r = doors[level + '|' + key]; if (r) setA(r, v ? 1 : 0); },
    /** is this door under a screen position, and near enough to reach for? */
    under(camera, el, cx, cy, level, key) {
      const r = doors[level + '|' + key]; if (!r || !root.visible) return false;
      if (Math.hypot(camera.position.x - r.c[0], camera.position.z - r.c[1]) > 5) return false;
      const b = el.getBoundingClientRect(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      const px = -r.in[1], pz = r.in[0];
      for (const s of [-1, 1]) for (const h of [0, H]) { v3.set(r.c[0] + px * s * r.w / 2, r.y + h, r.c[1] + pz * s * r.w / 2).project(camera); if (v3.z > 1) return false;
        const X = b.left + (v3.x + 1) / 2 * b.width, Y = b.top + (1 - v3.y) / 2 * b.height; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
      return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
    },
    /** shown with the solid building; in a cut-away only up to the floor that is cut */
    update({ solid, cutAbove }) { let ch = root.visible !== solid; root.visible = solid; for (const [k, g] of Object.entries(groups)) { const v = !cutAbove?.(k); if (g.visible !== v) { g.visible = v; ch = true; } } if (ch) dirty(); },
  };
}
