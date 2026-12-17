'use client';
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import * as THREE from 'three';
import { gsap } from 'gsap';
import { getProject } from '@/lib/projects';
import { createProjectStage } from '@/lib/projectStage';
import { cardFor } from '@/components/FinishStudio';
import { showroomViews, unitOrbit, levelOrbit, facadeLevelOrbit, fromOrbit, exteriorHotspots, SHOWROOM_GAPS, sqft } from '@/lib/showroom';
import { FLAT_COLORS } from '../lib/flatColors.js';
import { sunTimes, dayOfYear } from '@/lib/atmosphere';
import SunClock from '@/components/SunClock';
import ThumbSticks from './ThumbSticks';
import PanoView from '@/components/PanoView';
import { stillUrl } from '@/lib/assetV.js';

// Full-screen 3D showroom for a Dadamiya project: free orbit with pinch / wheel zoom, camera
// presets, exterior / interior (furnished cut-away) toggle, hotspots with feature cards, flat-type
// switching (furnished unit dollhouses), floor-by-floor cut-away and exterior, a clock that puts the
// sun (and its shadows) where it stands at that hour, the surroundings lit after dark, exploded stack,
// fullscreen and share link. Reuses the GSAP tour's stage.
//
// The chrome is kept to one path: the bar at the bottom always holds the single next step (the flats,
// a flat, its rooms, the next room), the header holds outside / inside, the clock and "More". Every
// other tool (camera presets, floors, stills, 360°, spin, reset, share, fullscreen, help) sits in More.

const fmtTime = (h) => { const m = Math.round(h * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export { fmtTime };
const PIN_H = 1.5;

const Icon = ({ d, title }) => (<svg viewBox="0 0 24 24" aria-hidden={title ? undefined : true}>{title && <title>{title}</title>}<path d={d} /></svg>);
const IC = {
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  unfull: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
  sun: 'M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
  explode: 'M5 5h14v3H5zM5 10.5h14v3H5zM5 16h14v3H5z',
  floors: 'M3 8l9-4 9 4-9 4-9-4zM3 12l9 4 9-4M3 16l9 4 9-4',
  spin: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4',
  reset: 'M12 4a8 8 0 1 1-7.4 5M4 4v5h5',
  share: 'M16 6l-4-4-4 4M12 2v13M5 11v9h14v-9',
  photo: 'M4 8h3l1.5-2h7L17 8h3v11H4zM12 10.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  pano: 'M3 7c6 2.5 12 2.5 18 0v10c-6-2.5-12-2.5-18 0zM12 9v6',
  help: 'M9.2 9a3 3 0 1 1 4.3 2.7c-.9.5-1.5 1.1-1.5 2.1V15M12 18.5v.5M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19z',
  info: 'M12 11v6M12 7.5v.5M12 2.5a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19z',
  chev: 'M6 15l6-6 6 6',
  back: 'M15 5l-7 7 7 7',
  more: 'M5 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM19 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  place: 'M12 21s-6-5.5-6-10a6 6 0 1 1 12 0c0 4.5-6 10-6 10zM12 9.5v3',
  types: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  tour: 'M5 4v16M5 5h11l-2 3.5 2 3.5H5',
};

const fmtLen = (m, ft) => { if (!ft) return `${m.toFixed(2)} m`; const inch = Math.round(m / 0.0254); return `${Math.floor(inch / 12)}′ ${inch % 12}″`; };
const sessionHints = {};   // hints already shown, for browsers that refuse localStorage
// what was on screen stays for a moment after it is dismissed, so that it fades out instead of vanishing:
// [what to draw, true while it is on its way out]
const shown = (v) => v != null && v !== '' && v !== false;
function useLinger(v, ms = 180) {
  const [kept, setKept] = useState(v);
  useEffect(() => { if (shown(v)) { setKept(v); return undefined; } const t = setTimeout(() => setKept(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return shown(v) ? [v, false] : [kept, shown(kept)];
}

export default function Showroom({ slug }) {
  const p = getProject(slug);
  const root = useRef(null), stageEl = useRef(null), pinsEl = useRef({});
  const api = useRef(null);         // the project stage
  const cam = useRef(null);         // orbit parameters being rendered
  const tapFlat = useRef(null);     // opens the flat whose block was tapped (set on every render)
  const camTween = useRef(null), stTween = useRef(null), timeTween = useRef(null);
  const anchors = useRef({});       // hotspot id -> resolved [x, y, z]
  const home = useRef(null);        // orbit of the current preset (reset + zoom limits)
  const views = useMemo(() => showroomViews(p), [p]);
  const extPins = useMemo(() => exteriorHotspots(p), [p]);
  const floorPins = p.finish?.hotspots || [];
  const typY = p.levels.find((l) => l[0] === p.typical)[1];

  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState('exterior');    // exterior | interior | unit
  const [view, setView] = useState('facade');
  const [unit, setUnit] = useState(null);
  const [unitLoading, setUnitLoading] = useState(false);
  // flats by floor: on a floor that repeats the typical plan the flats stand as plain blocks until one is opened
  const flatLevels = p.flatLevels || null;
  const [intLevel, setIntLevel] = useState(p.typical);   // the floor the interior view is on
  const [flat, setFlat] = useState(null);               // the open flat: { type, sx, sz, key, at, side }
  const [rooms, setRooms] = useState([]);               // rooms of the open flat, from its model
  const [room, setRoom] = useState(null);               // room looked at (key), null = the whole flat
  const pendingRoom = useRef(null);
  const inside = useRef(false);                         // the camera stands inside a room: drag looks around
  const flats = useMemo(() => (flatLevels ? p.units.flatMap((u, i) => (p.finish?.copies || [[1, 1]]).map(([sx, sz]) => {
    const c = u.at || [(u.bounds.x[0] + u.bounds.x[1]) / 2, (u.bounds.z[0] + u.bounds.z[1]) / 2], x = c[0] * sx, z = c[1] * sz;
    return { type: u.id, sx, sz, key: `${u.id}:${sx},${sz}`, at: [x, z], side: `${z < 0 ? 'north' : 'south'}-${x < 0 ? 'west' : 'east'}`, color: FLAT_COLORS[i % FLAT_COLORS.length] };
  })) : []), [p, flatLevels]);
  const roomList = useMemo(() => {
    const NAME = { living: 'Living / dining', kitchen: 'Kitchen', bedroom: 'Bedroom', toilet: 'Toilet', alcove: 'Kitchen alcove', dining: 'Dining', study: 'Study', balcony: 'Balcony' };
    const ORDER = ['living', 'dining', 'kitchen', 'alcove', 'bedroom', 'study', 'toilet', 'balcony'];
    const rs = rooms.filter((r) => r.cat !== 'passage' && r.size[0] * r.size[1] > 1).sort((a, b) => (ORDER.indexOf(a.cat) + 99) % 99 - (ORDER.indexOf(b.cat) + 99) % 99 || b.size[0] * b.size[1] - a.size[0] * a.size[1]);
    const n = {}, tot = {}; rs.forEach((r) => { tot[r.cat] = (tot[r.cat] || 0) + 1; });
    return rs.map((r) => { n[r.cat] = (n[r.cat] || 0) + 1; const base = NAME[r.cat] || r.cat[0].toUpperCase() + r.cat.slice(1);
      return { ...r, label: tot[r.cat] > 1 ? `${base} ${n[r.cat]}` : base, walk: !!r.stand && r.clear >= 0.15 }; });
  }, [rooms]);
  // ground-floor walk: eye-level stops on the stilt (project.groundTour)
  const groundStops = p.groundTour || null;
  const [fade, setFade] = useState(false);              // a short dip to dark while stepping from one standing point to the next
  const hopT = useRef(null), pendingTrip = useRef(null);
  // step without gliding through the walls in between: dip, move, come back
  const hop = (move) => { clearTimeout(hopT.current); if (matchMedia('(prefers-reduced-motion: reduce)').matches) { move(); return; }
    setFade(true); hopT.current = setTimeout(() => { move(); hopT.current = setTimeout(() => setFade(false), 90); }, 190); };
  // a guided step from one standing point to another on the same floor: walked along the free floor when there
  // is a way of a sensible length (eased at both ends, the eye following the way and settling on the new view);
  // false when there is none, and the caller dips to dark instead. A drag stops it where the visitor then stands.
  const stroll = (map, from, at, sx, sz, to, { maxLen = 22 } = {}) => {
    const o = cam.current; if (!map || !from || !o || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const way = map.path(from[0], from[1], at[0], at[1]); if (!way) return false;
    const pts = [from, ...way, at], acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const len = acc[acc.length - 1]; if (len > maxLen) return false;
    const pos = (d) => { let i = 1; while (i < acc.length - 1 && acc[i] < d) i++; const a = pts[i - 1], b = pts[i], k = acc[i] - acc[i - 1] > 1e-6 ? (d - acc[i - 1]) / (acc[i] - acc[i - 1]) : 1; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const near = (a, ref) => { while (a - ref > Math.PI) a -= Math.PI * 2; while (ref - a > Math.PI) a += Math.PI * 2; return a; };
    camTween.current?.kill();
    const st = { u: 0 }, o0 = { ty: o.ty, phi: o.phi, fov: o.fov, r: o.r }, w = walk.current; let th = o.theta, tl = performance.now();
    home.current = { ...to };
    camTween.current = gsap.to(st, { u: 1, duration: Math.max(0.8, Math.min(4.2, 0.55 + len / 2.6)), ease: 'power2.inOut',
      onUpdate: () => {
        const now = performance.now(), dt = Math.min(0.05, (now - tl) / 1000); tl = now;
        const d = st.u * len, [x, z] = pos(d), [ax, az] = pos(Math.min(len, d + 1.4));
        // along the way while walking; over the last stretch the eye comes round to the new view
        let want = Math.hypot(ax - x, az - z) > 0.2 ? Math.atan2(-(az - z) * sz, -(ax - x) * sx) : th;
        const e = Math.max(0, Math.min(1, 1 - (len - d) / 1.8)), k = e * e * (3 - 2 * e);
        want = near(want, th); want += (near(to.theta, want) - want) * k;
        th += (want - th) * (1 - Math.exp(-dt * 7)); th += (near(to.theta, th) - th) * Math.max(0, (st.u - 0.9) / 0.1);
        o.tx = x * sx; o.tz = z * sz; o.theta = th;
        o.ty = o0.ty + (to.ty - o0.ty) * st.u; o.phi = o0.phi + (to.phi - o0.phi) * st.u; o.fov = o0.fov + (to.fov - o0.fov) * st.u; o.r = o0.r + (to.r - o0.r) * st.u;
        if (w && walk.current === w) { w.x = x; w.z = z; }
        push();
      } });
    return true;
  };
  const [stop, setStop] = useState(null);               // index of the stop stood at, null = not on the walk
  // the way in: from the entrance through the lobby and the lift to the door of one flat, a leg at a time
  // { key, type, sx, sz, level, leg }: leg 0 entrance, 1 lobby, 2 at the lift, 3 on the flat's floor, 4 at the flat
  const [trip, setTrip] = useState(null), tripRef = useRef(null), tripDoor = useRef(null), [tripGoing, setTripGoing] = useState(false), [tripPick, setTripPick] = useState(false), [doorSt, setDoorSt] = useState(null), doorTok = useRef(0), tripOpenRef = useRef(null);
  tripRef.current = trip;
  const [liftSt, setLiftSt] = useState(null);           // at the lift: null, calling, open, stepping, in, riding, arrived
  const [walkLevel, setWalkLevel] = useState(null);     // free walking on an upper floor (after leaving the guided way there)
  const yOf = useCallback((k) => (p.levels.find((l) => l[0] === k) || [0, 0])[1], [p]);
  // free walking inside the open flat: the eye moves over the flat's walkable floor (lib/walk.js)
  const walk = useRef(null);        // { map, x, z }: where the visitor stands, in the flat's own frame
  const walkPath = useRef(null), walkRaf = useRef(0), held = useRef(new Set()), walkFns = useRef({}), meEl = useRef(null);
  const vel = useRef({ f: 0, s: 0, t: 0, p: 0 });   // how fast the visitor is moving: forward, sideways, turning, along a tapped path (eased, never a standing start at full speed)
  const live = useRef({});          // what the input handlers need of the current render
  const [, setFoot] = useState(false);   // the ground stop stood at can be walked from (redraws the stick labels)
  const [tap, setTap] = useState(null);   // where the floor was tapped: a ripple at that spot
  const [level, setLevel] = useState(null);        // exterior x-ray cut at a level
  const [hour, setHour] = useState(p.hour ?? 11);             // local clock time (IST), hours
  const [doy, setDoy] = useState(() => dayOfYear());   // day of the year: the sun's path follows the season
  const [sunInfo, setSunInfo] = useState(null);       // { el, az, night } from the stage
  const [playing, setPlaying] = useState(false);     // time-lapse
  const [extLevel, setExtLevel] = useState(null);    // a storey picked out on the exterior
  const [floorMode, setFloorMode] = useState('out'); // floors sheet: from outside | cut away
  const [photo, setPhoto] = useState(false);         // path-traced still of the current preset, over the live view
  const [photoOk, setPhotoOk] = useState(false);     // the still has loaded
  const [pano, setPano] = useState(false);           // 360° still of the open flat
  const night = !!sunInfo && sunInfo.night > 0.5;
  const [explode, setExplode] = useState(false);
  const [spin, setSpin] = useState(false);
  const [open, setOpen] = useState(null);          // hotspot id
  const [sheet, setSheet] = useState(null);        // 'more' | 'places' | 'units' | 'floors' | 'clock' | 'info' | null
  const [tip, setTip] = useState(-1);              // walkthrough step, -1 = closed
  const [full, setFull] = useState(false);
  const [canFull, setCanFull] = useState(false);
  const [toast, setToast] = useState('');
  const [interacted, setInteracted] = useState(false);
  const [unitMin, setUnitMin] = useState(false);       // phones: the flat card starts folded above the controls
  const [furnishing, setFurnishing] = useState(false);   // furnished flats still downloading for the floor view

  // ---------- camera ----------
  const push = useCallback(() => {
    const s = api.current, o = cam.current; if (!s || !o) return;
    const v = fromOrbit(o); s.setCamera(v.cam, v.look, v.fov);
  }, []);
  // pull the camera back until the preset's extent fits this screen (portrait phones need more room)
  const fitted = useCallback((orbit, fit) => {
    const el = stageEl.current; if (!fit || !el) return { ...orbit };
    const a = (el.clientWidth || 1) / (el.clientHeight || 1), t = Math.tan((orbit.fov * Math.PI) / 360);
    const need = Math.max(fit.h / 2 / t, fit.w / 2 / (t * a)) + (fit.d || 0);   // d: how far the near side stands in front of the look point
    return { ...orbit, r: Math.max(orbit.r, need) };
  }, []);
  const flyTo = useCallback((orbit0, { duration = 1.4 } = {}) => {
    const orbit = fitted(orbit0, orbit0.fit);
    delete orbit.fit;
    if (!cam.current) { cam.current = { ...orbit }; push(); return; }
    home.current = { ...orbit };
    camTween.current?.kill();
    const cur = cam.current, to = { ...orbit };
    // shortest way round
    while (to.theta - cur.theta > Math.PI) to.theta -= Math.PI * 2;
    while (cur.theta - to.theta > Math.PI) to.theta += Math.PI * 2;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    camTween.current = gsap.to(cur, { ...to, duration: reduced ? 0 : duration, ease: 'power2.inOut', onUpdate: push });
  }, [push, fitted]);
  const stateTo = useCallback((st, { duration = 1.1 } = {}) => {
    const s = api.current; if (!s) return;
    stTween.current?.kill();
    const o = { cut: s.state.cut, explode: s.state.explode, finish: s.state.finish, unitAlpha: s.state.unitAlpha, context: s.state.context, flats: s.state.flats };
    const to = { cut: st.cut ?? 0, explode: st.explode ?? 0, finish: st.finish ?? 0, unitAlpha: st.unitAlpha ?? 0, context: st.unit ? 0 : 1, flats: st.flats ?? 0 };   // neighbours step aside for a flat
    if (st.flatLevel) s.set({ flatLevel: st.flatLevel });
    if (st.unitAt) s.set({ unitAt: st.unitAt });
    s.set({ inside: st.inside ? 1 : 0, flatHot: null });
    // focus switches at once when cutting in, at the end when cutting out
    if (st.focus) s.set({ focus: st.focus });
    if (st.unit) s.set({ unit: st.unit });
    stTween.current = gsap.to(o, {
      ...to, duration, ease: 'power2.inOut',
      onUpdate: () => s.set({ cut: o.cut, explode: o.explode, finish: o.finish, unitAlpha: o.unitAlpha, buildingAlpha: 1 - o.unitAlpha, context: o.context, flats: o.flats }),
      onComplete: () => { if (!st.focus) s.set({ focus: null }); if (!st.unit) s.set({ unit: null, unitAt: null }); },
    });
  }, []);

  // ---------- walking ----------
  live.current = { flat, room, intLevel, roomList, mode, stop, overlay: !!open || !!sheet || tip >= 0 };
  // whose floor is walked: the open flat's (a copy may be mirrored), or the ground floor's; null when not on foot
  const GROUND = useRef({ sx: 1, sz: 1, ground: true }).current;
  const walker = (L) => (L.mode === 'unit' && L.flat && L.room ? L.flat : L.mode === 'ground' && L.stop != null && walk.current?.type === 'ground' ? GROUND : null);
  // put the eye at a point of the flat and keep the room name in step with where it stands
  const standAt = useCallback((x, z) => {
    const w = walk.current, L = live.current, o = cam.current, f = walker(L); if (!w || !f || !o) return;
    w.x = x; w.z = z; o.tx = x * f.sx; o.tz = z * f.sz; push();
    if (f.ground) return;
    const k = w.map.roomAt(x, z);
    if (k && k !== L.room && L.roomList.some((r) => r.key === k)) { L.room = k; setRoom(k); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [push]);
  // one loop for both ways of moving: held keys (W A S D, arrows) and the legs of a tapped path
  // the ground map is made again when the rest of the model has arrived: carry on with the newer one
  const freshGround = () => { const w = walk.current, m = w?.type === 'ground' && !w.level ? api.current?.groundWalk() : null; if (m && m !== w.map && m.isFree(w.x, w.z)) w.map = m; };
  const walkLoop = useCallback(() => {
    cancelAnimationFrame(walkRaf.current); freshGround();
    let t0 = performance.now();
    const tick = (t) => {
      const w = walk.current, L = live.current, o = cam.current, fr = walker(L);
      const V = vel.current;
      if (!w || !o || !inside.current || !fr) { walkPath.current = null; held.current.clear(); V.f = V.s = V.t = V.p = 0; return; }
      const dt = Math.min(0.05, (t - t0) / 1000); t0 = t;
      const K = held.current; let busy = false;
      const f = (K.has('w') || K.has('arrowup') ? 1 : 0) - (K.has('s') || K.has('arrowdown') ? 1 : 0), sd = (K.has('d') ? 1 : 0) - (K.has('a') ? 1 : 0), turn = (K.has('arrowright') ? 1 : 0) - (K.has('arrowleft') ? 1 : 0);
      // keys ask for a speed; the visitor comes up to it and slows from it over about a tenth of a second
      const n = Math.hypot(f, sd) || 1, k = 1 - Math.exp(-dt / 0.1);
      V.f += (f / n - V.f) * k; V.s += (sd / n - V.s) * k; V.t += (turn - V.t) * k;
      if (Math.abs(V.t) > 0.02) { o.theta += V.t * 1.7 * dt; busy = true; if (Math.hypot(V.f, V.s) <= 0.03) push(); } else V.t = turn ? V.t : 0;
      if (f || sd) walkPath.current = null;
      if (Math.hypot(V.f, V.s) > 0.03) {
        // the way the eye looks, on the floor; a copy of a flat is mirrored, so is the step
        const fx = -Math.cos(o.theta), fz = -Math.sin(o.theta), v = 1.9 * dt;
        const [nx, nz] = w.map.step(w.x, w.z, (fx * V.f - fz * V.s) * v * fr.sx, (fz * V.f + fx * V.s) * v * fr.sz);
        standAt(nx, nz); busy = true; V.p = 0;
      } else if (walkPath.current?.length) {
        if (!f && !sd) V.f = V.s = 0;
        // a tapped or guided way: up to walking pace, and slowing over the last stretch
        let rest = Math.hypot(walkPath.current[0][0] - w.x, walkPath.current[0][1] - w.z); for (let i = 1; i < walkPath.current.length; i++) rest += Math.hypot(walkPath.current[i][0] - walkPath.current[i - 1][0], walkPath.current[i][1] - walkPath.current[i - 1][1]);
        V.p += (Math.min(2.1, 0.45 + rest * 2.6) - V.p) * (1 - Math.exp(-dt / 0.18));
        let left = Math.max(0.25, V.p) * dt, x = w.x, z = w.z;
        while (left > 0 && walkPath.current.length) {
          const [px, pz] = walkPath.current[0], d = Math.hypot(px - x, pz - z);
          if (d <= left) { x = px; z = pz; left -= d; walkPath.current.shift(); } else { x += ((px - x) / d) * left; z += ((pz - z) / d) * left; left = 0; }
        }
        standAt(x, z); busy = true;
      } else { V.p = 0; if (!f && !sd) V.f = V.s = 0; }
      if (busy) walkRaf.current = requestAnimationFrame(tick);
    };
    walkRaf.current = requestAnimationFrame(tick);
  }, [push, standAt]);
  // a tap in the room: walk to that spot of the floor (or as near to it as a person can stand)
  const walkTo = (cx, cy) => {
    const s = api.current, w = walk.current, L = live.current, fr = walker(L); if (!s || !w || !fr) return;
    if (camTween.current?.isActive()) return;
    if (fr.ground) {   // the ground floor: the spot of the floor under the tap, if it is in sight and can be walked to
      const tt = tripRef.current; if (tt?.leg === 4 && s.doorUnder(cx, cy, tt.level, tt.key)) { tripOpenRef.current?.(); return; }   // a tap on the flat's door opens it
      const g = s.floorPoint(cx, cy, w.map.y0); if (!g || !s.sight([g[0], g[1] + 0.25, g[2]])) return;
      const tgt = w.map.nearest(g[0], g[2], 0.8, [w.x, w.z]), way = tgt && w.map.path(w.x, w.z, tgt[0], tgt[1]);
      if (way) { walkPath.current = way; setTap({ x: cx, y: cy, k: performance.now() }); walkLoop(); }
      return;
    }
    const pt = s.pick(cx, cy); if (!pt || pt[1] - yOf(L.intLevel) > 2.2) return;
    const px = pt[0] * L.flat.sx, pz = pt[2] * L.flat.sz, onFloor = Math.abs(pt[1] - yOf(L.intLevel)) < 0.12;
    // a tap on another room's own floor, with no way there on foot (the model has no open doorway between the two): step into that room
    const k = onFloor ? w.map.roomAt(px, pz) : null, there = k && k !== L.room && w.map.nearest(px, pz, 0.6);
    const tgt = w.map.nearest(px, pz, 1.0, [w.x, w.z]);
    const way = tgt && (!there || w.map.path(w.x, w.z, there[0], there[1])) ? w.map.path(w.x, w.z, tgt[0], tgt[1]) : null;
    if (!way) { if (there && L.roomList.some((r) => r.key === k)) walkFns.current.enter(k); return; }
    walkPath.current = way; setTap({ x: cx, y: cy, k: performance.now() }); walkLoop();
  };
  walkFns.current = { walkTo, walkLoop, enter: (k) => selectRoom(k) };
  // thumbsticks (touch): on foot the left one walks and the right one looks; around the model the right one
  // orbits and the left one zooms (up / down) and slides the view sideways
  const stickStart = useCallback(() => { freshGround(); if (!inside.current) camTween.current?.kill(); setInteracted(true); setSpin(false); setPhoto(false); }, []);
  const stickFrame = useCallback(({ lx, ly, rx, ry }, dt) => {
    const o = cam.current, L = live.current; if (!o || !api.current) return;
    if (inside.current) {
      if (camTween.current?.isActive()) return;
      const k = 1.9 * dt * (o.fov / 72);
      o.theta += rx * k; o.phi = Math.max(-0.9, Math.min(1.1, o.phi - ry * k * 0.75));
      const w = walk.current, fr = walker(L);
      if (w && fr && (lx || ly)) {
        walkPath.current = null;
        const fx = -Math.cos(o.theta), fz = -Math.sin(o.theta), v = 1.9 * dt;
        const [nx, nz] = w.map.step(w.x, w.z, (fx * ly - fz * lx) * v * fr.sx, (fz * ly + fx * lx) * v * fr.sz);
        standAt(nx, nz);
      } else if (!fr && ly) o.fov = Math.max(40, Math.min(88, o.fov - ly * 45 * dt));   // a fixed standing point: the left stick zooms
    } else {
      const h = home.current || o;
      o.theta -= rx * 1.5 * dt; o.phi = Math.max(0.02, Math.min(1.45, o.phi + ry * 1.0 * dt));
      o.r = Math.max(h.r * 0.35, Math.min(h.r * 2.4, o.r * Math.exp(-ly * 1.3 * dt)));
      if (lx) {   // sideways, across the view; never further from the preset's centre than its own distance
        const sp = o.r * 0.55 * dt * lx, nx = o.tx + Math.sin(o.theta) * sp, nz = o.tz - Math.cos(o.theta) * sp, lim = h.r * 0.6;
        if (Math.hypot(nx - h.tx, nz - h.tz) <= lim) { o.tx = nx; o.tz = nz; }
      }
    }
    push();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [push, standAt]);
  useEffect(() => () => cancelAnimationFrame(walkRaf.current), []);

  // ---------- stage ----------
  useEffect(() => {
    const narrow = matchMedia('(max-width: 760px)').matches;
    const fx0 = new URLSearchParams(location.search).get('fx');   // ?fx=off|low|mid|high pins the image-effects tier (testing)
    let s;
    try { s = createProjectStage(stageEl.current, p, { narrow, drag: false, maxDpr: narrow ? 1.5 : 1.75, real: true, shadows: true, fx: ['off', 'low', 'mid', 'high'].includes(fx0) ? fx0 : null }); }
    catch (e) { if (e.noWebGL) { setFailed('nogl'); return undefined; } throw e; }   // no WebGL: the loading screen shows the rendered views instead
    api.current = s;
    if (window.__hook || new URLSearchParams(location.search).get('hook') === '1') window.__showroom = { stage: s, cam, walk };   // inspection hook for screenshot tooling: ?hook=1, or window.__hook set before the page loads
    setCanFull(!!document.fullscreenEnabled);

    // deep link: ?view=terrace | ?unit=A | ?level=F02 | ?storey=F03, &t=18.5 (clock hours) &d=172 (day of year); &night=1 = 20:30
    const q = new URLSearchParams(location.search);
    const v0 = views.find((v) => v.id === q.get('view')) || views[0];
    { const o = fitted(v0.orbit, v0.fit); delete o.fit; cam.current = { ...o }; home.current = { ...o }; }
    push();
    s.load(({ loaded, total }) => total && setProgress(Math.min(1, loaded / total)))
      .then(() => { setProgress(1); setReady(true); if (p.groundTour) s.prewalk(Object.fromEntries(p.groundTour.map((x) => [x.id, x.at]))); })
      .catch((e) => { console.error(e); setFailed(true); });
    const t0 = parseFloat(q.get('t')), d0 = parseInt(q.get('d'), 10);
    if (t0 >= 0 && t0 < 24) setHour(t0); else if (q.get('night') === '1') setHour(20.5);
    if (d0 >= 1 && d0 <= 366) setDoy(d0);
    const f0 = flatLevels?.includes(q.get('floor')) ? q.get('floor') : p.typical;
    const w0 = groundStops ? groundStops.findIndex((g) => g.id === q.get('walk')) : -1;
    if (q.get('trip')) pendingTrip.current = { key: q.get('trip'), level: q.get('tfloor'), leg: parseInt(q.get('leg'), 10) || 0 };
    else if (w0 >= 0) setTimeout(() => selectGround(w0, { instant: true, level: q.get('wl') }), 50);
    else if (q.get('unit') && p.units.some((u) => u.id === q.get('unit'))) setTimeout(() => {
      const fl = flats.find((f) => f.type === q.get('unit') && `${f.sx},${f.sz}` === (q.get('pos') || '1,1'));
      if (fl) selectFlat(fl, f0, q.get('room')); else selectUnit(q.get('unit'));
    }, 50);
    else if (flatLevels && v0.id === 'floor') setTimeout(() => selectFloorPlan(f0, { instant: true }), 50);
    else if (q.get('level') && p.levels.some((l) => l[0] === q.get('level'))) setTimeout(() => selectLevel(q.get('level')), 50);
    else if (q.get('storey') && p.levels.some((l) => l[0] === q.get('storey'))) setTimeout(() => selectStorey(q.get('storey'), { instant: true }), 50);
    else if (v0.id !== 'facade') setTimeout(() => selectView(v0.id, { instant: true }), 50);

    return () => { camTween.current?.kill(); stTween.current?.kill(); timeTween.current?.kill(); s.dispose(); api.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);

  // ---------- orbit input: drag, pinch, wheel, keys ----------
  useEffect(() => {
    const el = stageEl.current; if (!el) return;
    const pts = new Map();
    let pinch0 = 0, r0 = 0, fov0 = 38, moved = 0, downAt = null;
    const lim = () => { const h = home.current || cam.current; return [h.r * 0.35, h.r * 2.4]; };
    const touch = () => { camTween.current?.kill(); setInteracted(true); setSpin(false); setPhoto(false); };
    // what the hand leaves behind: a zoom still on its way to where the wheel asked for, and the turn a released drag carries on with
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const G = { vth: 0, vph: 0, zr: null, zf: null, raf: 0, t: 0, at: 0 };
    const phiLim = () => (inside.current ? [-0.9, 1.1] : [0.02, 1.45]);
    const coast = () => {
      if (G.raf) return; G.t = performance.now();
      const tick = (t) => {
        G.raf = 0; const o = cam.current; if (!o) return;
        if (camTween.current?.isActive()) { G.vth = G.vph = 0; G.zr = G.zf = null; return; }   // a guided move has taken over
        const dt = Math.min(0.05, (t - G.t) / 1000); G.t = t; let on = false; const k = 1 - Math.exp(-dt * 13);
        if (G.zr != null) { o.r += (G.zr - o.r) * k; if (Math.abs(G.zr - o.r) < o.r * 0.0015) { o.r = G.zr; G.zr = null; } else on = true; }
        if (G.zf != null) { o.fov += (G.zf - o.fov) * k; if (Math.abs(G.zf - o.fov) < 0.05) { o.fov = G.zf; G.zf = null; } else on = true; }
        if (!pts.size && (Math.abs(G.vth) > 0.015 || Math.abs(G.vph) > 0.015)) {
          const [lo, hi] = phiLim(); o.theta += G.vth * dt; o.phi = Math.max(lo, Math.min(hi, o.phi + G.vph * dt));
          const f = Math.exp(-dt * 6); G.vth *= f; G.vph *= f; on = true;
        } else if (!pts.size) G.vth = G.vph = 0;
        push(); if (on) G.raf = requestAnimationFrame(tick);
      };
      G.raf = requestAnimationFrame(tick);
    };
    const down = (e) => { el.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; downAt = [e.clientX, e.clientY]; el.classList.add('dragging'); G.vth = G.vph = 0; G.zr = G.zf = null; G.at = performance.now();
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); r0 = cam.current.r; fov0 = cam.current.fov; } };
    const move = (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      const o = cam.current;
      if (pts.size === 1) {
        const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
        moved += Math.abs(dx) + Math.abs(dy); if (moved < 3) return;
        touch();
        const th0 = o.theta, ph0 = o.phi;
        if (inside.current) { o.theta -= dx * 0.004 * (o.fov / 72); o.phi = Math.max(-0.9, Math.min(1.1, o.phi - dy * 0.004 * (o.fov / 72))); }   // standing in a room: the drag turns the head
        else { o.theta += dx * 0.006; o.phi = Math.max(0.02, Math.min(1.45, o.phi + dy * 0.004)); }
        // how fast the hand is turning the view, for the moment it lets go
        const now = performance.now(), dtm = Math.max(0.004, Math.min(0.1, (now - G.at) / 1000)); G.at = now;
        G.vth = G.vth * 0.55 + ((o.theta - th0) / dtm) * 0.45; G.vph = G.vph * 0.55 + ((o.phi - ph0) / dtm) * 0.45;
      } else if (pts.size === 2) {
        touch();
        const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (inside.current) o.fov = Math.max(40, Math.min(88, fov0 * pinch0 / Math.max(1, d)));
        else { const [lo, hi] = lim(); o.r = Math.max(lo, Math.min(hi, r0 * pinch0 / Math.max(1, d))); }
      }
      push();
    };
    const up = (e) => {
      // a tap (no drag) on a flat block opens that flat
      if (e.type === 'pointerup' && pts.size === 1 && moved < 6 && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 6) { if (inside.current) walkFns.current.walkTo?.(e.clientX, e.clientY); else { const f = api.current?.pickFlat(e.clientX, e.clientY); if (f) tapFlat.current?.(f.key); } }
      pts.delete(e.pointerId); if (!pts.size) el.classList.remove('dragging');
      // let go while still moving: the view carries on a little and settles
      if (!pts.size) { if (e.type === 'pointerup' && moved >= 6 && performance.now() - G.at < 70 && !still() && !camTween.current?.isActive()) { const m = inside.current ? 2.2 : 3.2; G.vth = Math.max(-m, Math.min(m, G.vth)); G.vph = Math.max(-m, Math.min(m, G.vph * 0.6)); coast(); } else G.vth = G.vph = 0; } if (pts.size === 1) { const [only] = pts.values(); pts.clear(); pts.set(e.pointerId, only); } };
    const wheel = (e) => { e.preventDefault(); touch(); const [lo, hi] = lim(); const o = cam.current;
      // the wheel sets where the zoom is going; the view eases there instead of stepping notch by notch
      const dy = Math.max(-240, Math.min(240, e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY));
      if (inside.current) { G.zf = Math.max(40, Math.min(88, (G.zf ?? o.fov) + dy * 0.03)); if (still()) { o.fov = G.zf; G.zf = null; } }
      else { G.zr = Math.max(lo, Math.min(hi, (G.zr ?? o.r) * Math.exp(dy * 0.0012))); if (still()) { o.r = G.zr; G.zr = null; } }
      if (still()) push(); else coast(); };
    const hover = (e) => { if (pts.size || e.pointerType !== 'mouse') return; const s = api.current; if (!s || s.state.flats < 0.5) return; const f = s.pickFlat(e.clientX, e.clientY); const k = f?.key || null; if (s.state.flatHot !== k) { s.set({ flatHot: k }); el.style.cursor = k ? 'pointer' : ''; } };
    const key = (e) => {
      if (e.target.closest?.('input,textarea')) return;
      // standing in a flat: W A S D and the up / down arrows walk, left / right turn
      const lk = e.key.toLowerCase();
      if (inside.current && walk.current && walker(live.current) && !e.metaKey && !e.ctrlKey && !e.altKey && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(lk)) {
        e.preventDefault(); if (camTween.current?.isActive()) return;
        if (!held.current.has(lk)) { held.current.add(lk); setInteracted(true); setSpin(false); walkFns.current.walkLoop(); }
        return;
      }
      const o = cam.current; let hit = true;
      const ins = inside.current;
      // each press is a nudge that eases out (the same turn and zoom as before, spread over a few frames)
      const soft = !still(), [zlo, zhi] = lim();
      if (e.key === 'ArrowLeft') { if (soft) G.vth -= 0.72; else o.theta -= 0.12; } else if (e.key === 'ArrowRight') { if (soft) G.vth += 0.72; else o.theta += 0.12; }
      else if (e.key === 'ArrowUp') { if (soft) G.vph += ins ? -0.48 : 0.48; else o.phi = ins ? Math.max(-0.9, o.phi - 0.08) : Math.min(1.45, o.phi + 0.08); }
      else if (e.key === 'ArrowDown') { if (soft) G.vph += ins ? 0.48 : -0.48; else o.phi = ins ? Math.min(1.1, o.phi + 0.08) : Math.max(0.02, o.phi - 0.08); }
      else if (ins && (e.key === '+' || e.key === '=' || e.key === '-')) { const to = Math.max(40, Math.min(88, (G.zf ?? o.fov) + (e.key === '-' ? 5 : -5))); if (soft) G.zf = to; else o.fov = to; }
      else if (e.key === '+' || e.key === '=' || e.key === '-') { const to = Math.max(zlo, Math.min(zhi, (G.zr ?? o.r) * (e.key === '-' ? 1.1 : 0.9))); if (soft) G.zr = to; else o.r = to; }
      else if (e.key === 'Escape') { const l = live.current; if (l.overlay) { setOpen(null); setSheet(null); setTip(-1); } else fns.current.goUp(); hit = false; } else hit = false;
      if (hit) { e.preventDefault(); touch(); push(); if (soft) coast(); }
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointermove', hover);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    const keyUp = (e) => held.current.delete(e.key.toLowerCase()), keysOff = () => held.current.clear();
    el.addEventListener('wheel', wheel, { passive: false }); addEventListener('keydown', key); addEventListener('keyup', keyUp); addEventListener('blur', keysOff);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointermove', hover); el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel); cancelAnimationFrame(G.raf); removeEventListener('keydown', key); removeEventListener('keyup', keyUp); removeEventListener('blur', keysOff); };
  }, [push]);

  // opened straight onto the ground-floor walk: the walk map can only be made once the model is in
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready && mode === 'ground' && stop != null && !walk.current && !trip) selectGround(stop, { instant: true, level: walkLevel }); }, [ready]);

  // the drag hint goes once the visitor has had time to read it
  useEffect(() => { if (!ready) return; const t = setTimeout(() => setInteracted(true), 7000); return () => clearTimeout(t); }, [ready]);

  // auto spin: a slow turntable until the visitor touches the model
  useEffect(() => {
    if (!spin) return;
    let raf, t0 = performance.now();
    const tick = (t) => { cam.current.theta += (t - t0) * 0.00012; t0 = t; push(); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [spin, push]);

  // clock: sun, sky, shadows and the lights of the neighbourhood follow the time of day
  useEffect(() => {
    const s = api.current; if (!s) return;
    const i = s.setTime(hour, doy);
    if (i) setSunInfo((prev) => (prev && Math.abs(prev.el - i.el) < 0.05 && Math.abs(prev.night - i.night) < 0.01 ? prev : { el: i.el, az: i.az, night: i.night }));
  }, [hour, doy]);
  // move the clock smoothly (forward through the day) to a time
  const timeTo = useCallback((h, { duration = 1.6 } = {}) => {
    timeTween.current?.kill(); setPlaying(false);
    const o = { h: hour };
    let to = h; if (to < o.h - 0.01 && o.h - to > 2) to += 24;   // go forward round the clock, not back
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    timeTween.current = gsap.to(o, { h: to, duration: reduced ? 0 : duration, ease: 'power1.inOut', onUpdate: () => setHour(((o.h % 24) + 24) % 24) });
  }, [hour]);
  // time-lapse: about an hour a second, from dawn to late evening
  useEffect(() => {
    if (!playing) return;
    let raf, t0 = performance.now();
    const tick = (t) => { const dt = Math.min(0.1, (t - t0) / 1000); t0 = t; setHour((h) => { const n = h + dt * 1.1; return n > 23 ? 5 : n; }); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  const toggleNight = () => { const { set } = sunTimes(doy); timeTo(night ? (p.hour ?? 11) : Math.max(20, set + 1.2)); };

  // fullscreen state follows the browser (Esc leaves it too)
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  // ---------- hotspots follow the camera ----------
  const flatPins = useMemo(() => flats.map((f) => ({ id: 'flat:' + f.key, at: f.at, up: p.floorH + 0.5, label: f.type, flatRef: f })), [flats, p]);
  // standing in a room or on the ground-floor walk: a signpost at every other place to step to
  const goPins = useMemo(() => {
    if (mode === 'ground' && stop != null && groundStops && trip) return [];
    if (mode === 'ground' && stop != null && groundStops) return groundStops.map((g, i) => ({ id: 'go:' + g.id, abs: [g.at[0], p.levels[0][1] + 1.25, g.at[1]], label: g.label, go: i })).filter((_, i) => i !== stop);
    if (mode === 'unit' && flat && room) {
      // the signpost for a room stands in the doorway the walk to it leaves this room by; rooms reached through the same door share one
      const m = walk.current?.type === flat.type ? walk.current.map : null, here = roomList.find((r) => r.key === room);
      const a = m && here && (m.start[here.key] || here.stand), out = [];
      const inHere = (q) => Math.abs(q[0] - here.c[0]) <= here.size[0] / 2 + 0.04 && Math.abs(q[1] - here.c[1]) <= here.size[1] / 2 + 0.04;
      const from = roomList.findIndex((r) => r.key === room), order = roomList.map((_, i) => roomList[(from + 1 + i) % roomList.length]);   // the next room on the step bar first: it names a shared door
      for (const r of order) { if (r.key === room) continue;
        let c = r.stand || r.c, door = false;
        const b = a && (m.start[r.key] || r.stand), way = b ? m.path(a[0], a[1], b[0], b[1]) : null;
        if (way?.length && inHere(a)) { const pts = [a, ...way], k = pts.findIndex((q) => !inHere(q));
          if (k > 0) { let lo = pts[k - 1], hi = pts[k]; for (let i = 0; i < 8; i++) { const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]; if (inHere(mid)) lo = mid; else hi = mid; }
            const dx = pts[k][0] - pts[k - 1][0], dz = pts[k][1] - pts[k - 1][1], dl = Math.hypot(dx, dz) || 1; c = [lo[0] - (dx / dl) * 0.22, lo[1] - (dz / dl) * 0.22]; door = true; } }   // a step inside the room, clear of the door leaf and frame
        const same = door && out.find((o) => o.door && Math.hypot(o.c[0] - c[0], o.c[1] - c[1]) < 0.7);
        if (same) continue;
        out.push({ key: r.key, c, door, label: r.label });
      }
      return out.map((o) => ({ id: 'go:' + o.key, abs: [o.c[0] * flat.sx, yOf(intLevel) + (o.door ? 1.72 : 1.2), o.c[1] * flat.sz], label: o.label, go: o.key, door: o.door }));
    }
    return [];
  }, [mode, stop, groundStops, flat, room, roomList, intLevel, yOf, p]);
  // only the nearest few: signposts for far places would pile up behind the walls
  const nearPins = useMemo(() => { const o = cam.current; if (!goPins.length || !o) return goPins;
    const here = mode === 'ground' ? groundStops[stop].at : (() => { const r = roomList.find((x) => x.key === room); const c = r?.stand || r?.c || [0, 0]; return [c[0] * (flat?.sx || 1), c[1] * (flat?.sz || 1)]; })();
    return goPins.map((g) => ({ g, d: Math.hypot(g.abs[0] - here[0], g.abs[2] - here[1]) })).filter((x) => x.d < 14).sort((a, b) => a.d - b.d).slice(0, 4).map((x) => x.g);
  }, [goPins, mode, stop, room, roomList, flat, groundStops]);
  const pins = goPins.length ? nearPins : mode === 'exterior' && !explode && !level && !extLevel ? extPins : mode === 'interior' ? (flatLevels ? flatPins : floorPins) : [];
  const pinY = flatLevels ? yOf(intLevel) : typY;
  useEffect(() => {
    const s = api.current; if (!s) return;
    const box = new THREE.Box3(), tmp = new THREE.Box3();
    const resolve = (h) => {
      if (anchors.current[h.id]) return anchors.current[h.id];
      if (Array.isArray(h.anchor)) return (anchors.current[h.id] = h.anchor);
      if (h.at) return (anchors.current['f:' + h.id] = [h.at[0], typY + PIN_H, h.at[1]]);
      const f = s.floors[h.anchor.level]; if (!f) return null;
      box.makeEmpty();
      for (const m of f.meshes) if (m.userData.cat === h.anchor.cat) { tmp.setFromObject(m); box.union(tmp); }
      if (box.isEmpty()) return null;
      const c = box.getCenter(new THREE.Vector3());
      return (anchors.current[h.id] = [c.x, box.max.y + 0.8, c.z]);
    };
    const seen = {}; let frame = 0;
    const place = () => {
      const W = stageEl.current?.clientWidth || 1, Hh = stageEl.current?.clientHeight || 1;
      // sight lines: one signpost every fourth frame, in turn (a ray through the whole model is not free on a phone)
      const turn = frame++ % 4 === 0 ? (frame >> 2) % Math.max(1, pins.length) : -1;
      const cp = s.camera.position, ctr = s.center;
      const top = Math.max(60, (root.current?.querySelector('.sr-sub')?.getBoundingClientRect().bottom || 0) + 14);   // pins do not slide under the strip of chips
      for (let i = 0; i < pins.length; i++) {
        const h = pins[i], el = pinsEl.current[h.id]; if (!el) continue;
        const a = h.abs || (h.at ? [h.at[0], pinY + (h.up || PIN_H), h.at[1]] : resolve(h));
        if (!a) { el.classList.add('off'); continue; }
        const [x, y, vis] = s.project(a);
        // pins on the far side of the building (below the roof line) are hidden by it
        const behind = !h.at && !h.abs && a[1] < s.H - 0.3 && Math.hypot(cp.x - a[0], cp.z - a[2]) > Math.hypot(cp.x - ctr.x, cp.z - ctr.z) + 1.5;
        const inside = vis && x > 12 && x < W - 12 && y > top && y < Hh - 88;
        // a signpost shows only where its place can be seen from here (through a door, across the stilt)
        if (h.abs && inside && i === turn) seen[h.id] = s.sight(a);
        el.style.transform = `translate(${x}px, ${y}px)`;
        el.classList.toggle('off', !inside || behind || (!!h.abs && !seen[h.id]));
      }
    };
    const off = s.onFrame(place); place();
    return off;
  }, [pins, typY, pinY]);

  // the dot on the plan follows the eye while the list of places is open
  useEffect(() => {
    const s = api.current; if (!s || !(mode === 'unit' && room)) return;
    const upd = () => { const o = cam.current; if (!o) return; const t = `translate(${o.tx} ${o.tz}) rotate(${(Math.atan2(-Math.sin(o.theta), -Math.cos(o.theta)) * 180) / Math.PI + 90})`; root.current?.querySelectorAll('.sr-plan .me').forEach((el) => el.setAttribute('transform', t)); };
    const off = s.onFrame(upd); upd(); return off;
  }, [sheet, room, mode, pano]);

  // ---------- actions ----------
  // going deeper (exterior → flats of a floor → a flat → a room, or the 360° view) adds a history entry, so the
  // browser's Back comes up one level; everything else rewrites the entry in place
  const depth = (mode === 'exterior' ? 0 : mode === 'unit' ? (room ? 3 : 2) : 1) + (pano ? 1 : 0) + (trip && mode === 'ground' ? trip.leg + 1 : 0);
  const hist = useRef({ depth: null, pop: null, popT: 0 });
  const writeUrl = (params) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && q.set(k, v));
    const url = `${location.pathname}${q.toString() ? '?' + q : ''}`, now = location.pathname + location.search, h = hist.current;
    if (h.pop != null) {   // Back or Forward was pressed: leave the address alone until the view has caught up with it
      if (url === h.pop || Date.now() > h.popT) h.pop = null; else return;
    }
    const deeper = h.depth != null && depth > h.depth, sr = history.state?.sr || 0;
    // stepping into the flat from its lift lobby is a step forward, so Back returns to the lobby: one entry, made when the room is known
    if (h.force && !params.unit) h.force = null;
    if (h.force) { if (h.force === 'room' && !params.room) return; h.force = null; h.depth = depth; if (url !== now) history.pushState({ sr: sr + 1 }, '', url); return; }
    h.depth = depth;
    if (url === now) return;
    if (deeper) history.pushState({ sr: sr + 1 }, '', url); else history.replaceState({ sr }, '', url);
  };
  // one level up: the header arrow, Esc and the "back" buttons. Entries this page added are undone with the
  // browser's own Back, so the two never disagree
  function goUp() {
    if (depth === 0) return false;
    if ((history.state?.sr || 0) > 0) { history.back(); return true; }
    if (pano) setPano(false); else if (mode === 'unit' && room) selectRoom(null); else if (mode === 'unit') selectView('floor'); else selectView(mode === 'ground' ? 'entrance' : 'facade');
    return true;
  }
  // put the view where an address says (Back / Forward)
  function restore(q) {
    const f0 = flatLevels?.includes(q.get('floor')) ? q.get('floor') : p.typical;
    const w0 = groundStops ? groundStops.findIndex((g) => g.id === q.get('walk')) : -1;
    const v = views.find((x) => x.id === q.get('view'));
    setSheet(null); setOpen(null); setTip(-1); setPano(q.get('pano') === '1');
    const tf = q.get('trip') && flats.find((f) => f.key === q.get('trip'));
    if (tf) { tripStart(tf, flatLevels?.includes(q.get('tfloor')) ? q.get('tfloor') : p.typical, Math.max(0, Math.min(4, parseInt(q.get('leg'), 10) || 0))); return; }
    if (trip) setTrip(null);
    if (w0 >= 0) { if (!(mode === 'ground' && stop === w0) || trip || (q.get('wl') || null) !== walkLevel) selectGround(w0, { level: q.get('wl') }); }
    else if (q.get('unit') && p.units.some((u) => u.id === q.get('unit'))) {
      const fl = flats.find((f) => f.type === q.get('unit') && `${f.sx},${f.sz}` === (q.get('pos') || '1,1'));
      if (fl && mode === 'unit' && flat?.key === fl.key && intLevel === f0) { if ((q.get('room') || null) !== room) selectRoom(q.get('room')); }   // same flat: only the room changes
      else if (fl) selectFlat(fl, f0, q.get('room')); else selectUnit(q.get('unit'));
    }
    else if (flatLevels && v?.id === 'floor') selectFloorPlan(f0);
    else if (q.get('level') && p.levels.some((l) => l[0] === q.get('level'))) selectLevel(q.get('level'));
    else if (q.get('storey') && p.levels.some((l) => l[0] === q.get('storey'))) selectStorey(q.get('storey'));
    else selectView(v?.id || 'facade');
  }
  const fns = useRef({}); fns.current = { restore, goUp };
  useEffect(() => {
    const onPop = () => { hist.current.pop = location.pathname + location.search; hist.current.popT = Date.now() + 8000; fns.current.restore(new URLSearchParams(location.search)); };
    addEventListener('popstate', onPop); return () => removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    if (!api.current) return;
    const tq = Math.abs(hour - (p.hour ?? 11)) > 0.01 ? String(Math.round(hour * 4) / 4) : null, dq = doy !== dayOfYear() ? String(doy) : null;
    writeUrl({ view: mode !== 'unit' && mode !== 'ground' && !level && !extLevel && view !== 'facade' ? view : null, unit: mode === 'unit' ? unit : null, floor: flatLevels && mode !== 'exterior' && intLevel !== p.typical ? intLevel : null, pos: mode === 'unit' && flat && !(flat.sx === 1 && flat.sz === 1) ? `${flat.sx},${flat.sz}` : null, room: mode === 'unit' && flat ? room : null, walk: mode === 'ground' && stop != null && !trip ? groundStops[stop].id : null, wl: mode === 'ground' && stop != null && !trip ? walkLevel : null, trip: mode === 'ground' && trip ? trip.key : null, tfloor: mode === 'ground' && trip ? trip.level : null, leg: mode === 'ground' && trip ? String(trip.leg) : null, level: mode !== 'unit' ? level : null, storey: mode === 'exterior' ? extLevel : null, pano: pano ? '1' : null, t: playing ? null : tq, d: dq });
  }, [mode, view, unit, level, extLevel, hour, doy, playing, intLevel, flat, room, stop, pano, trip, walkLevel]);

  function selectView(id, { instant = false } = {}) {
    const v = views.find((x) => x.id === id); if (!v) return;
    if (id === 'floor' && flatLevels) { selectFloorPlan(intLevel, { instant }); return; }
    inside.current = false; setFlat(null); setRoom(null); setStop(null);
    setView(id); setMode(v.mode); setUnit(null); setLevel(null); setExtLevel(null); setOpen(null); setExplode(v.state.explode > 0);
    flyTo({ ...v.orbit, fit: v.fit }, { duration: instant ? 0 : 1.4 });
    stateTo({ ...v.state, unitAlpha: 0 }, { duration: instant ? 0.01 : 1.1 });
    // the finished floor is built from the furnished unit models: fetch them on first visit only
    if (v.state.finish && api.current) {
      const all = p.units.map((u) => api.current.loadUnit(u.id));
      setFurnishing(true);
      Promise.all(all).catch(() => flash('Some flats could not be loaded. Check the connection and open the floor again.', 5000)).finally(() => setFurnishing(false));
    }
  }
  function selectMode(m) {
    if (m === 'exterior') selectView(view !== 'floor' && views.find((v) => v.id === view)?.mode === 'exterior' ? view : 'facade');
    else selectView('floor');
  }
  // a floor of flats: the storeys above lifted off, each flat a plain block to pick
  function selectFloorPlan(lv, { instant = false } = {}) {
    if (!api.current) return;
    inside.current = false;
    setIntLevel(lv); setMode('interior'); setView('floor'); setUnit(null); setFlat(null); setRoom(null); setStop(null); setLevel(null); setExtLevel(null); setOpen(null); setExplode(false);
    if (innerWidth <= 760) setSheet(null);
    flyTo(levelOrbit(p, lv), { duration: instant ? 0 : 1.3 });
    stateTo({ focus: lv, cut: 1, explode: 0, finish: 0, unitAlpha: 0, flats: 1, flatLevel: lv }, { duration: instant ? 0.01 : 1.0 });
  }
  // the dollhouse camera of a flat type, carried to one of its mirror copies on a floor
  function flatOrbit(f, lv) {
    const o = unitOrbit(p, f.type); if (!o) return null;
    return { ...o, tx: o.tx * f.sx, tz: o.tz * f.sz, ty: o.ty + yOf(lv) - typY, theta: Math.atan2(Math.sin(o.theta) * f.sz, Math.cos(o.theta) * f.sx) };
  }
  // open one flat: only now is its furnished interior loaded and shown
  function selectFlat(f, lv = intLevel, room0 = null) {
    const o = flatOrbit(f, lv); if (!o || !api.current) return;
    const at = { sx: f.sx, sz: f.sz, level: lv };
    inside.current = false; setStop(null);
    setUnitMin(innerWidth <= 760 || innerHeight <= 520);
    setIntLevel(lv); setUnit(f.type); setFlat(f); setRoom(null); setRooms(api.current.unitRooms(f.type)); setMode('unit'); setLevel(null); setExtLevel(null); setOpen(null); setSheet(null); setExplode(false); setUnitLoading(true);
    flyTo(o);
    stateTo({ focus: lv, cut: 1, explode: 0, finish: 0, unitAlpha: 0, unit: f.type, unitAt: at }, { duration: 0.8 });
    api.current.loadUnit(f.type).then(() => {
      setUnitLoading(false);
      if (api.current?.state.unit !== f.type) return;
      setRooms(api.current.unitRooms(f.type));
      stateTo({ focus: lv, cut: 1, explode: 0, finish: 0, unitAlpha: 1, unit: f.type, unitAt: at }, { duration: 0.9 });
      if (room0) pendingRoom.current = room0;   // deep link straight into a room, once its list is known
    }).catch(() => unitFailed(f.type));
  }
  tapFlat.current = (key) => { const f = flats.find((x) => x.key === key); if (f && mode === 'interior') selectFlat(f); };
  // a room of the open flat: stand in it at eye level and look around (small rooms are shown from above)
  function selectRoom(key) {
    const s = api.current; if (!s || !flat) return;
    const at = { sx: flat.sx, sz: flat.sz, level: intLevel }, base = { focus: intLevel, cut: 1, explode: 0, finish: 0, unitAlpha: 1, unit: flat.type, unitAt: at };
    const r = roomList.find((x) => x.key === key);
    setRoom(r ? key : null); setSpin(false); setPhoto(false);
    if (!r) { inside.current = false; flyTo(flatOrbit(flat, intLevel), { duration: 1.2 }); stateTo(base, { duration: 0.4 }); return; }
    const y0 = yOf(intLevel);
    if (r.walk) {
      // stand on the free floor of the room, facing its furniture
      // the walkable floor of this flat is worked out the first time a room is entered
      if (!walk.current || walk.current.type !== flat.type) { const map = s.unitWalk(flat.type); walk.current = map ? { map, type: flat.type, x: r.stand[0], z: r.stand[1] } : null; }
      walkPath.current = null; held.current.clear();
      const st = walk.current?.map.start[r.key] || r.stand;
      const from = walk.current && inside.current && room ? [walk.current.x, walk.current.z] : null;   // already standing in a room of this flat
      const x = st[0] * flat.sx, z = st[1] * flat.sz, dx = r.look[0] * flat.sx, dz = r.look[1] * flat.sz;
      const small = r.size[0] * r.size[1] < 5;
      // the eye turns about a point 2 cm ahead of it, so it stays on the standing point and never backs into a wall
      const dl = Math.hypot(dx, dz) || 1, R = 0.02;
      const to = { tx: x, ty: y0 + 1.5, tz: z, theta: Math.atan2(-dz, -dx), phi: small ? 0.12 : 0.07, r: R, fov: small ? 84 : 76 };
      // already standing in a room: walk there through the doorways; with no way on foot, step behind a dip (never fly through the wall)
      if (inside.current && room && stroll(walk.current?.map, from, st, flat.sx, flat.sz, to, { maxLen: 16 })) { /* on the way */ }
      else { if (walk.current) { walk.current.x = st[0]; walk.current.z = st[1]; } if (inside.current && room) hop(() => flyTo(to, { duration: 0 })); else flyTo(to, { duration: 1.4 }); }
      inside.current = true;
      stateTo({ ...base, inside: true }, { duration: 0.4 });
    } else {
      const x = r.c[0] * flat.sx, z = r.c[1] * flat.sz;
      inside.current = false;
      flyTo({ tx: x, ty: y0 + 0.6, tz: z, theta: cam.current.theta, phi: 1.15, r: Math.max(r.size[0], r.size[1]) * 2.4 + 2.5, fov: 38 }, { duration: 1.2 });
      stateTo(base, { duration: 0.4 });
    }
  }
  // the ground-floor walk: stand at one of its stops at eye level (look: compass heading, 0 = north, 90 = east)
  function selectGround(i = 0, { instant = false, level = null } = {}) {
    const g = groundStops?.[i]; if (!g || !api.current) return;
    const stepping = mode === 'ground' && stop != null && !instant;
    inside.current = true;
    setStop(i); setMode('ground'); setView('entrance'); setUnit(null); setFlat(null); setRoom(null); setLevel(null); setExtLevel(null); setOpen(null); setSheet(null); setExplode(false); setSpin(false); setPhoto(false);
    const a = ((g.look ?? 0) * Math.PI) / 180, dx = Math.sin(a), dz = -Math.cos(a);
    // free walking on the ground floor: the stop is where the visitor is put down, on the nearest spot a person can stand
    const lv = level && level !== p.levels[0][0] && flatLevels?.includes(level) ? level : null, stands = Object.fromEntries(groundStops.map((x) => [x.id, x.at]));
    const gm = lv ? api.current.levelWalk(lv, stands) : api.current.groundWalk(stands);
    setWalkLevel(lv); if (trip) setTrip(null);
    const st = lv ? gm?.nearest(g.at[0], g.at[1], 1.5) : gm?.start[g.id], near = st && Math.hypot(st[0] - g.at[0], st[1] - g.at[1]) < 1.2;   // a stop with no free ground beside it stays a fixed look-out
    const was = stepping && walk.current?.type === 'ground' && walk.current.map === gm ? [walk.current.x, walk.current.z] : null;
    walk.current = near ? { map: gm, type: 'ground', level: lv, x: st[0], z: st[1] } : null; walkPath.current = null; setFoot(!!near);
    const at = near ? st : g.at;
    const to = { tx: at[0], ty: yOf(lv || p.levels[0][0]) + 1.55, tz: at[1], theta: Math.atan2(-dz, -dx), phi: g.pitch ? (-g.pitch * Math.PI) / 180 : 0.03, r: 0.05, fov: 76 };
    // from stop to stop: on foot when the way is short enough to watch, behind a dip otherwise
    if (stepping && near && was && (walk.current.x = was[0], walk.current.z = was[1], stroll(gm, was, st, 1, 1, to))) { /* on the way */ }
    else { if (near) { walk.current.x = st[0]; walk.current.z = st[1]; } if (stepping) hop(() => flyTo(to, { duration: 0 })); else flyTo(to, { duration: instant ? 0 : 1.6 }); }
    stateTo({ focus: null, cut: 0, explode: 0, finish: 0, unitAlpha: 0 }, { duration: instant ? 0.01 : 0.6 });
  }
  useEffect(() => { if (pendingRoom.current && roomList.some((r) => r.key === pendingRoom.current)) { const k = pendingRoom.current; pendingRoom.current = null; selectRoom(k); } });
  function selectUnit(id) {
    if (flatLevels) { const f = flats.find((x) => x.type === id && x.sx === 1 && x.sz === 1) || flats.find((x) => x.type === id); if (f) { selectFlat(f); return; } }
    inside.current = false;
    const o = unitOrbit(p, id); if (!o || !api.current) return;
    setUnitMin(innerWidth <= 760 || innerHeight <= 520);
    setUnit(id); setMode('unit'); setLevel(null); setExtLevel(null); setOpen(null); setSheet(null); setExplode(false); setUnitLoading(true);
    flyTo(o);
    stateTo({ focus: p.typical, cut: 1, explode: 0, finish: 0, unitAlpha: 0, unit: id }, { duration: 0.8 });
    api.current.loadUnit(id).then(() => {
      setUnitLoading(false);
      if (api.current?.state.unit !== id) return;
      stateTo({ focus: p.typical, cut: 1, explode: 0, finish: 0, unitAlpha: 1, unit: id }, { duration: 0.9 });
    }).catch(() => unitFailed(id));
  }
  function selectLevel(lv) {
    if (!lv) { selectView('facade'); return; }
    if (flatLevels?.includes(lv)) { selectFloorPlan(lv); return; }
    inside.current = false; setFlat(null); setRoom(null); setStop(null);
    const o = levelOrbit(p, lv);
    setLevel(lv); setExtLevel(null); setMode('exterior'); setUnit(null); setOpen(null); setSheet(null); setExplode(false); setView(null);
    flyTo(o);
    stateTo({ focus: lv, cut: 1, explode: 0, finish: lv === p.typical && p.finish ? 1 : 0, unitAlpha: 0 });
  }
  // one storey from outside: the camera comes level with it, the storey is outlined on the facade
  function selectStorey(lv, { instant = false } = {}) {
    if (!lv) { selectView('facade'); return; }
    inside.current = false; setFlat(null); setRoom(null); setStop(null);
    const o = facadeLevelOrbit(p, lv, cam.current?.theta);
    setExtLevel(lv); setLevel(null); setMode('exterior'); setUnit(null); setOpen(null); setExplode(false); setView(null);
    if (innerWidth <= 760) setSheet(null);
    flyTo(o, { duration: instant ? 0 : 1.2 });
    stateTo({ focus: null, cut: 0, explode: 0, finish: 0, unitAlpha: 0 }, { duration: instant ? 0.01 : 0.9 });
  }
  const stepStorey = (d) => { const ks = p.levels.map((l) => l[0]); const i = ks.indexOf(extLevel) + d; if (i >= 0 && i < ks.length) selectStorey(ks[i]); };
  // the outline follows the picked storey
  useEffect(() => {
    const s = api.current; if (!s) return;
    if (!extLevel) { s.highlightLevel(null); return; }
    const i = p.levels.findIndex((l) => l[0] === extLevel), y0 = p.levels[i][1];
    const y1 = i + 1 < p.levels.length ? p.levels[i + 1][1] : y0 + 1.0;
    s.highlightLevel(Math.max(0, y0 - (i === 0 ? 0.15 : 0)), y1, p.accent);
  }, [extLevel, p]);

  function reset() { if (home.current) flyTo(home.current, { duration: 0.9 }); }

  async function share() {
    const url = location.href;
    try {
      if (navigator.share && innerWidth <= 760) await navigator.share({ title: `${p.name} · 3D showroom`, url });
      else { await navigator.clipboard.writeText(url); flash('Link to this view copied'); }
    } catch { /* cancelled */ }
  }
  const readyRef = useRef(false), heldToast = useRef(null);
  function flash(t, ms = 2200) { if (!readyRef.current) { heldToast.current = [t, ms]; return; } setToast(t); setTimeout(() => setToast(''), ms); }   // a message raised behind the loading screen waits for it to lift
  useEffect(() => { readyRef.current = ready; if (ready && heldToast.current) { const [t, ms] = heldToast.current; heldToast.current = null; flash(t, ms); } }, [ready]);   // eslint-disable-line react-hooks/exhaustive-deps
  // a flat that did not download: say so and go back to where a flat is chosen
  function unitFailed(id) { setUnitLoading(false); if (api.current?.state.unit !== id) return; flash('This flat could not be loaded. Check the connection and try again.', 5000); selectView('floor'); }
  function toggleFull() { if (document.fullscreenElement) document.exitFullscreen(); else root.current.requestFullscreen?.().catch(() => {}); }
  function pinAction(h) {
    if (h.flatRef) return () => selectFlat(h.flatRef);
    if (h.unit) return () => selectUnit(h.unit);
    if (h.flat) return () => selectUnit(h.flat);
    if (h.view) return () => selectView(h.view);
    return null;
  }

  // a card on the right: slide the model into the space left of it (desktop only)
  const hasCard = !!open || (mode === 'unit' && !room) || sheet === 'info';
  useEffect(() => {
    const s = api.current; if (!s) return;
    const upd = () => s.setShift(hasCard && innerWidth > 760 ? -Math.min(200, innerWidth * 0.14) : 0);
    upd(); addEventListener('resize', upd); return () => removeEventListener('resize', upd);
  }, [hasCard]);

  // ---------- walkthrough ----------
  const TIPS = [
    { sel: '.sr-stage', title: 'Turn it around', text: 'Drag to orbit the building. Pinch or scroll to zoom. Arrow keys work too.' },
    { sel: '.sr-next, .sr-walk', title: 'One step at a time', text: flatLevels ? 'The bar at the bottom always holds the next step: see the flats, open one, walk through its rooms.' : 'The bar at the bottom always holds the next step: the typical floor, then a flat type.' },
    { sel: '.sr-rail', title: 'Clock and more', text: 'The clock moves the sun, its shadows and the lights. More holds the other views, floor by floor, rendered stills, share and fullscreen.' },
  ];
  const endTips = () => setTip(-1);
  const [tipBox, setTipBox] = useState(null);
  useEffect(() => {
    if (tip < 0) { setTipBox(null); return; }
    const place = () => {
      const t = TIPS[tip]; const el = root.current?.querySelector(t.sel);
      const r = el?.getBoundingClientRect();
      setTipBox(r && t.sel !== '.sr-stage' ? { x: r.left + r.width / 2, y: r.top, b: r.bottom, w: r.width, h: r.height } : null);
    };
    place(); addEventListener('resize', place); return () => removeEventListener('resize', place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tip, mode]);

  // ---------- stills ----------
  // path-traced renders for the camera presets (day, dusk, night) and the flats; the live view fades to
  // the still when asked and comes back as soon as the model is touched
  const tod = !sunInfo || sunInfo.el > 3 ? 'day' : sunInfo.el > -9 ? 'dusk' : 'night';
  const still = (() => {
    const st = p.stills; if (!st) return null;
    if (mode === 'unit' && unit && st.units?.[unit]?.living) return stillUrl(`${st.base}/unit_${unit}_living.webp`);
    if (mode === 'exterior' && !level && !extLevel && !explode && st.views?.includes(view)) return stillUrl(`${st.base}/hero_${view}_${tod}.webp`);
    return null;
  })();
  const panoSpots = mode === 'unit' && unit ? p.stills?.units?.[unit]?.panos || null : null;   // photo walk: a 360° render per room
  const panoOf = mode === 'unit' && unit ? p.stills?.units?.[unit]?.pano || (panoSpots ? {} : null) : null;
  const [panoRoom, setPanoRoom] = useState(null);
  const [dims, setDims] = useState(false), [ft, setFt] = useState(false), dimEl = useRef(null);
  const panoKey = panoSpots ? (panoSpots[panoRoom] ? panoRoom : panoSpots[room] ? room : (roomList.find((r) => r.cat === 'living' && panoSpots[r.key]) || roomList.find((r) => panoSpots[r.key]) || {}).key || null) : null;
  const panoLinks = panoKey ? roomList.filter((r) => r.key !== panoKey && panoSpots[r.key]).map((r) => ({ key: r.key, label: r.label, dir: [panoSpots[r.key].x - panoSpots[panoKey].x, panoSpots[r.key].z - panoSpots[panoKey].z] })) : null;
  // the next likely step is fetched before it is asked for, so its wait hides behind what the visitor is doing now
  useEffect(() => {
    const s = api.current; if (!ready || !s || navigator.connection?.saveData) return undefined;
    const img = (u) => { const im = new Image(); im.decoding = 'async'; im.src = u; };
    const t = setTimeout(() => {
      if (mode === 'interior' || tripPick) p.units.reduce((c, u) => c.then(() => s.loadUnit(u.id)).catch(() => {}), Promise.resolve());   // the flat picker is open: its flats, one after another
      if (mode === 'unit' && unit && p.stills && panoSpots) {
        if (!pano && panoKey) img(stillUrl(`${p.stills.base}/unit_${unit}_pano_${panoKey}.webp`));   // in a flat: the 360° photo its button opens
        if (pano && panoLinks) panoLinks.map((l) => [Math.hypot(l.dir[0], l.dir[1]), l.key]).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, k]) => img(stillUrl(`${p.stills.base}/unit_${unit}_pano_${k}.webp`)));   // in a photo: the two nearest it leads to
      }
    }, 1700);   // after the move into this view has come to rest: unpacking a model costs a long frame
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mode, tripPick, unit, pano, panoKey]);
  const thumbOf = (k) => (panoSpots?.[k] ? stillUrl(`${p.stills.base}/unit_${unit}_thumb_${k}.webp`) : null);
  useEffect(() => { if (!pano) setPanoRoom(null); }, [pano]);
  useEffect(() => { setPhotoOk(false); }, [still]);
  useEffect(() => { if (!still) setPhoto(false); }, [still]);
  useEffect(() => { if (!panoOf) setPano(false); }, [panoOf]);

  // ---------- render ----------
  const levelLabel = (k) => (p.levels.find((l) => l[0] === k) || [])[2] || k;
  // step-by-step navigation while standing somewhere: previous / next, and the way back out
  const nav = (() => {
    if (mode === 'ground' && stop != null && groundStops) return { kicker: walkLevel ? `${levelLabel(walkLevel)} · lift lobby` : 'Ground floor', list: groundStops.map((g, i) => ({ key: i, label: g.label })), i: stop, note: walk.current?.type === 'ground' ? `${groundStops[stop].note} · walk freely from here` : groundStops[stop].note, go: (k) => selectGround(k), exit: goUp, exitLabel: 'Back outside' };
    if (mode === 'unit' && flat && room) { const i = roomList.findIndex((r) => r.key === room); if (i < 0) return null;
      return { kicker: `Flat ${flat.type} · ${levelLabel(intLevel)}`, list: roomList.map((r) => ({ key: r.key, label: r.label })), i, note: inside.current ? (typeof matchMedia === 'function' && matchMedia('(hover: none)').matches ? 'Sticks or tap the floor to walk · drag to look' : 'Click the floor or use W A S D · drag to look') : 'Seen from above', go: (k) => selectRoom(k), exit: goUp, exitLabel: 'View from above' }; }
    return null;
  })();
  // a small plan of the open flat for the list of places: its rooms, and where the visitor stands
  const plan = (() => {
    if (!(mode === 'unit' && flat && room && rooms.length)) return null;
    const SHORT = { living: 'Living', kitchen: 'Kitchen', bedroom: 'Bed', toilet: 'WC', alcove: 'Kitchen alcove', dining: 'Dining', study: 'Study', balcony: 'Balcony' };
    const rs = rooms.map((r) => { const w = r.size[0], h = r.size[1], l = roomList.find((x) => x.key === r.key);
      return { key: r.key, x: r.c[0] * flat.sx - w / 2, y: r.c[1] * flat.sz - h / 2, w, h, go: !!l, label: l && Math.min(w, h) > 0.9 ? (SHORT[r.cat] || '') + (/\d$/.test(l.label) ? ' ' + l.label.slice(-1) : '') : '' }; });
    const x0 = Math.min(...rs.map((r) => r.x)) - 0.3, y0 = Math.min(...rs.map((r) => r.y)) - 0.3, x1 = Math.max(...rs.map((r) => r.x + r.w)) + 0.3, y1 = Math.max(...rs.map((r) => r.y + r.h)) + 0.3;
    return { rooms: rs, box: `${x0} ${y0} ${x1 - x0} ${y1 - y0}` };
  })();
  const curUnit = unit ? p.units.find((u) => u.id === unit) : null;
  const onFoot = !!walker({ flat, room, mode, stop });
  // first visit on this device: the short walkthrough once, then one line the first time each kind of view opens
  const [hint, setHint] = useState(''), [tipChecked, setTipChecked] = useState(false);   // hints wait until the walkthrough has been offered
  const hintKey = !ready ? null : mode === 'unit' ? (room ? (onFoot ? 'walk' : 'room') : 'flat') : mode === 'ground' ? (onFoot ? 'walk' : 'ground') : mode;
  useEffect(() => {
    if (!ready) return;
    let seen = true; try { seen = !!localStorage.getItem('sr-seen'); if (!seen) localStorage.setItem('sr-seen', '1'); } catch (e) { /* private mode: no walkthrough, the hints still show */ }
    if (!seen && hist.current.depth === 0) setTip(0);
    setTipChecked(true);
  }, [ready]);
  useEffect(() => {
    if (!hintKey || !tipChecked || tip >= 0) return undefined;
    const touch = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;
    const TEXT = {
      exterior: touch ? 'Drag to turn the building · pinch to zoom' : 'Drag to turn the building · scroll to zoom',
      interior: flatLevels ? 'Tap a flat to step inside' : 'Tap a pin for room sizes',
      flat: 'Drag to look around the flat · then walk through the rooms',
      walk: touch ? 'Left stick moves, right stick looks · or tap the floor to walk' : 'Click the floor to walk there · drag to look · W A S D also work',
      ground: 'Drag to look around · use the arrows below to step on',
      room: 'Seen from above · use the arrows below to step on',
    };
    const k = 'sr-hint-' + hintKey; let had = !!sessionHints[k];
    try { had = had || !!localStorage.getItem(k); localStorage.setItem(k, '1'); } catch (e) { /* private mode */ }
    sessionHints[k] = 1;
    if (had || !TEXT[hintKey]) { setHint(''); return undefined; }
    setHint(TEXT[hintKey]); const t = setTimeout(() => setHint(''), 8000); return () => clearTimeout(t);
  }, [hintKey, tip, tipChecked]);   // eslint-disable-line react-hooks/exhaustive-deps
  // the one next step for the stage the visitor is at (shown when not walking)
  // ---------- the way in ----------
  const G0 = p.levels[0][0];
  const tripStops = groundStops ? { entrance: groundStops.findIndex((g) => g.id === 'entrance'), lobby: groundStops.findIndex((g) => g.id === 'lobby'), a: groundStops.findIndex((g) => g.id === 'lift-a'), b: groundStops.findIndex((g) => g.id === 'lift-b') } : null;
  const canTrip = !!(tripStops && flatLevels && Math.min(tripStops.entrance, tripStops.lobby, tripStops.a, tripStops.b) >= 0);
  const tripLift = (t) => groundStops[t.east ? tripStops.a : tripStops.b];   // each wing has its own lift: the flat's side of the building decides
  // where each leg stands: [x, z, level, index of the ground stop it belongs to]
  const tripPoint = (t, leg) => {
    const L = tripLift(t), li = t.east ? tripStops.a : tripStops.b;
    if (leg === 0) return [...groundStops[tripStops.entrance].at, G0, tripStops.entrance];
    if (leg === 1) return [...groundStops[tripStops.lobby].at, G0, tripStops.lobby];
    if (leg === 2) return [...L.at, G0, li];
    if (leg === 3) return [...L.at, t.level, li];
    return tripDoor.current?.key === t.key + t.level ? [...tripDoor.current.pt, t.level, li] : [...L.at, t.level, li];
  };
  const tripMap = (lv) => api.current?.levelWalk(lv, Object.fromEntries(groundStops.map((x) => [x.id, x.at])));
  // the flat's entrance door (lib/doors.js): the journey's last stop is in front of it, shut
  const tripDoorOf = (t) => api.current?.doors?.info(t.level, t.key) || null;
  async function tripFindDoor(t) {
    if (tripDoor.current?.key === t.key + t.level) return tripDoor.current;
    const i = tripDoorOf(t), m = i && tripMap(t.level), L = tripLift(t).at, from = m?.nearest(L[0], L[1], 1.5), pt = from && m.nearest(i.stand[0], i.stand[1], 1.2, from);
    return (tripDoor.current = pt ? { pt, key: t.key + t.level } : null);
  }
  // put the visitor down at a leg's standing point, looking the way the walk goes on
  const liftId = (t) => (t.east ? 'a' : 'b'), liftBusy = () => liftSt === 'calling' || liftSt === 'riding' || liftSt === 'stepping' || !!doorSt;
  function tripPlace(t, { instant = false, glide = false } = {}) {
    const s = api.current; if (!s) return;
    const [x0, z0, lv, si] = tripPoint(t, t.leg), m = tripMap(lv), at = m?.nearest(x0, z0, 1.5) || [x0, z0];
    const nx = t.leg < 4 && t.leg !== 2 ? tripPoint(t, t.leg + 1) : null;
    const g = groundStops[si], a = ((g.look ?? 0) * Math.PI) / 180;
    let dx = Math.sin(a), dz = -Math.cos(a);
    // look the way the walk goes on: along the first stretch of the path, not straight at the far end through the walls
    if (nx && m) { const to = m.nearest(nx[0], nx[1], 1.5, at), way = to && m.path(at[0], at[1], to[0], to[1]), a1 = way && (way.find((q2) => Math.hypot(q2[0] - at[0], q2[1] - at[1]) > 1.6) || way[way.length - 1]);
      if (a1 && Math.hypot(a1[0] - at[0], a1[1] - at[1]) > 0.3) { dx = a1[0] - at[0]; dz = a1[1] - at[1]; } }
    if (t.leg === 4) { const d = tripDoorOf(t); if (d) { dx = d.c[0] - at[0]; dz = d.c[1] - at[1]; } }   // at the door: face it
    doorTok.current++; setDoorSt(null); s.doors?.shut();
    inside.current = true; walkPath.current = null; held.current.clear(); setTripGoing(false); setLiftSt(null);
    if (!glide) s.lifts?.setAt(liftId(t), t.leg >= 3 ? t.level : G0);
    const was = !instant && !glide && m && walk.current?.type === 'ground' && walk.current.map === m ? [walk.current.x, walk.current.z] : null;   // on this floor already: Skip and Back are walked when the way is short
    walk.current = m ? { map: m, type: 'ground', level: lv === G0 ? null : lv, x: at[0], z: at[1] } : null; setFoot(!!m);
    setStop(si); setMode('ground'); setView('entrance'); setUnit(null); setFlat(null); setRoom(null); setLevel(null); setExtLevel(null); setOpen(null); setSheet(null); setExplode(false); setSpin(false); setPhoto(false); setPano(false);
    const to = { tx: at[0], ty: yOf(lv) + 1.55, tz: at[1], theta: Math.atan2(-dz, -dx), phi: 0.03, r: 0.05, fov: 76 };
    if (glide) flyTo(to, { duration: 0.7 }); else if (instant) flyTo(to, { duration: 0 });
    else if (was && (walk.current.x = was[0], walk.current.z = was[1], stroll(m, was, at, 1, 1, to, { maxLen: 14 }))) { /* on the way */ }
    else { if (walk.current) { walk.current.x = at[0]; walk.current.z = at[1]; } hop(() => flyTo(to, { duration: 0 })); }
    stateTo({ focus: null, cut: 0, explode: 0, finish: 0, unitAlpha: 0 }, { duration: 0.3 });
  }
  // ---------- the lift: call it, step in, press the floor, ride, step out ----------
  const lookTo = (dx, dz) => Math.atan2(-dz, -dx);
  async function liftCall() {
    const t = tripRef.current, L = api.current?.lifts; if (!t) return;
    if (!L) { setSheet('lift'); return; }
    setLiftSt('calling'); await L.call(liftId(t), G0);
    if (tripRef.current?.key === t.key && tripRef.current.leg === 2) setLiftSt('open');
  }
  function liftStepIn() {
    const t = tripRef.current, i = api.current?.lifts?.info(liftId(t)); if (!i) return;
    walk.current = null; walkPath.current = null; held.current.clear(); setFoot(false); setLiftSt('stepping');
    flyTo({ ...cam.current, tx: i.stand[0], tz: i.stand[1], theta: lookTo(i.dir, 0), phi: 0.03, r: 0.05, fov: 76 }, { duration: 1.5 });
    setTimeout(() => { if (tripRef.current?.key !== t.key || tripRef.current.leg !== 2) return;
      flyTo({ ...cam.current, theta: lookTo(-i.dir, 0.3 * i.dir), phi: 0.03 }, { duration: 0.9 }); setLiftSt('in'); setSheet('lift'); }, 1600);
  }
  async function liftRide() {
    const t = tripRef.current, L = api.current?.lifts; setSheet(null); if (!t) return;
    if (!L || liftSt !== 'in') { tripJump(3); return; }
    setLiftSt('riding'); camTween.current?.kill();
    await L.ride(liftId(t), t.level, (y) => { cam.current.ty = y + 1.55; push(); });
    if (tripRef.current?.key === t.key && tripRef.current.leg === 2) setLiftSt('arrived');
  }
  function liftStepOut() {
    const t = tripRef.current; if (!t) return; const n = { ...t, leg: 3 }, [x0, z0] = tripPoint(n, 3);
    setLiftSt('stepping'); flyTo({ ...cam.current, tx: x0, tz: z0 }, { duration: 1.4 });
    setTimeout(() => { if (tripRef.current?.key !== t.key || tripRef.current.leg !== 2) return;
      tripRef.current = n; setTrip(n); tripFindDoor(n).catch(() => null).then(() => { if (tripRef.current?.key === n.key && tripRef.current.leg === 3) tripPlace(n, { glide: true }); });
      api.current?.lifts?.close(liftId(t)); }, 1450);
  }
  function tripStart(f, lv, leg = 0, opts) {
    if (!canTrip || !api.current) return;
    const t = { key: f.key, type: f.type, sx: f.sx, sz: f.sz, east: f.at[0] > 0, level: lv, leg };
    api.current.prewalk(Object.fromEntries(groundStops.map((x) => [x.id, x.at])), lv);   // the flat's floor, worked out while the visitor is still downstairs
    tripRef.current = t; setTripPick(false); setIntLevel(lv); setTrip(t); setMode('ground'); setStop(tripPoint(t, Math.min(leg, 3))[3]); setSheet(null);
    if (leg >= 3) tripFindDoor(t).then(() => { if (tripRef.current?.key === t.key) tripPlace(t, opts); }); else { tripPlace(t, opts); api.current.loadUnit(f.type).catch(() => {}); }
  }
  // a leg forward or back, standing at once where it begins (Skip, Back, and what the browser's Back asks for)
  function tripJump(leg) {
    const t = tripRef.current; if (!t || leg < 0 || liftBusy()) return;
    if (leg > 4) { tripOpen(); return; }
    const n = { ...t, leg }; tripRef.current = n; setTrip(n);
    if (leg >= 3) tripFindDoor(n).then(() => { if (tripRef.current?.key === n.key) tripPlace(n); }); else tripPlace(n);
  }
  // walk on to the end of this leg, from wherever the visitor has wandered to
  function tripWalk() {
    const t = tripRef.current, w = walk.current; if (!t || !w) return;
    const go = () => { const [x, z] = tripPoint(t, t.leg + 1), to = w.map.nearest(x, z, 1.5, [w.x, w.z]), way = to && w.map.path(w.x, w.z, to[0], to[1]);
      if (!way) { flash('No way there on foot from here. Use Skip to carry on.', 4000); return; }
      camTween.current?.kill(); walkPath.current = way; setTripGoing(true); setInteracted(true);
      // look along the way: the eye turns to the first stretch, the visitor can still drag to look around
      const o = cam.current, a = way.find((q2) => Math.hypot(q2[0] - w.x, q2[1] - w.z) > 0.8) || way[way.length - 1]; let th = Math.atan2(-(a[1] - w.z), -(a[0] - w.x));
      while (th - o.theta > Math.PI) th -= Math.PI * 2; while (o.theta - th > Math.PI) th += Math.PI * 2;
      gsap.to(o, { theta: th, phi: 0.03, duration: 0.6, ease: 'power2.out', onUpdate: push }); walkLoop(); };
    if (t.leg === 3) tripFindDoor(t).then((d) => { if (d) go(); else flash('The door of this flat could not be found on the floor. Use Skip to step inside.', 4500); }); else go();
  }
  // without a door to open (a building whose doors are not hung): straight into the flat, behind a fade
  function tripEnter(t) {
    const f = flats.find((x) => x.key === t.key); if (!f) return;
    hist.current.force = 'any'; hop(() => selectFlat(f, t.level, null));
  }
  // the door: the flat's interior is fetched and put in place behind it, the leaf swings in, the visitor walks through
  async function tripOpen() {
    const t = tripRef.current, s = api.current, f = t && flats.find((x) => x.key === t.key); if (!t || !s || !f || doorSt) return;
    const D = s.doors, i = tripDoorOf(t); if (!D || !i) { tripEnter(t); return; }
    if (t.leg !== 4) { const n = { ...t, leg: 4 }; tripRef.current = n; setTrip(n); await tripFindDoor(n); tripPlace(n, { instant: true }); }
    const tok = ++doorTok.current, stale = () => doorTok.current !== tok || tripRef.current?.key !== t.key;
    walkPath.current = null; setTripGoing(false); setDoorSt('loading');
    try { await s.loadUnit(t.type); } catch (e) { if (!stale()) { setDoorSt(null); flash('This flat could not be loaded. Check the connection and try again.', 5000); } return; }
    if (stale()) return;
    stTween.current?.kill(); s.set({ unit: t.type, unitAt: { sx: f.sx, sz: f.sz, level: t.level }, unitAlpha: 1, buildingAlpha: 1, inside: 1 });
    walk.current = null; held.current.clear(); setFoot(false); setDoorSt('opening');
    const th = lookTo(i.in[0], i.in[1]), y = yOf(t.level);
    flyTo({ ...cam.current, tx: i.stand[0], tz: i.stand[1], ty: y + 1.55, theta: th, phi: 0.03, r: 0.05, fov: 76 }, { duration: 0.9 });
    await D.open(t.level, t.key, 1.4); if (stale()) return;
    setDoorSt('walking'); flyTo({ ...cam.current, tx: i.inside[0], tz: i.inside[1], ty: y + 1.5, theta: th, phi: 0.05 }, { duration: 2.4 });
    setTimeout(() => { if (!stale()) tripArrive(t, f); }, 2450);
  }
  tripOpenRef.current = tripOpen;
  // inside the door: the journey ends and the flat's own room-by-room walk takes over, without moving the visitor
  function tripArrive(t, f) {
    const s = api.current; if (!s) return;
    const map = s.unitWalk(f.type), lx = cam.current.tx * f.sx, lz = cam.current.tz * f.sz, at = map?.nearest(lx, lz, 2.5) || null, rs = s.unitRooms(f.type);
    // the room one has stepped into: of the rooms that can be walked, the one with the shortest way from here (not a toilet off the passage)
    let r = null, best = 1e9;
    if (at) for (const q of rs) { if (!q.stand || q.cat === 'toilet' || q.cat === 'passage' || q.size[0] * q.size[1] <= 1 || !(q.clear >= 0.15)) continue; const st = map.start[q.key] || q.stand, way = st && map.path(at[0], at[1], st[0], st[1]); if (!way) continue;
      let len = 0, a = at; for (const b of way) { len += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; } if (len < best) { best = len; r = q; } }
    if (!at || !r) { tripEnter(t); return; }
    hist.current.force = 'room'; setDoorSt(null);
    setUnitMin(innerWidth <= 760 || innerHeight <= 520);
    setIntLevel(t.level); setUnit(f.type); setFlat(f); setRooms(rs); setRoom(r.key); setMode('unit'); setStop(null); setLevel(null); setExtLevel(null); setOpen(null); setSheet(null); setExplode(false); setUnitLoading(false);
    walk.current = { map, type: f.type, x: at[0], z: at[1] }; walkPath.current = null; held.current.clear(); inside.current = true;
    flyTo({ ...cam.current, tx: at[0] * f.sx, tz: at[1] * f.sz, ty: yOf(t.level) + 1.5, r: 0.02 }, { duration: 0.5 });
    stateTo({ focus: t.level, cut: 1, explode: 0, finish: 0, unitAlpha: 1, unit: f.type, unitAt: { sx: f.sx, sz: f.sz, level: t.level }, inside: true }, { duration: 0.5 });
  }
  const tripLeave = () => { if (liftBusy()) return; if (!walk.current) { const t0 = tripRef.current; if (t0) { tripPlace(t0, { instant: true }); } } setWalkLevel(walk.current?.level || null); setTrip(null); setTripGoing(false); walkPath.current = null; flash('You are walking freely. Use the step bar to move about, or pick a flat to head for again.', 4500); };
  // arriving: the end of a leg is reached on foot, by the guided walk or on the visitor's own
  useEffect(() => {
    if (!trip || mode !== 'ground') return undefined;
    const id = setInterval(() => { const t = tripRef.current, w = walk.current; if (!t || !w || t.leg === 2 || t.leg > 3 || camTween.current?.isActive()) return;
      if (t.leg === 3 && tripDoor.current?.key !== t.key + t.level) return;
      const [x, z, lv] = tripPoint(t, t.leg + 1); if ((w.level || G0) !== lv) return;
      if (!walkPath.current?.length && tripGoing) setTripGoing(false);
      if (Math.hypot(w.x - x, w.z - z) < (t.leg === 3 ? 0.45 : 0.75)) { walkPath.current = null; setTripGoing(false); { setTrip({ ...t, leg: t.leg + 1 });
        if (t.leg === 3) { const d = tripDoorOf(t), o = cam.current; if (d) { let th = lookTo(d.c[0] - w.x, d.c[1] - w.z); while (th - o.theta > Math.PI) th -= Math.PI * 2; while (o.theta - th > Math.PI) th += Math.PI * 2; gsap.to(o, { theta: th, phi: 0.03, duration: 0.8, ease: 'power2.out', onUpdate: push }); } }   // at the flat: turn to face its door
        if (t.leg === 1) { const g = groundStops[tripPoint(t, 2)[3]], a = ((g.look ?? 0) * Math.PI) / 180, o = cam.current; let th = Math.atan2(Math.cos(a), -Math.sin(a));   // at the lift: turn to face its door
          while (th - o.theta > Math.PI) th -= Math.PI * 2; while (o.theta - th > Math.PI) th += Math.PI * 2; gsap.to(o, { theta: th, phi: 0.03, duration: 0.8, ease: 'power2.out', onUpdate: push }); } } } }, 200);
    return () => clearInterval(id);
  }, [trip, mode, tripGoing]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (trip && mode !== 'ground') { setTrip(null); setTripGoing(false); } }, [mode, trip]);
  useEffect(() => { const pt = pendingTrip.current; if (!ready || !pt) return; pendingTrip.current = null;
    const f = flats.find((x) => x.key === pt.key); if (f && canTrip) tripStart(f, flatLevels.includes(pt.level) ? pt.level : p.typical, Math.max(0, Math.min(4, pt.leg)), { instant: true }); }, [ready]);   // eslint-disable-line react-hooks/exhaustive-deps
  const tripUI = trip && mode === 'ground' ? (() => {
    const u = p.units.find((x) => x.id === trip.type), fl = levelLabel(trip.level).toLowerCase(), wing = trip.east ? 'A' : 'B';
    const L = [
      { title: 'At the entrance', note: 'Drag to look around. The lobby is under the canopy.', go: 'Walk into the lobby' },
      { title: 'Entrance lobby', note: `Flat ${trip.type} is in wing ${wing}: its lift is ahead.`, go: `Walk to lift ${wing}` },
      { calling: { title: `Lift ${wing}`, note: 'The lift is on its way.', go: 'The lift is coming…' }, open: { title: `Lift ${wing}`, note: 'The doors are open.', go: 'Step in' },
        stepping: { title: `Lift ${wing}`, note: '', go: '…' }, in: { title: `In lift ${wing}`, note: `Flat ${trip.type} is on the ${fl}: its button is lit.`, go: 'Press your floor' },
        riding: { title: `In lift ${wing}`, note: `Going up to the ${fl}.`, go: 'Going up…' }, arrived: { title: `In lift ${wing} · ${levelLabel(trip.level)}`, note: 'The doors are open.', go: 'Step out' },
      }[liftSt] || { title: `Lift ${wing}`, note: `Flat ${trip.type} is on the ${fl}. Call the lift.`, go: 'Call the lift' },
      { title: `Lift lobby · ${levelLabel(trip.level)}`, note: `Six flats open off this lobby. Flat ${trip.type} is ${u ? (u.name.split(' · ')[1] || '').toLowerCase() : ''}.`, go: `Walk to flat ${trip.type}` },
      (() => { const no = tripDoorOf(trip)?.no, ti = `Flat ${trip.type}${no ? ' · No. ' + no : ''}`;
        return { loading: { title: ti, note: 'Fetching the flat.', go: 'Opening…' }, opening: { title: ti, note: '', go: 'Opening…' }, walking: { title: ti, note: '', go: 'Stepping in…' } }[doorSt] || { title: ti, note: 'Its door is shut. Open it, or tap the door, to step inside.', go: 'Open the door' }; })(),
    ][trip.leg];
    return { ...L, kicker: `To flat ${trip.type} · ${levelLabel(trip.level)} · ${trip.leg + 1} of 5`,
      label: tripGoing ? 'Pause' : (walk.current && trip.leg !== 2 && trip.leg < 4 && (() => { const pt = tripPoint(trip, trip.leg), w = walk.current; return Math.hypot(w.x - pt[0], w.z - pt[1]) > 2.5; })() ? L.go.replace(/^Walk/, 'Carry on') : L.go),
      busy: liftBusy(),
      act: () => { if (tripGoing) { walkPath.current = null; setTripGoing(false); } else if (trip.leg === 2) ({ open: liftStepIn, in: () => setSheet('lift'), arrived: liftStepOut }[liftSt] || (liftSt ? () => {} : liftCall))(); else if (trip.leg === 4) tripOpen(); else tripWalk(); } };
  })() : null;
  const next = (() => {
    if (photo && still) return { label: 'Back to the 3D model', go: () => setPhoto(false), alt: mode === 'exterior' && canTrip ? { label: 'Walk in', go: () => selectGround(tripStops.entrance) } : null };
    if (mode === 'exterior') return { label: flatLevels ? 'Choose a flat' : 'See the typical floor', go: () => selectMode('interior'), alt: groundStops ? { label: canTrip ? 'Walk in' : 'Walk the ground floor', go: () => selectGround(canTrip ? tripStops.entrance : 0) } : null };
    if (mode === 'interior') return flatLevels ? { label: `Tap a flat, or list all ${flats.length}`, go: () => setSheet('flats') } : { label: 'Choose a flat type', go: () => setSheet('units') };
    if (mode === 'unit') { const back = { label: flat ? '← All flats' : '← Typical floor', go: goUp };
      return flat && roomList.length ? { label: 'Walk through the rooms', go: () => selectRoom(roomList[0].key), back, alt: canTrip ? { label: 'Arrive by the lobby and lift', go: () => tripStart(flat, intLevel) } : null } : { label: 'Other flat types', go: () => setSheet('units'), back }; }
    return null;
  })();
  // everything that is not the next step: one sheet behind "More"
  const tools = [
    { label: 'Floor by floor', icon: IC.floors, go: () => setSheet('floors'), on: !!level || !!extLevel },
    groundStops && { label: 'Ground-floor walk', icon: IC.place, go: () => selectGround(0), on: mode === 'ground' },
    { label: 'Flat types', icon: IC.types, go: () => setSheet('units') },
    still && { label: 'Rendered still', icon: IC.photo, go: () => { setSheet(null); setSpin(false); setPhoto(!photo); }, on: photo },
    panoOf && { label: panoSpots ? 'Photo walk (360°)' : '360° inside', icon: IC.pano, go: () => { setSheet(null); setPano(true); } },
    mode === 'unit' && room && { label: 'Room sizes', icon: IC.floors, go: () => { setSheet(null); setDims(!dims); }, on: dims },
    { label: 'Auto-rotate', icon: IC.spin, go: () => { setSheet(null); setSpin(!spin); }, on: spin },
    { label: 'Reset view', icon: IC.reset, go: () => { setSheet(null); reset(); } },
    { label: 'Share', icon: IC.share, go: () => { setSheet(null); share(); } },
    canFull && { label: full ? 'Exit fullscreen' : 'Fullscreen', icon: full ? IC.unfull : IC.full, go: () => { setSheet(null); toggleFull(); }, on: full },
    { label: 'Guided tour', icon: IC.tour, go: () => setSheet('leave') },
    { label: 'About', icon: IC.info, go: () => setSheet('info') },
    { label: 'How it works', icon: IC.help, go: () => { setSheet(null); setTip(0); } },
  ].filter(Boolean);
  const unitRow = curUnit && p.finish?.schedule?.rows.find((r) => r.flat === `Unit ${curUnit.id}` || r.flat === curUnit.id);
  const [sheetV, sheetOut] = useLinger(sheet), [toastV, toastOut] = useLinger(toast, 220), [, loadOut] = useLinger(!ready, 450);
  const card = (() => {
    if (!open) return null;
    const ext = extPins.find((h) => h.id === open);
    if (ext && mode === 'exterior') return { kicker: p.name, title: ext.title, lines: ext.lines, h: ext };
    const fl = floorPins.find((h) => h.id === open);
    if (fl) { const c = cardFor(p, fl); return { ...c, link: null, h: fl }; }
    return null;
  })();
  // what a screen reader is told when the view changes
  const say = !ready ? '' : pano ? '360° view of the flat' : mode === 'unit' ? (room ? `${roomList.find((r) => r.key === room)?.label || 'Room'}, flat ${unit}, ${levelLabel(intLevel).toLowerCase()}` : `${curUnit?.name || 'Flat'}, seen from above`)
    : mode === 'ground' && stop != null ? `Ground floor: ${groundStops[stop].label}` : mode === 'interior' ? `Flats on the ${levelLabel(intLevel).toLowerCase()}` : level ? `Looking inside the ${levelLabel(level).toLowerCase()}` : `Outside: ${views.find((v) => v.id === view)?.label || 'the building'}`;
  // a sheet takes the keyboard focus when it opens and hands it back when it closes
  const lastFocus = useRef(null);
  useEffect(() => {
    if (!sheet) { const el = lastFocus.current; lastFocus.current = null; if (el && document.contains(el)) el.focus({ preventScroll: true }); return; }
    if (!lastFocus.current) lastFocus.current = document.activeElement;
    root.current?.querySelector('.sr-sheet .x')?.focus({ preventScroll: true });
  }, [sheet]);
  // room sizes drawn in the room: width and length along the far walls, height at the far corner
  const CEIL_H = (p.floorH || 2.7) - 0.15;
  const dimRoom = mode === 'unit' && flat && room ? roomList.find((r) => r.key === room) || null : null;
  useEffect(() => {
    const s = api.current, svg = dimEl.current; if (!s || !svg || !dims || !dimRoom || !flat) return undefined;
    const y0 = yOf(intLevel) + 0.04, cx = dimRoom.c[0] * flat.sx, cz = dimRoom.c[1] * flat.sz, hw = dimRoom.size[0] / 2 - 0.06, hd = dimRoom.size[1] / 2 - 0.06;
    const gs = [...svg.querySelectorAll('g')];
    const upd = () => { const o = cam.current; if (!o) return;
      const fx = o.tx < cx ? cx + hw : cx - hw, fz = o.tz < cz ? cz + hd : cz - hd;
      const L = [[[cx - hw, y0, fz], [cx + hw, y0, fz], fmtLen(dimRoom.size[0], ft)], [[fx, y0, cz - hd], [fx, y0, cz + hd], fmtLen(dimRoom.size[1], ft)], [[fx, y0, fz], [fx, y0 + CEIL_H - 0.06, fz], fmtLen(CEIL_H, ft)]];
      L.forEach(([a, b, txt], i) => { const g = gs[i], A = s.project(a), B = s.project(b), ok = A[2] && B[2];
        g.style.display = ok ? '' : 'none'; if (!ok) return;
        const ln = g.children[0], bg = g.children[1], tx = g.children[2], mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
        ln.setAttribute('x1', A[0]); ln.setAttribute('y1', A[1]); ln.setAttribute('x2', B[0]); ln.setAttribute('y2', B[1]);
        tx.textContent = txt; tx.setAttribute('x', mx); tx.setAttribute('y', my); const w = txt.length * 7.4 + 14; bg.setAttribute('x', mx - w / 2); bg.setAttribute('y', my - 11); bg.setAttribute('width', w); bg.setAttribute('height', 22); });
    };
    const off = s.onFrame(upd); upd(); s.dirty?.(); return off;
  }, [dims, dimRoom, flat, intLevel, ft, yOf, CEIL_H]);
  // a view of the outside that has a rendered still fades to it once the camera has come to rest; the first touch brings the live model back
  const rested = useRef(0);
  useEffect(() => {
    if (!ready || !still || mode !== 'exterior' || photo || tip >= 0 || sheet || open || spin || playing) return undefined;
    if (rested.current === view + tod) return undefined;   // once per view: after a touch it stays live
    const t = setTimeout(() => { rested.current = view + tod;
      const o = cam.current, h = home.current;   // only if the camera still stands on the preset: a visitor who has turned the model keeps it live
      if (o && h && Math.abs(o.theta - h.theta) < 0.01 && Math.abs(o.phi - h.phi) < 0.01 && Math.abs(o.r / h.r - 1) < 0.01 && !camTween.current?.isActive()) setPhoto(true); }, 2600);
    return () => clearTimeout(t);
  }, [ready, still, mode, view, tod, photo, tip, sheet, open, spin, playing, interacted]);   // eslint-disable-line react-hooks/exhaustive-deps
  const tipT = tip >= 0 ? TIPS[tip] : null;
  const tipStyle = (() => {
    if (!tipT) return null;
    if (!tipBox) return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' };
    const W = typeof innerWidth === 'number' ? innerWidth : 1000, Hh = typeof innerHeight === 'number' ? innerHeight : 800;
    const below = tipBox.y < Hh * 0.45;
    const x = Math.max(150, Math.min(W - 150, tipBox.x));
    return below ? { left: x, top: tipBox.b + 14, transform: 'translateX(-50%)' } : { left: x, top: tipBox.y - 14, transform: 'translate(-50%, -100%)' };
  })();

  return (
    <div ref={root} className={`sr${night ? ' sr-night' : ''}${ready ? ' sr-ready' : ''}${sheetOut ? ' sheet-out' : ''}${toastOut ? ' toast-out' : ''}`} style={{ '--accent': p.accent, '--accent-ink': p.accentInk || p.accent }}>
      <h1 className="sr-vh">{p.name}: 3D showroom</h1>
      <p className="sr-vh" role="status" aria-live="polite">{say}</p>
      <div className={`sr-fade${fade ? ' on' : ''}`} aria-hidden="true" />
      <div ref={stageEl} className="sr-stage" role="img" aria-label={`3D model of ${p.name}. Drag to orbit, pinch or scroll to zoom.`} tabIndex={0} />

      <ThumbSticks onFrame={stickFrame} onStart={stickStart} className="sr-sticks"
        left={onFoot ? 'Move' : 'Zoom'} right={mode === 'ground' || (mode === 'unit' && room) ? 'Look' : 'Orbit'}
        hidden={!ready || !!sheet || pano || tip >= 0 || !!open || (photo && !!still) || (mode === 'unit' && !room && !unitMin)} />

      {still && photo && (
        <div className={`sr-photo${photoOk ? ' on' : ''}`} aria-hidden={!photoOk}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={still} alt={`Rendered still of ${p.name}`} onLoad={() => setPhotoOk(true)} onError={() => { setPhoto(false); flash('No rendered still for this view yet'); }} />
          <span className="tag">Rendered still · drag to return to the live model · finishes indicative</span>
        </div>
      )}
      {pano && panoOf && (panoKey
        ? <PanoView src={stillUrl(`${p.stills.base}/unit_${unit}_pano_${panoKey}.webp`)} heading={-90} label={`${roomList.find((r) => r.key === panoKey)?.label || 'Room'} · flat ${unit}`} note="Rendered 360° photo · drag to look, tap a room name to step there · finishes indicative" links={panoLinks} onGo={setPanoRoom} onClose={goUp} />
        : <PanoView src={stillUrl(`${p.stills.base}/unit_${unit}_pano.webp`)} heading={panoOf.heading || 0} label={curUnit?.name || 'Flat'} onClose={goUp} />)}

      {(!ready || loadOut) && (
        <div className={`sr-loading${ready ? ' out' : ''}`} aria-live="polite" aria-hidden={ready || undefined}>
          <p className="k">{p.developer}</p>
          <p className="h">{p.name}</p>
          <div className="bar"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <p className="pct">{failed === 'nogl' ? `This browser cannot show 3D here.${p.stills ? ' The rendered views are below.' : ''}` : failed ? 'The 3D model could not be loaded.' : `Loading the 3D showroom · ${Math.round(progress * 100)}%`}</p>
          {failed && failed !== 'nogl' && <button type="button" className="retry" onClick={() => location.reload()}>Try again</button>}
          {failed === 'nogl' && p.stills && (
            <div className="stills">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {(p.stills.views || []).map((v) => <img key={v} src={stillUrl(`${p.stills.base}/hero_${v}_day.webp`)} alt={`${p.name}: rendered view, ${v}`} loading="lazy" />)}
            </div>
          )}
          {failed && <Link className="retry quiet" href={p.href}>Open the guided tour instead</Link>}
        </div>
      )}

      <header className="sr-top">
        {depth > 0
          ? <button type="button" className="sr-back" onClick={goUp} aria-label={pano ? 'Close the 360° view' : mode === 'unit' && room ? 'Back to the whole flat' : mode === 'unit' ? 'Back to the flats on this floor' : 'Back to the outside of the building'} title="Back"><Icon d={IC.back} /></button>
          : <Link href={p.href} className="sr-back" aria-label={`Back to the ${p.name} tour`} title={`${p.name} guided tour`}><Icon d={IC.back} /></Link>}
        <div className="sr-title"><b>{p.name}</b><small>3D showroom · {p.place}</small></div>
        <div className="sr-mode" role="tablist" aria-label="View">
          <button type="button" role="tab" aria-selected={mode === 'exterior'} className={mode === 'exterior' ? 'on' : ''} onClick={() => selectMode('exterior')}>Exterior</button>
          <button type="button" role="tab" aria-selected={mode !== 'exterior'} className={mode !== 'exterior' ? 'on' : ''} onClick={() => selectMode('interior')}>Interior</button>
        </div>
        <nav className="sr-rail" aria-label="Clock and more">
          <button type="button" className="sr-timebtn" onClick={() => setSheet(sheet === 'clock' ? null : 'clock')} aria-pressed={sheet === 'clock'} title="Time of day: sun, shadows and lights"><Icon d={night ? IC.moon : IC.sun} /><span>{fmtTime(hour)}</span></button>
          <button type="button" className="sr-morebtn" onClick={() => setSheet(sheet === 'more' ? null : 'more')} aria-pressed={sheet === 'more'} aria-expanded={sheet === 'more'} title="Other views and tools"><Icon d={IC.more} /><span>More</span></button>
        </nav>
      </header>

      {tap && <i key={tap.k} className="sr-tap" style={{ left: tap.x, top: tap.y }} aria-hidden="true" />}
      <div className="sr-pins" aria-label="Hotspots" style={photo && still ? { display: 'none' } : undefined}>
        {pins.map((h) => (
          <button type="button" key={(h.abs ? 'g:' : mode === 'interior' ? 'f:' : 'e:') + h.id} ref={(n) => { pinsEl.current[h.id] = n; }}
            className={`sr-pin off${open === h.id ? ' sel' : ''}${h.unit || h.flat ? ' flat' : ''}${h.flatRef ? ' type' : ''}${h.abs ? ' go' : ''}${h.door ? ' door' : ''}`} onClick={() => (h.abs ? nav?.go(h.go) : h.flatRef ? selectFlat(h.flatRef) : setOpen(open === h.id ? null : h.id))} aria-expanded={h.flatRef || h.abs ? undefined : open === h.id}
            style={h.flatRef ? { '--pin': h.flatRef.color } : undefined} title={h.abs ? `Go to ${h.label}` : h.flatRef ? `Open flat ${h.flatRef.type}, ${h.flatRef.side}` : undefined}>
            <i>{h.flatRef ? h.label : null}</i>{!h.flatRef && <span>{h.label}{h.door ? ' ↑' : ''}</span>}
          </button>
        ))}
      </div>

      {card && (
        <aside className="sr-card" role="dialog" aria-label={card.title}>
          <button type="button" className="x" onClick={() => setOpen(null)} aria-label="Close">×</button>
          <p className="k">{card.kicker}</p>
          <h3>{card.title}</h3>
          {card.stats && <ul className="st">{card.stats.map(([v, l]) => <li key={l}><b>{v}</b>{l}</li>)}</ul>}
          <ul className="ln">{card.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          {pinAction(card.h) && (
            <button type="button" className="go" onClick={pinAction(card.h)}>
              {card.h.unit || card.h.flat ? 'Open this flat in 3D' : `Go to ${views.find((v) => v.id === card.h.view)?.label.toLowerCase()} view`} →
            </button>
          )}
        </aside>
      )}

      {mode === 'unit' && curUnit && !room && (
        <aside className={`sr-card sr-unitcard${unitMin ? ' min' : ''}`} aria-live="polite">
          <button type="button" className="fold" onClick={() => setUnitMin(!unitMin)} aria-expanded={!unitMin} aria-label={unitMin ? 'Show the flat details' : 'Fold the flat details'}><Icon d={IC.chev} /></button>
          <p className="k">{unitRow?.type || 'Furnished flat'}{unitRow?.count ? ` · ${unitRow.count} per floor` : ''}</p>
          <h3>{curUnit.name}</h3>
          <ul className="st"><li><b>{curUnit.carpet}</b><i className="alt">{sqft(curUnit.carpet)} sq ft</i>{p.slug === 'mansouza' ? 'sum of rooms (modelled)' : 'carpet (modelled)'}</li><li><b>{levelLabel(flat ? intLevel : p.typical).replace(' floor', '')}</b>{flat ? `floor · ${flat.side}` : 'floor shown'}</li></ul>
          <ul className="ln">{curUnit.rooms.split(' · ').map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="fine">{p.slug === 'mansouza' ? 'Furniture placed by room type: no furniture drawing was supplied.' : 'Furnished from the architect’s furniture and electrical drawing.'}{unitLoading ? ' Loading the furnished model…' : ''}</p>
        </aside>
      )}

      {flatLevels && mode === 'interior' && (
        <div className="sr-sub" aria-label="Flats by floor">
          <div className="row" role="tablist" aria-label="Floor">
            {flatLevels.map((k) => (
              <button type="button" role="tab" key={k} aria-selected={intLevel === k} className={intLevel === k ? 'on' : ''} onClick={() => selectFloorPlan(k)}>
                <b>{levelLabel(k).replace(' floor', '')}</b><small>floor</small>
              </button>
            ))}
          </div>
          <p className="key">{p.units.map((u, i) => <span key={u.id}><i style={{ background: FLAT_COLORS[i % FLAT_COLORS.length] }}>{u.id}</i>{u.name.split(' · ')[1] || u.name}</span>)}</p>
        </div>
      )}
      {furnishing && mode === 'interior' && <div className="sr-badge">Furnishing the flats…</div>}
      {extLevel && (
        <div className="sr-badge sr-storey">
          <button type="button" onClick={() => stepStorey(-1)} disabled={extLevel === p.levels[0][0]} aria-label="Floor below"><Icon d={IC.chev} /></button>
          <span><b>{levelLabel(extLevel)}</b> from outside · +{(p.levels.find((l) => l[0] === extLevel) || [0, 0])[1].toFixed(2)} m</span>
          <button type="button" onClick={() => stepStorey(1)} disabled={extLevel === p.levels[p.levels.length - 1][0]} aria-label="Floor above" className="up"><Icon d={IC.chev} /></button>
          <button type="button" onClick={() => selectLevel(extLevel)} className="txt" title="Lift off the floors above and look in">Look inside</button>
          <button type="button" onClick={() => selectView('facade')} aria-label="Back to the whole building">×</button>
        </div>
      )}
      {level && (
        <div className="sr-badge">Looking inside the {levelLabel(level).toLowerCase()}{level !== p.typical ? ' · walls only, not furnished' : ''}<button type="button" onClick={() => selectView('facade')} aria-label="Back to the whole building">×</button></div>
      )}

      {plan && !sheet && !pano && tip < 0 && (
        <svg className="sr-plan sr-mini" viewBox={plan.box} role="group" aria-label="Plan of the flat: the dot is where you stand. Tap a room to go there.">
          {plan.rooms.map((r) => (
            <g key={r.key} className={`${r.go ? 'go' : ''}${r.key === room ? ' on' : ''}`} onClick={r.go ? () => nav?.go(r.key) : undefined}><rect x={r.x} y={r.y} width={r.w} height={r.h} rx="0.08" /></g>
          ))}
          <g className="me"><path d="M0 -0.62 L0.3 0.1 L-0.3 0.1 Z" /><circle r="0.2" /></g>
        </svg>
      )}
      {dims && dimRoom && !pano && (
        <>
          <svg ref={dimEl} className="sr-dims" aria-hidden="true">
            {[0, 1, 2].map((i) => <g key={i}><line /><rect rx="4" /><text /></g>)}
          </svg>
          <div className="sr-dimchip" role="group" aria-label="Room sizes">
            <span><b>{dimRoom.label}</b> {fmtLen(dimRoom.size[0], ft)} × {fmtLen(dimRoom.size[1], ft)} · ceiling {fmtLen(CEIL_H, ft)}<small>measured on the model, indicative</small></span>
            <button type="button" onClick={() => setFt(!ft)} aria-label={ft ? 'Show metres' : 'Show feet and inches'}>{ft ? 'm' : 'ft'}</button>
            <button type="button" onClick={() => setDims(false)} aria-label="Hide the room sizes">×</button>
          </div>
        </>
      )}
      <footer className="sr-bottom">
        {tripUI ? (
          <div className="sr-walk sr-trip" role="group" aria-label={`The way to flat ${trip.type}`}>
            <button type="button" className="step" onClick={() => tripJump(trip.leg - 1)} disabled={trip.leg === 0 || tripUI.busy} aria-label="Back one step of the way"><Icon d={IC.back} /><span>Back</span></button>
            <div className="cur"><small>{tripUI.kicker}</small><b>{tripUI.title}</b><i>{tripUI.note}</i></div>
            <button type="button" className="step next" onClick={tripUI.act} disabled={tripUI.busy}><span>{tripUI.label}</span>{!tripGoing && <Icon d={IC.back} />}</button>
            <button type="button" className="out" onClick={() => tripJump(trip.leg + 1)} disabled={tripUI.busy} title="Jump to the next step of the way">Skip</button>
            <button type="button" className="out" onClick={tripLeave} title="Stop the guided way and walk freely">Leave</button>
          </div>
        ) : nav ? (() => { const n = nav.list.length, prev = nav.list[(nav.i - 1 + n) % n], nx = nav.list[(nav.i + 1) % n]; return (
          <div className="sr-walk" role="group" aria-label="Step from place to place">
            <button type="button" className="step" onClick={() => nav.go(prev.key)} aria-label={`Back to ${prev.label}`}><Icon d={IC.back} /><span>{prev.label}</span></button>
            <button type="button" className="cur" onClick={() => setSheet(sheet === 'places' ? null : 'places')} aria-expanded={sheet === 'places'} title="All the places to step to"><small>{nav.kicker} · {nav.i + 1} of {n}</small><b>{nav.list[nav.i].label}</b>{nav.note && <em>{nav.note}</em>}</button>
            <button type="button" className="step next" onClick={() => nav.go(nx.key)} aria-label={`On to ${nx.label}`}><span>{nx.label}</span><Icon d={IC.back} /></button>
            {mode === 'unit' && panoSpots?.[room] && <button type="button" className="out photo" onClick={() => setPano(true)} title="Rendered 360° photo of this room" aria-label="Rendered 360° photo of this room">360°<span> photo</span></button>}
            {mode === 'ground' && canTrip && <button type="button" className="out photo" onClick={() => { setTripPick(true); setSheet('flats'); }} title="Pick a flat and go up to it by the lift">Lift to a flat</button>}
            <button type="button" className="out" onClick={nav.exit}>{nav.exitLabel}</button>
          </div>
        ); })() : next && (
          <div className="sr-next">
            {next.back && <button type="button" className="quiet" onClick={next.back.go}>{next.back.label}</button>}
            {next.go ? <button type="button" className="pri" onClick={next.go}>{next.label} →</button> : <p>{next.label}</p>}
            {next.alt && <button type="button" className="quiet" onClick={next.alt.go}>{next.alt.label}</button>}
          </div>
        )}
      </footer>

      {sheetV === 'more' && (
        <div className="sr-sheet sr-more" role="dialog" aria-label="Other views and tools">
          <div className="hd"><b>More</b><button type="button" className="x" onClick={() => setSheet(null)} aria-label="Close">×</button></div>
          <p className="k">Views of the building</p>
          <div className="chips">
            {views.filter((v) => v.mode === 'exterior').map((v) => (
              <button type="button" key={v.id} className={view === v.id && mode === 'exterior' && !level && !extLevel ? 'on' : ''} onClick={() => { setSheet(null); selectView(v.id); }}>{v.label}</button>
            ))}
          </div>
          <p className="k">Tools</p>
          <div className="tools">
            {tools.map((t) => (t.href
              ? <Link key={t.label} href={t.href}><Icon d={t.icon} /><span>{t.label}</span></Link>
              : <button type="button" key={t.label} aria-pressed={t.on} onClick={t.go}><Icon d={t.icon} /><span>{t.label}</span></button>))}
          </div>
        </div>
      )}

      {sheetV === 'places' && nav && (
        <div className="sr-sheet sr-places" role="dialog" aria-label="Places to step to">
          <div className="hd"><b>{nav.kicker}</b><button type="button" className="x" onClick={() => setSheet(null)} aria-label="Close">×</button></div>
          {plan && (
            <svg className="sr-plan" viewBox={plan.box} role="group" aria-label="Plan of the flat: you are at the dot">
              {plan.rooms.map((r) => (
                <g key={r.key} className={`${r.go ? 'go' : ''}${r.key === room ? ' on' : ''}`} onClick={r.go ? () => { setSheet(null); nav.go(r.key); } : undefined}>
                  <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="0.08" />
                  {r.label && <text x={r.x + r.w / 2} y={r.y + r.h / 2}>{r.label}</text>}
                </g>
              ))}
              <g ref={meEl} className="me"><path d="M0 -0.62 L0.3 0.1 L-0.3 0.1 Z" /><circle r="0.2" /></g>
            </svg>
          )}
          <ul>
            {nav.list.map((x, i) => (
              <li key={x.key}><button type="button" className={`${i === nav.i ? 'on' : ''}${mode === 'unit' && thumbOf(x.key) ? ' pic' : ''}`} onClick={() => { setSheet(null); nav.go(x.key); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {mode === 'unit' && thumbOf(x.key) && <img src={thumbOf(x.key)} alt="" loading="lazy" />}
                <span className="tx"><b>{x.label}</b></span></button></li>
            ))}
          </ul>
        </div>
      )}

      {sheetV === 'lift' && trip && (
        <div className="sr-sheet sr-lift" role="dialog" aria-label="Lift buttons">
          <div className="hd"><b>Lift {trip.east ? 'A' : 'B'} · press your floor</b><button type="button" className="x" onClick={() => setSheet(null)} aria-label="Close">×</button></div>
          <p>Flat {trip.type} is on the {levelLabel(trip.level).toLowerCase()}: its button is lit.</p>
          <div className="pad">
            {[...flatLevels].reverse().map((lv) => (
              <button type="button" key={lv} className={lv === trip.level ? 'on' : ''} onClick={() => { if (lv !== trip.level) { flash(`Flat ${trip.type} is on the ${levelLabel(trip.level).toLowerCase()}. Press the lit button.`, 3500); return; } liftRide(); }}>{flatLevels.indexOf(lv) + 1}</button>
            ))}
            <button type="button" disabled aria-label="Ground floor, where you are">G</button>
          </div>
        </div>
      )}
      {sheetV === 'flats' && flatLevels && (
        <div className="sr-sheet sr-flats" role="dialog" aria-label={`Flats on the ${levelLabel(intLevel).toLowerCase()}`}>
          <div className="hd"><b>{tripPick ? 'Which flat are you visiting?' : `${flats.length} flats · ${levelLabel(intLevel)}`}</b><button type="button" className="x" onClick={() => { setSheet(null); setTripPick(false); }} aria-label="Close">×</button></div>
          {tripPick && <div className="lv" role="group" aria-label="Floor">{flatLevels.map((lv) => <button type="button" key={lv} className={lv === intLevel ? 'on' : ''} aria-pressed={lv === intLevel} onClick={() => setIntLevel(lv)}>{levelLabel(lv).replace(/ floor/i, '')}</button>)}</div>}
          <ul>
            {flats.map((f) => { const u = p.units.find((x) => x.id === f.type); return (
              <li key={f.key}>
                <button type="button" onClick={() => (tripPick ? tripStart(f, intLevel) : selectFlat(f))}>
                  <span className="sw" style={{ background: f.color, color: '#fff' }}>{f.type}</span>
                  <span className="tx"><b>{u.name.split(' · ')[1] || u.name} · {f.side.replace('-', ' ')}</b><small>{u.carpet} · {sqft(u.carpet)} sq ft (modelled)</small></span>
                </button>
              </li>
            ); })}
          </ul>
        </div>
      )}
      {sheetV === 'leave' && (
        <div className="sr-sheet sr-leave" role="dialog" aria-label="Leave the 3D showroom?">
          <div className="hd"><b>Open the guided tour?</b><button type="button" className="x" onClick={() => setSheet(null)} aria-label="Close">×</button></div>
          <p className="fine">The guided tour is a separate page that you scroll through. It leaves the 3D showroom; the browser’s Back button brings you back here.</p>
          <div className="acts"><Link className="pri" href={p.href}>Open the guided tour</Link><button type="button" className="quiet" onClick={() => setSheet(null)}>Stay here</button></div>
        </div>
      )}

      {sheetV === 'units' && (
        <div className="sr-sheet" role="dialog" aria-label="Flat types">
          <div className="hd"><b>Flat types</b><button type="button" className="x" onClick={() => setSheet(null)} aria-label="Close">×</button></div>
          <ul>
            {p.units.map((u) => {
              const row = p.finish?.schedule?.rows.find((r) => r.flat === `Unit ${u.id}` || r.flat === u.id);
              return (
                <li key={u.id}>
                  <button type="button" className={unit === u.id ? 'on' : ''} onClick={() => selectUnit(u.id)}>
                    <span className="sw">{u.id}</span>
                    <span className="tx"><b>{u.name.split(' · ')[1] || u.name}</b><small>{u.carpet} · {sqft(u.carpet)} sq ft{row?.count ? ` · ${row.count} per floor` : ''}</small></span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="all" onClick={() => { setSheet(null); selectView('floor'); }}>See all flats on the {levelLabel(p.typical).toLowerCase()} →</button>
        </div>
      )}

      {sheetV === 'floors' && (
        <div className="sr-sheet sr-floors" role="dialog" aria-label="Floors">
          <div className="hd"><b>Floor by floor</b><button type="button" className="x" onClick={() => setSheet(null)} aria-label="Close">×</button></div>
          <div className="sr-seg" role="tablist" aria-label="How to show the floor">
            <button type="button" role="tab" aria-selected={floorMode === 'out'} className={floorMode === 'out' ? 'on' : ''} onClick={() => setFloorMode('out')}>From outside</button>
            <button type="button" role="tab" aria-selected={floorMode === 'cut'} className={floorMode === 'cut' ? 'on' : ''} onClick={() => setFloorMode('cut')}>Look inside</button>
          </div>
          <ul>
            {[...p.levels].reverse().map(([k, y, label]) => {
              const on = floorMode === 'out' ? extLevel === k : level === k;
              return (
                <li key={k}><button type="button" className={on ? 'on' : ''} onClick={() => (floorMode === 'out' ? selectStorey(k) : selectLevel(k))}>
                  <span className="tx"><b>{label}</b><small>+{y.toFixed(2)} m{flatLevels ? (flatLevels.includes(k) ? ` · ${flats.length} flats` : '') : floorMode === 'cut' && k === p.typical ? ' · furnished' : ''}</small></span>
                </button></li>
              );
            })}
          </ul>
          {(level || extLevel) && <button type="button" className="all" onClick={() => selectView('facade')}>Show the whole building</button>}
        </div>
      )}

      {sheetV === 'clock' && (
        <SunClock hour={hour} doy={doy} sun={sunInfo} playing={playing} accent={p.accent}
          onHour={(h) => { timeTween.current?.kill(); setPlaying(false); setHour(h); }}
          onPreset={(h) => timeTo(h)} onDoy={setDoy} onPlay={() => { timeTween.current?.kill(); setPlaying(!playing); }}
          onNight={toggleNight} onClose={() => setSheet(null)} />
      )}

      {sheetV === 'info' && (
        <div className="sr-sheet sr-info" role="dialog" aria-label="About this model">
          <div className="hd"><b>About this model</b><button type="button" className="x" onClick={() => setSheet(null)} aria-label="Close">×</button></div>
          <p>{p.blurb}</p>
          <ul className="facts">{p.facts.map(([v, l]) => <li key={l}><b>{v}</b>{l}</li>)}</ul>
          <p className="k">Not in this showroom yet</p>
          <ul className="gaps">{(SHOWROOM_GAPS[p.slug] || []).map((g) => <li key={g}>{g}</li>)}</ul>
          <p className="fine">Generated from the architect’s AutoCAD drawings; indicative. Layouts and areas are subject to the agreement and to approval of the authorities. Furniture: Poly Haven and Kenney (CC0).</p>
        </div>
      )}

      {ready && hint && tip < 0 && !sheet && <div className="sr-hint" key={hint} role="status"><i aria-hidden="true" />{hint}</div>}
      {toastV && <div className="sr-toast" role="status">{toastV}</div>}

      {tipT && (
        <div className="sr-tips" role="dialog" aria-label="How the showroom works">
          {tipBox && <div className="ring" style={{ left: tipBox.x - tipBox.w / 2 - 6, top: tipBox.y - 6, width: tipBox.w + 12, height: tipBox.h + 12 }} />}
          <div className="box" style={tipStyle}>
            <p className="k">{tip + 1} / {TIPS.length}</p>
            <h4>{tipT.title}</h4>
            <p>{tipT.text}</p>
            <div className="sr-tipnav">
              <button type="button" onClick={endTips}>Skip</button>
              <button type="button" className="pri" onClick={() => (tip + 1 < TIPS.length ? setTip(tip + 1) : endTips())}>{tip + 1 < TIPS.length ? 'Next' : 'Done'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
