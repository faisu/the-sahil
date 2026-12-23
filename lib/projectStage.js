// Generic three.js stage for the Dadamiya projects: a building split per level (<LEVEL>_<Category>
// nodes, served encrypted, see lib/modelFetch.js), optional furnished unit models, and the
// controls the GSAP tour drives from scroll position: camera, cut-away at a level, explode,
// day/night and the unit overlay. Renders on demand.
import * as THREE from 'three';
import { FLAT_COLORS } from './flatColors.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { fetchModel } from './modelFetch.js';
import { createAtmosphere, underside } from './atmosphere.js';
import { buildWalkMap, buildWalkMapIdle } from './walk.js';
import { createDoors } from './doors.js';
import { createLifts } from './lifts.js';
import { createCars } from './cars.js';
import { texUrl } from './assetV.js';

const MAT = {
  ArchWalls:     { color: 0xe6ddd0, roughness: .9 },
  Glass:         { color: 0x3d6b8f, roughness: .1, metalness: .3, transparent: true, opacity: .8, emissive: 0xffc98a, emissiveIntensity: 0 },
  WindowFrames:  { color: 0x3a3a3c, roughness: .4, metalness: .6 },
  Doors:         { color: 0x7a5a3c, roughness: .7 },
  Chajja:        { color: 0xf3f1ec, roughness: .6 },
  Slabs:         { color: 0xe3ddd1, roughness: .9 },
  Plinth:        { color: 0xc9c2b4, roughness: 1 },
  Terrace:       { color: 0xd8d4cb, roughness: .9 },
  Parapets:      { color: 0xf3f1ec, roughness: .6 },
  TerraceCore:   { color: 0xe9e4da, roughness: .8 },
  LMR:           { color: 0xe9e4da, roughness: .8 },
  OverheadTank:  { color: 0xd4d6dc, roughness: .7 },
  Water:         { color: 0x46c9d0, roughness: .05, transparent: true, opacity: .75, emissive: 0x1d8f9c, emissiveIntensity: .2 },
  Stairs:        { color: 0xd3c9b8, roughness: .9 },
  StairLandings: { color: 0xcfc8ba, roughness: .9 },
  Handrails:     { color: 0x4a443e, roughness: .4, metalness: .5 },
  LiftShaft:     { color: 0xbdb6a9, roughness: .9 },
  LiftCars:      { color: 0x8a8a8a, roughness: .3, metalness: .6 },
  Cars:          { color: 0x8a2d2d, roughness: .4, metalness: .3 },
  FurnWood:      { color: 0xb0885c, roughness: .7 },      // indicative ground-floor furniture (blocks)
  FurnDark:      { color: 0x34363a, roughness: .5, metalness: .3 },
  FurnSoft:      { color: 0x96a096, roughness: .9 },
  FurnSteel:     { color: 0xaeb2b6, roughness: .35, metalness: .8 },
  LobbyFloor:    { color: 0xd6cbb9, roughness: .4 },
  LobbyClad:     { color: 0xcfc5b2, roughness: .35 },
  LobbyPaint:    { color: 0xf1ede4, roughness: .85 },
  LobbyCeil:     { color: 0xf6f4ee, roughness: .9 },
  LobbyTrim:     { color: 0x2a2a2c, roughness: .25 },
  LobbyLight:    { color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 1.5 },
  CarsB:         { color: 0x27405e, roughness: .4, metalness: .3 },
  CarsC:         { color: 0xe4e4e0, roughness: .4, metalness: .3 },
  CarsD:         { color: 0x7a1f1f, roughness: .4, metalness: .3 },
  CarGlass:      { color: 0x12181d, roughness: .05, metalness: .2 },
  CarTyre:       { color: 0x141416, roughness: .9 },
  CarTrim:       { color: 0x3a3d41, roughness: .45, metalness: .6 },
  CarLight:      { color: 0xf4f2e6, roughness: .2 },
  CarTail:       { color: 0x8f1414, roughness: .2 },
  Plot:          { color: 0x8da27f, roughness: 1 },
  CompoundWall:  { color: 0xd6cbb7, roughness: 1 },
  Railings:      { color: 0x2a2a2a, roughness: .5, metalness: .5 },
  Trim:          { color: 0xf3f1ec, roughness: .6 },
  Ironwork:      { color: 0x24272a, roughness: .5, metalness: .5 },
  Grills:        { color: 0x1d1f22, roughness: .55, metalness: .5, alphaTest: .35, side: THREE.DoubleSide },
  Signage:       { color: 0xffffff, roughness: .4, metalness: .5, alphaTest: .3, side: THREE.DoubleSide },
  SignLogo:      { color: 0xffffff, roughness: .4, metalness: .5, alphaTest: .3, side: THREE.DoubleSide },
  Columns:       { color: 0xe9e4da, roughness: .8 },
};
const CARD_TEX = { Grills: 'kk_grill', Signage: 'kk_sign', SignLogo: 'kk_logo' };   // alpha cards (UV 0..1)
const CAST = new Set(['ArchWalls', 'Slabs', 'Chajja', 'Parapets', 'TerraceCore', 'LMR', 'OverheadTank', 'CompoundWall', 'Terrace', 'Trim', 'Ironwork', 'Columns', 'Cars', 'CarsB', 'CarsC', 'CarsD', 'CarGlass', 'CarTyre', 'WindowFrames']);
const RECV = new Set(['ArchWalls', 'Slabs', 'Chajja', 'Plot', 'Terrace', 'Plinth', 'Parapets', 'Trim', 'CompoundWall', 'Columns', 'TerraceCore', 'Cars']);
const lerp = (a, b, t) => a + (b - a) * t;

// real: the showroom's look (textured facades, physical sky and sun by clock time, lit surroundings);
// shadows: override the default (on for wide screens only)
export function createProjectStage(el, project, { narrow = false, drag = true, maxDpr = null, real = false, shadows: wantShadows = null, fx = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'stage-canvas';
  el.appendChild(canvas);
  const shadows = wantShadows ?? !narrow;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { canvas.remove(); const err = new Error('WebGL is not available'); err.noWebGL = true; err.cause = e; throw err; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, maxDpr || (narrow ? 1.75 : 1.6)));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const DAY_BG = new THREE.Color(0xd7e3ee), NIGHT_BG = new THREE.Color(0x0e1a2e);
  scene.background = DAY_BG.clone();
  scene.fog = new THREE.Fog(scene.background, 160, 520);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1200);

  const levels = project.levels.map(([k, y, label]) => ({ key: k, y, label }));
  const levelY = Object.fromEntries(levels.map((l) => [l.key, l.y]));
  const center = new THREE.Vector3(...project.center);
  const H = levels[levels.length - 1].y;

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(0xdbe8f5, 0x9a8f7a, 0.6);
  const sun = new THREE.DirectionalLight(0xffe3c2, 2.6);
  const SUN_DIR = new THREE.Vector3(0.55, 0.75, 0.42).normalize();
  sun.position.copy(SUN_DIR).multiplyScalar(140).add(center);
  sun.target.position.copy(center);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(3072, 3072);
  const sr = Math.max(project.bounds.plot.x[1] - project.bounds.plot.x[0], project.bounds.plot.z[1] - project.bounds.plot.z[0]) * 0.75 + H * 0.5;
  Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr, near: 20, far: 360 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  const fill = new THREE.DirectionalLight(0xbfd7ee, 0.45);
  fill.position.set(center.x - 90, 50, center.z - 70);
  const moon = new THREE.DirectionalLight(0x7f9cc8, 0);
  moon.position.set(center.x - 60, 120, center.z + 40);
  // a warm pool of light at the entrance side once the sun is down
  const lamp = new THREE.PointLight(0xffc27a, 0, 60, 1.8);
  lamp.position.set(center.x, 2.5, project.bounds.z[1] + 9);
  scene.add(hemi, sun, sun.target, fill, moon, lamp);

  // ---------- ground ----------
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xbfc5b6, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 72), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.set(center.x, -0.12, center.z);
  ground.receiveShadow = shadows;
  scene.add(ground);
  // a few soft neighbour blocks so the building is not alone on the plane
  const nb = new THREE.Group();
  const nbMat = new THREE.MeshStandardMaterial({ color: 0xcfcbc2, roughness: 1 });
  const px = project.bounds.plot, spanX = px.x[1] - px.x[0], spanZ = px.z[1] - px.z[0];
  const seeds = [[-1.1, 0.2, 0.8, 0.9], [1.15, -0.3, 0.7, 0.8], [0.2, 1.25, 0.9, 0.6], [-0.4, -1.3, 0.8, 0.7], [1.2, 1.1, 0.6, 0.5], [-1.3, -1.0, 0.7, 0.5]];
  seeds.forEach(([fx, fz, w, h], i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(spanX * w * 0.8, H * h, spanZ * 0.55 * (0.5 + (i % 3) * .25)), nbMat);
    m.position.set(center.x + fx * spanX * 1.05, H * h / 2, center.z + fz * spanZ * 1.05);
    m.castShadow = shadows; m.receiveShadow = shadows; nb.add(m);
  });
  scene.add(nb);
  nbMat.transparent = true;

  // night sky: a dome of faint stars that only shows once the lights go down
  const stars = (() => {
    const n = 1100, pos = new Float32Array(n * 3);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, e = Math.asin(0.12 + rnd() * 0.85), r = 520;
      pos.set([center.x + Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, center.z + Math.sin(a) * Math.cos(e) * r], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: 0xdfe8f5, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    const p = new THREE.Points(g, m); p.visible = false; p.frustumCulled = false; scene.add(p);
    return p;
  })();

  let atmo = null;   // created below once setNight exists

  // ---------- building ----------
  const building = new THREE.Group();
  scene.add(building);
  const floors = {};   // level -> { group, meshes, y, base }
  const materials = {}; const glassMats = [];
  // wire: the building as a hidden-line drawing (0..1); context: the neighbour blocks (0..1)
  const state = { focus: null, cut: 0, explode: 0, night: 0, buildingAlpha: 1, unitAlpha: 0, unit: null, finish: 0, wire: 0, context: 1, unitAt: null, inside: 0, flats: 0, flatLevel: null, flatHot: null };
  function getMaterial(cat, level) {
    const def = MAT[cat] || { color: 0xcccccc, roughness: .9 };
    const key = cat === 'Glass' ? `${cat}@${level}` : cat;
    if (!materials[key]) {
      const m = new THREE.MeshStandardMaterial({ flatShading: true, ...def });
      if (cat === 'ArchWalls' && project.wall) m.color.set(project.wall);
      if (cat === 'Glass') { m.userData.night = 0.3 + 0.65 * hash(level); glassMats.push(m); }
      if (cat === 'Water' || cat === 'Glass') m.side = THREE.DoubleSide;
      if (CARD_TEX[cat] && !atmo) { const t = new THREE.TextureLoader().load(texUrl(CARD_TEX[cat]), dirty); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; m.map = t; }
      if (atmo) atmo.dress(m, cat);
      m.userData.baseOpacity = m.opacity;
      materials[key] = m;
    }
    return materials[key];
  }
  function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; }
  function floorFor(level) {
    if (!floors[level]) {
      const group = new THREE.Group(); group.name = level; building.add(group);
      floors[level] = { group, meshes: [], y: levelY[level] ?? 0 };
    }
    return floors[level];
  }
  let cars = null;   // real look, wide screens: modelled cars in the bays of the stilt (lib/cars.js)
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  function addGltf(gltf) {
    const list = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if (o.isMesh) list.push(o); });
    for (const m of list) {
      const match = /^(G|T|F\d\d)_(.+?)(?:\.\d+)?$/.exec(m.name);
      if (!match) continue;
      const [, level, cat] = match;
      if (atmo) atmo.prep(m, cat);
      const mw = m.matrixWorld.clone();
      const f = floorFor(level);
      f.group.add(m); m.matrix.copy(mw); m.matrix.decompose(m.position, m.quaternion, m.scale);
      m.material = getMaterial(cat, level);
      m.userData = { level, cat };
      m.castShadow = shadows && CAST.has(cat) && !(real && cat === 'CarTyre');   // (real look: the tyres sit in the body's own shadow)
      m.receiveShadow = shadows && RECV.has(cat);
      f.meshes.push(m);
    }
    // materials made just now (per-level glazing) take the current light
    if (atmo && atmo.info.hour != null) atmo.setTime(atmo.info.hour, atmo.info.doy); else if (state.night) setNight(state.night);
    applyState(); dirty();
  }
  async function loadOne(name, onProgress) {
    const buf = await fetchModel(name, onProgress);
    const gltf = await new Promise((res, rej) => loader.parse(buf, '', res, rej));
    addGltf(gltf);
  }
  let detailPromise = null;
  let doors = null;   // lib/doors.js: the flats' entrance doors
  // Real look: the flats' doors and the lift landings are some nine hundred small draw calls, all of them indoors.
  // While the building is whole and the eye is outside it they cannot be seen, so they are not drawn (innerOut is
  // the last answer; null asks again after a change of state).
  let liftsWant = false, innerOut = null;
  const innerHid = [], upY = (levels[1]?.y ?? 3) - 0.6;
  const B0 = project.bounds;
  function hideInner(cam) {
    if (!real || (!doors && !lifts)) return;
    const p = cam.position, dx = Math.max(B0.x[0] - p.x, 0, p.x - B0.x[1]), dz = Math.max(B0.z[0] - p.z, 0, p.z - B0.z[1]), dy = Math.max(p.y - (H + 4), 0);
    const whole = state.cut < 0.02 && state.explode < 0.01 && state.buildingAlpha > 0.9 && state.wire < 0.01 && !(state.unitAlpha > 0.01);
    const d = Math.hypot(dx, dz, dy), out = !whole ? 0 : d > 22 ? 2 : d > 2.5 ? 1 : 0;   // 1: outside (no flat doors); 2: well away (no lift landings either)
    if (out === innerOut) return;
    innerOut = out;
    if (doors && whole) doors.group.visible = out === 0;
    // (the ground landing shows through the open stilt from the street, so only the landings upstairs go)
    for (const o of innerHid) o.visible = true;
    innerHid.length = 0;
    if (lifts && out === 2) for (const shaft of lifts.group.children) for (const o of shaft.children) if (o.visible && o.position.y > upY) { o.visible = false; innerHid.push(o); }
  }
  let lifts = null;   // lib/lifts.js: landing doors and cars, where the project has them
  let coreReady = false, gWalk, gStands = {};   // gWalk: the ground-floor walk map (see groundWalk), rebuilt when more of the model arrives
  async function load(onProgress) {
    await loadOne(project.models.core, onProgress); coreReady = true;
    if (!lifts) lifts = createLifts({ scene, building, project, levels: levels.filter((l) => l.key === levels[0].key || !project.flatLevels || project.flatLevels.includes(l.key)), dirty });
    if (!doors && project.entryDoors) doors = createDoors({ scene, building, project, levels: levels.filter((l) => project.flatLevels?.includes(l.key)), flats: project.units.flatMap((u) => (project.finish?.copies || [[1, 1]]).map(([sx, sz]) => ({ type: u.id, sx, sz, key: `${u.id}:${sx},${sz}` }))), dirty });
    await warm();   // still behind the loading screen
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1000));
    idle(() => { detailPromise = detailPromise || loadOne(project.models.detail).then(() => { gWalk = undefined; gJob = null; warmLater(); if (Object.keys(gStands).length) prewalk();
      if (real && !narrow && !cars && project.carSpots && project.cars !== false && floors[order[0]]) { cars = createCars({ parent: floors[order[0]].group, loader, project, shadows, renderer, camera, scene, dirty: () => { applyState(); dirty(); } }); } }).catch(console.error); });   // what the detail model adds stands in the way too
  }

  // ---------- furnished units ----------
  const units = {};   // id -> { group, mats, promise }
  let unpack = Promise.resolve();
  // window shades, the ends of the neighbours' walls and their door leaf: parts of the building that a flat was cut out
  // with (tools/dadamiya/unit_trim.mjs). A flat shown by itself goes without them; its rooms and the whole floor keep them
  const CONTEXT = /^Context_/;
  function loadUnit(id) {
    const u = project.units.find((x) => x.id === id);
    if (!u) return Promise.resolve(null);
    if (!units[id]) {
      const group = new THREE.Group(); group.visible = false; group.position.y = levelY[project.typical] || 0; scene.add(group);
      const rec = { group, mats: [], ready: false, lids: [], rooms: [] };
      // flats that arrive together are unpacked one after another with a breath between: each costs a long frame, and they must not add up
      rec.promise = fetchModel(u.model).then((buf) => (unpack = unpack.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 70))).then(() => new Promise((res, rej) => loader.parse(buf, '', res, rej))))).then((gltf) => {
        gltf.scene.traverse((o) => {
          if (/^(Ceiling|Slab|Lobby(_\d+)?)(\.\d+)?$/.test(o.name) || CONTEXT.test(o.name)) { o.visible = false; rec.lids.push(o); }   // dollhouse view: look in from above, at the flat alone (the lobby stub and the building's own pieces are for views from inside)
          if (!o.isMesh) return;
          o.castShadow = shadows; o.receiveShadow = shadows;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) { if (!m.userData.baseOpacity) { m.userData.baseOpacity = m.opacity; m.userData.baseTransparent = m.transparent; rec.mats.push(m); if (atmo) bakedLight(m);
            if (m.name === 'plaster' && m.normalMap) { m.normalMap = null; m.needsUpdate = true; }
            if (m.name === 'mirror') { m.metalness = 0; m.roughness = 0.08; m.color.set(0xdde5e7); m.envMapIntensity = 0.22; } } }   // as a full mirror it shows the sky and the ground of the outdoor environment map: reads as a porthole, not a mirror   // the plaster relief has panel joints every 0.5 m: painted walls read better plain
        });
        // rooms, from the per-room floor plates (Floor_<id>_<kind>): centre and size in the unit's own frame
        gltf.scene.updateMatrixWorld(true);
        { const bx = new THREE.Box3();
          gltf.scene.traverse((o) => { const mm = /^Floor_([A-Za-z]*\d+)_([a-z]+)/.exec(o.name); if (!mm) return; bx.setFromObject(o); if (bx.isEmpty()) return;
            rec.rooms.push({ key: mm[1], cat: mm[2], c: [(bx.min.x + bx.max.x) / 2, (bx.min.z + bx.max.z) / 2], size: [bx.max.x - bx.min.x, bx.max.z - bx.min.z], ...standPoint(gltf.scene, o, bx, mm[2]) }); }); }
        addFinishCopies(id, gltf.scene);
        group.add(gltf.scene); rec.ready = true; applyState(); dirty(); warmUnit(id, rec);
      }).catch((e) => { scene.remove(group); delete units[id]; throw e; });   // the caller says so and the flat can be asked for again
      rec.promise.catch(() => {});   // a caller that does not wait must not raise an unhandled rejection
      units[id] = rec;
    }
    return units[id].promise;
  }

  // Where to stand in a room: the spot of its floor plate farthest from the walls and the furniture (15 cm
  // grid; furniture counts by the bounding box of each piece), looking at the furniture from there.
  const NOT_IN_THE_WAY = /^(Slab|Ceiling|Lobby|Floor_|ArchWalls|WindowFrames|Glass|Railings|Doors|DoorFrames|Chajja|Context_|Dado_|door_handles|ceil_|elec_|art_|ac_|geyser_|tv_\d|shower_|curtain_)/;
  function standPoint(root, floorObj, fb, cat) {
    if (!root.userData.obst) {
      const b = new THREE.Box3(); root.userData.obst = [];
      const visit = (o) => { if (!o.name || o === root) { o.children.forEach(visit); return; } if (NOT_IN_THE_WAY.test(o.name)) return;
        b.setFromObject(o); if (!b.isEmpty() && b.min.y < 1.3 && b.max.y > 0.14) root.userData.obst.push([b.min.x, b.min.z, b.max.x, b.max.z, o.name]); };
      visit(root);
    }
    const S = 0.15, x0 = fb.min.x, z0 = fb.min.z, nx = Math.max(1, Math.round((fb.max.x - x0) / S)), nz = Math.max(1, Math.round((fb.max.z - z0) / S));
    if (nx * nz > 6000) return {};
    const obst = root.userData.obst.filter((r) => r[2] > x0 && r[0] < fb.max.x && r[3] > z0 && r[1] < fb.max.z);
    const d = new Int16Array(nx * nz), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3(), rc = new THREE.Raycaster();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * S, z = z0 + (j + 0.5) * S;
      if (obst.some((r) => x > r[0] - 0.08 && x < r[2] + 0.08 && z > r[1] - 0.08 && z < r[3] + 0.08)) continue;
      from.set(x, fb.max.y + 1, z); rc.set(from, down);
      if (rc.intersectObject(floorObj, true).length) d[j * nx + i] = 999;
    }
    // chessboard distance to the nearest blocked cell (two sweeps)
    const at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : d[j * nx + i]);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (d[j * nx + i]) d[j * nx + i] = Math.min(d[j * nx + i], 1 + Math.min(at(i - 1, j), at(i, j - 1), at(i - 1, j - 1), at(i + 1, j - 1)));
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) if (d[j * nx + i]) d[j * nx + i] = Math.min(d[j * nx + i], 1 + Math.min(at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i - 1, j + 1)));
    let best = 0, bi = -1, bd = 1e9; const cx = (nx - 1) / 2, cz = (nz - 1) / 2;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const v = Math.min(d[j * nx + i], 5), dc = Math.hypot(i - cx, j - cz); if (v > best || (v === best && v && dc < bd)) { best = v; bi = j * nx + i; bd = dc; } }
    if (bi < 0) return {};
    const sx = x0 + ((bi % nx) + 0.5) * S, sz = z0 + (Math.floor(bi / nx) + 0.5) * S;
    // face the furniture (area-weighted), or the far end of the room when it is bare
    let wx = 0, wz = 0, w = 0;
    for (const r of obst) { const a = (r[2] - r[0]) * (r[3] - r[1]); wx += (r[0] + r[2]) / 2 * a; wz += (r[1] + r[3]) / 2 * a; w += a; }
    let dx = w ? wx / w - sx : 0, dz = w ? wz / w - sz : 0;
    const basin = cat === 'toilet' && obst.find((r) => /^basin/.test(r[4]));      // a toilet is shown by its basin and mirror
    if (basin) { dx = (basin[0] + basin[2]) / 2 - sx; dz = (basin[1] + basin[3]) / 2 - sz; }
    if (Math.hypot(dx, dz) < 0.5) { dx = (fb.min.x + fb.max.x) / 2 - sx; dz = (fb.min.z + fb.max.z) / 2 - sz; }
    if (Math.hypot(dx, dz) < 0.3) { dx = fb.max.x - fb.min.x >= fb.max.z - fb.min.z ? 1 : 0; dz = dx ? 0 : 1; }
    return { stand: [sx, sz], clear: best * S, look: [dx, dz] };
  }

  // The furnished flats carry their room lighting (lamps and sky through the windows, no sun) baked
  // into the glTF occlusion slot on the second UV set. In the real look it is used as a light map, so
  // the rooms keep their soft pools and contact shadows at any hour; the plain look reads it as AO.
  const LIGHT_BAKE = 1.2;
  const baked = new Set();
  let bakeK = 1;
  // by day the sun and sky already fill the opened flat: the baked lamps step back so walls keep tone
  function setBake(el) { const k = el == null ? 1 : 0.5 + 0.5 * Math.min(1, Math.max(0, (6 - el) / 12)); if (Math.abs(k - bakeK) < 0.01) return; bakeK = k; for (const m of baked) m.lightMapIntensity = LIGHT_BAKE * k; }
  function bakedLight(m) {
    const t = m.aoMap; if (!t || !project.unitLight) return;
    if (t.colorSpace !== THREE.SRGBColorSpace) { t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; }
    t.channel = 1; m.lightMap = t; m.lightMapIntensity = LIGHT_BAKE * bakeK; m.aoMap = null; baked.add(m);
    m.envMapIntensity = 0.35; m.needsUpdate = true;
    if (m.name === 'ceiling') underside(m);   // the flats' ceilings: lit by the bake and the sky side of the ambient light
  }

  // ---------- finished floor ----------
  // The typical floor dressed for the finished cut-away: every flat furnished (mirror copies of the
  // furnished unit types when the plan is symmetric about the model axes), the building's own walls
  // cut away where a furnished flat stands, the rest of the floor in finish materials.
  const F = project.finish || {};
  const finishSet = new THREE.Group(); finishSet.visible = false; finishSet.position.y = levelY[project.typical] || 0; scene.add(finishSet);
  const finishMats = [];
  const MAX_CUT = 16;
  const cutRects = Array.from({ length: MAX_CUT }, () => new THREE.Vector4(1e6, 1e6, 1e6, 1e6));
  let nCut = 0;
  for (const u of project.units || []) for (const [sx, sz] of F.copies || []) {
    if (nCut >= MAX_CUT || u.outline) break;
    const xs = u.bounds.x.map((v) => v * sx).sort((a, b) => a - b), zs = u.bounds.z.map((v) => v * sz).sort((a, b) => a - b);
    cutRects[nCut++].set(xs[0] - 0.05, zs[0] - 0.05, xs[1] + 0.05, zs[1] + 0.05);
  }
  const cutU = { value: cutRects };
  // flats that are not rectangles carry their outline instead: drawn into a plan mask (2 cm a pixel,
  // dilated 4 cm so the building's wall faces on the outline go too) that the walls sample
  let cutMask = null;
  const outlined = (project.units || []).filter((u) => u.outline);
  if (outlined.length && F.copies) {
    const px = 50, b = project.bounds, x0 = b.x[0] - 1, z0 = b.z[0] - 1, w = b.x[1] - b.x[0] + 2, h = b.z[1] - b.z[0] + 2;
    const cv = document.createElement('canvas'); cv.width = Math.ceil(w * px); cv.height = Math.ceil(h * px);
    const g = cv.getContext('2d'); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 0.08 * px; g.lineJoin = 'miter';
    for (const u of outlined) for (const [sx, sz] of F.copies) {
      g.beginPath();
      u.outline.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo']((x * sx - x0) * px, (z * sz - z0) * px));
      g.closePath(); g.fill(); g.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = false; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.NearestFilter;
    cutMask = { tex: { value: tex }, box: { value: new THREE.Vector4(x0, z0, 1 / w, 1 / h) } };
  }
  const showContext = (c) => c.traverse((o) => { if (CONTEXT.test(o.name)) o.visible = true; });
  function addFinishCopies(id, src) {
    if (!F.copies) return;
    src.updateMatrixWorld(true);
    const box = new THREE.Box3();
    src.traverse((o) => { if (o.isMesh) { box.setFromObject(o); o.userData.fz = [box.min.z, box.max.z]; } });
    const memo = new Map();
    const own = (m) => {
      if (!memo.has(m)) { const c = m.clone(); c.userData.baseOpacity = m.userData.baseOpacity ?? m.opacity; c.userData.baseTransparent = m.userData.baseTransparent ?? m.transparent; memo.set(m, c); finishMats.push(c); if (baked.has(m)) baked.add(c); }
      return memo.get(m);
    };
    const band = F.dedupe?.[id];   // strip shared with the mirrored neighbour: keep it from one copy only
    for (const [sx, sz] of F.copies) {
      const c = src.clone(true); c.scale.set(sx, 1, sz); showContext(c);
      c.traverse((o) => {
        if (!o.isMesh) return;
        o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material);
        o.castShadow = shadows; o.receiveShadow = shadows;
        if (band && sz < 0 && o.userData.fz && o.userData.fz[0] > -band && o.userData.fz[1] < band) o.visible = false;
        if (CEILING_ITEM.test(o.name) || CEILING_ITEM.test(o.parent?.name || '')) o.visible = false;
      });
      finishSet.add(c);
      // the strip of the flat across the axis: this flat's own strip turned half round about (turn, 0)
      const tx = F.turn?.[id];
      if (band && tx != null && sz > 0) {
        const t = src.clone(true); t.scale.set(-1, 1, -1); t.position.x += 2 * tx; showContext(t);
        t.traverse((o) => {
          if (!o.isMesh) return;
          o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material);
          o.castShadow = shadows; o.receiveShadow = shadows;
          const inBand = o.userData.fz && o.userData.fz[0] > -band && o.userData.fz[1] < band;
          if (!inBand || CEILING_ITEM.test(o.name) || CEILING_ITEM.test(o.parent?.name || '')) o.visible = false;
        });
        const g = new THREE.Group(); g.scale.set(sx, 1, 1); g.add(t); finishSet.add(g);
      }
    }
  }
  // fittings at ceiling height read as clutter in the top-down cut-away
  const CEILING_ITEM = /^(ceil_|elec_|(light|fan|Chandelier|switch|socket|db|bell|exhaust|point)(_|\.|\d|$))/;
  // finish materials for the building's own meshes on the typical floor
  const NO_CUT = new Set(['Slabs', 'Stairs', 'StairLandings', 'Handrails', 'LiftShaft', 'LiftCars', 'Plot', 'Cars']);
  const finishBase = {};
  let floorTex = null;
  function finishMaterial(cat, level) {
    const key = cat === 'Glass' ? `${cat}@${level}` : cat;
    if (!finishBase[key]) {
      const m = materials[key].clone();
      m.userData = { ...materials[key].userData };
      // the real look's shader work (lib/atmosphere.js) is not part of a clone: hand it on
      const kitC = m.userData.kit ? materials[key].onBeforeCompile : null, kitK = m.userData.kit ? materials[key].customProgramCacheKey : null;
      if (kitC) { m.onBeforeCompile = kitC; m.customProgramCacheKey = kitK; }
      if (cat === 'ArchWalls' && F.wall) m.color.set(F.wall);
      if (cat === 'Slabs' && F.floor) {
        if (!floorTex) {
          const tl = new THREE.TextureLoader();
          const t = (n, srgb) => { const x = tl.load(texUrl(`${F.floor}_${n}`), dirty); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; };
          floorTex = { map: t('diff', true), normalMap: t('nor'), roughnessMap: t('rough') };
        }
        Object.assign(m, floorTex, { color: new THREE.Color(0xffffff), roughness: 1 });   // stays flat-shaded: the model has no normals
      }
      if ((nCut || cutMask) && !NO_CUT.has(cat)) {
        m.onBeforeCompile = (sh) => {
          kitC?.(sh);
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvCutW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
          if (cutMask) {
            sh.uniforms.uCutMask = cutMask.tex; sh.uniforms.uCutBox = cutMask.box;
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;\nuniform sampler2D uCutMask;\nuniform vec4 uCutBox;')
              .replace('void main() {', 'void main() {\n  vec2 cutUv = (vCutW.xz - uCutBox.xy) * uCutBox.zw;\n  if (all(greaterThan(cutUv, vec2(0.0))) && all(lessThan(cutUv, vec2(1.0))) && texture2D(uCutMask, cutUv).r > 0.5) discard;');
          } else {
            sh.uniforms.uCut = cutU;
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCutW;\nuniform vec4 uCut[${MAX_CUT}];`)
              .replace('void main() {', `void main() {\n  for (int i = 0; i < ${MAX_CUT}; i++) { vec4 r = uCut[i]; if (vCutW.x > r.x && vCutW.x < r.z && vCutW.z > r.y && vCutW.z < r.w) discard; }`);
          }
        };
        m.customProgramCacheKey = () => (cutMask ? 'finish-cut-mask' : 'finish-cut') + (kitK ? kitK() : '');
      }
      finishBase[key] = m;
    }
    return finishBase[key];
  }
  function prepFinishMesh(m) {
    // floor finishes need texture coordinates: planar from the plan, a repeat per 1.25 m
    if (m.userData.cat !== 'Slabs' || !F.floor || m.geometry.attributes.uv) return;
    const pos = m.geometry.attributes.position, uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { uv[i * 2] = pos.getX(i) * 0.8; uv[i * 2 + 1] = pos.getZ(i) * 0.8; }
    m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  // ---------- the drawing (hidden-line view) ----------
  // Edge lines per mesh, built the first time wire mode is asked for; the meshes themselves are
  // drawn depth-only (and pushed back a little) so the lines behind the walls are hidden, which
  // reads as a drafted elevation rather than a tangle of wireframe.
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1f3d6b, transparent: true, opacity: 0, depthWrite: false });
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const NO_WIRE = new Set(['Cars', 'LiftCars', 'Water']);
  // built one floor per frame so the load does not hitch; meshes that arrive later (the detail
  // model) get their lines on the next pass
  const wireQueue = new Set();
  function wireFor(f) {
    f.lines = f.lines || [];
    for (const m of f.meshes) {
      if (m.userData.line || NO_WIRE.has(m.userData.cat)) continue;
      const ls = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), wireMat);
      ls.position.copy(m.position); ls.quaternion.copy(m.quaternion); ls.scale.copy(m.scale);
      ls.userData.src = m; m.userData.line = ls; f.group.add(ls); f.lines.push(ls);
    }
    return f.lines;
  }

  // ---------- flats as blocks ----------
  // Before a flat is opened, a floor shows its flats as plain coloured blocks (one colour per type),
  // each a copy of a unit outline mirrored about the model axes. Picking one opens that flat furnished.
  const flatG = new THREE.Group(); flatG.visible = false; scene.add(flatG);
  // the blocks are a control, not scenery: after dark (real look) they keep some of their own colour, so the types
  // can still be told apart and matched to the legend
  const FLAT_HOT = new THREE.Color(0xffffff);
  function flatGlow(m, hot) {
    const n = real && !hot ? state.night || 0 : 0;
    m.material.emissive.copy(n > 0 ? m.material.color : FLAT_HOT); m.material.emissiveIntensity = hot ? 0.35 : 0.4 * n;
  }
  if (project.flatLevels) {
    const h = project.floorH - 0.1;
    project.units.forEach((u, i) => {
      const out = u.outline || [[u.bounds.x[0], u.bounds.z[0]], [u.bounds.x[1], u.bounds.z[0]], [u.bounds.x[1], u.bounds.z[1]], [u.bounds.x[0], u.bounds.z[1]]];
      for (const [sx, sz] of F.copies || [[1, 1]]) {
        const geo = new THREE.ExtrudeGeometry(new THREE.Shape(((sz < 0 && u.outlineAcross) || out).map(([x, z]) => new THREE.Vector2(x * sx, z * sz))), { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2);
        const col = new THREE.Color(FLAT_COLORS[i % FLAT_COLORS.length]);
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85, transparent: true, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        m.position.y = h; m.castShadow = false; m.receiveShadow = shadows;
        m.userData.flat = { type: u.id, sx, sz, key: `${u.id}:${sx},${sz}` };
        const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
        m.userData.edge = edge; m.add(edge);
        flatG.add(m);
      }
    });
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pickFlat(cx, cy) {
    if (!flatG.visible) return null;
    const r = el.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(flatG.children, false)[0];
    return hit ? hit.object.userData.flat : null;
  }

  // the walkable floor of a loaded flat (lib/walk.js), built the first time someone steps inside it
  function unitWalk(id) {
    const u = units[id]; if (!u?.ready) return null;
    if (u.walk === undefined) { u.walk = (u.walkJob || unitWalkJob(u)).finish(); u.walkJob = null; }
    return u.walk;
  }
  // walk maps take a tenth of a second or more to work out: each is begun ahead of need and worked on a few
  // milliseconds at a time between frames (lib/walk.js), and only finished in one go if someone steps in first
  function unitWalkJob(u) {
    u.group.updateMatrixWorld(true);
    return (u.walkJob = buildWalkMapIdle(u.group, new THREE.Matrix4().copy(u.group.matrixWorld).invert(), Object.fromEntries([...u.rooms].filter((r) => r.stand).map((r) => [r.key, r.stand]))));
  }
  // the building as a person on foot meets it: whole, closed, nothing cut away or pulled apart
  const plain = () => state.buildingAlpha > 0.99 && state.cut < 0.01 && state.explode < 0.01 && state.wire < 0.01 && !state.unit && state.finish < 0.01;
  let gJob = null; const lvJob = {};
  function groundJob() {
    scene.updateMatrixWorld(true);
    const b = project.bounds.plot || project.bounds, m = project.bounds.plot ? 1 : 9;
    return (gJob = buildWalkMapIdle(scene, new THREE.Matrix4(), gStands, { box: [b.x[0] - m, b.z[0] - m, b.x[1] + m, b.z[1] + m], y0: project.levels[0][1], visibleOnly: true }));
  }
  function levelJob(level, stands) {
    scene.updateMatrixWorld(true);
    const b = project.bounds;
    return (lvJob[level] = buildWalkMapIdle(building, new THREE.Matrix4(), stands, { box: [b.x[0] - 0.5, b.z[0] - 0.5, b.x[1] + 0.5, b.z[1] + 0.5], y0: levelY[level], visibleOnly: true }));
  }
  /** begin the walk map of the ground floor, or of an upper floor, before anyone walks there */
  function prewalk(stands, level) {
    if (!coreReady || !plain()) return;
    if (level && level !== project.levels[0][0]) { if (levelY[level] != null && lvWalk[level] === undefined && !lvJob[level]) levelJob(level, stands || {}); return; }
    if (stands && Object.keys(stands).length) gStands = stands;
    if (gWalk === undefined && !gJob) groundJob();
  }
  // where a person can walk on the ground floor (stilt, driveway), worked out once from everything that stands there
  function groundWalk(stands = {}) {
    if (!coreReady) return null;
    if (Object.keys(stands).length) gStands = stands;
    if (gWalk === undefined) { gWalk = (gJob || groundJob()).finish(); gJob = null; }
    return gWalk;
  }
  // the same for an upper floor of the building model (lift lobby, corridor, the bare rooms of its flats): one map per level
  const lvWalk = {};
  function levelWalk(level, stands = {}) {
    if (!coreReady || levelY[level] == null) return null;
    if (level === project.levels[0][0]) return groundWalk(stands);
    if (lvWalk[level] === undefined) { lvWalk[level] = (lvJob[level] || levelJob(level, stands)).finish(); lvJob[level] = null; }
    return lvWalk[level];
  }
  // the point of the floor at height y under a screen position (null when the eye looks level or up, or the point is far off)
  function floorPoint(cx, cy, y, far = 22) {
    const r = el.getBoundingClientRect();
    pndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    pray.setFromCamera(pndc, camera); const o = pray.ray.origin, d = pray.ray.direction;
    if (d.y > -0.03) return null;
    const t = (y - o.y) / d.y; return t > 0 && t < far ? [o.x + d.x * t, y, o.z + d.z * t] : null;
  }
  // the point of the open flat under a screen position: [x, y, z] in the world, or null (glass is looked through)
  const pray = new THREE.Raycaster(), pndc = new THREE.Vector2(), phits = [];
  function pick(cx, cy) {
    const u = units[state.unit]; if (!u?.ready || !u.group.visible) return null;
    const r = el.getBoundingClientRect();
    pndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    pray.setFromCamera(pndc, camera); pray.near = 0.02; pray.far = 40; phits.length = 0;
    const walk = (o) => {
      if (!o.visible) return;
      if (o.isMesh) { const m = o.material; if (Array.isArray(m) || !m || !(m.userData.baseTransparent || /^(Glass|curtain_)/.test(o.name))) o.raycast(pray, phits); }
      for (const c of o.children) walk(c);
    };
    walk(u.group);
    if (!phits.length) return null;
    phits.sort((a, b) => a.distance - b.distance);
    return phits[0].point.toArray();
  }

  // true when nothing solid stands between the camera and a point (signposts are not shown through walls)
  const sray = new THREE.Raycaster(), sdir = new THREE.Vector3(), shits = [];
  function sight(a, why) {
    sdir.set(a[0], a[1], a[2]).sub(camera.position);
    const d = sdir.length(); if (d < 0.7) return true;
    sray.set(camera.position, sdir.divideScalar(d)); sray.near = 0.05; sray.far = d - 0.35; shits.length = 0;
    const walk = (o) => {
      if (!o.visible || shits.length) return;
      if (o.isMesh) { const m = o.material; if (Array.isArray(m) || !m || !(m.transparent && m.opacity < 0.6)) o.raycast(sray, shits); }
      for (const c of o.children) walk(c);
    };
    walk(scene);
    if (why) { const n = []; for (let x = shits[0]?.object; x && n.length < 5; x = x.parent) n.push(x.name || x.type); return n.join(' < ') || null; }
    return !shits.length;
  }

  // ---------- state ----------
  const EXPLODE_GAP = project.floorH * 1.6;
  const ghost = new THREE.MeshStandardMaterial({ color: 0xa6c8e4, transparent: true, opacity: 0.12, depthWrite: false, roughness: 1, flatShading: true });
  const order = levels.map((l) => l.key);
  function applyState() {
    const { focus, cut, explode, buildingAlpha, wire } = state;
    const fi = focus ? order.indexOf(focus) : -1;
    const drawing = wire > 0.01, solid = buildingAlpha > 0.01;
    liftsWant = buildingAlpha > 0.9 && cut < 0.02 && explode < 0.01 && !drawing; innerOut = null;
    lifts?.setVisible(liftsWant);
    doors?.update({ solid: buildingAlpha > 0.9 && explode < 0.01 && !drawing, cutAbove: (k) => fi >= 0 && cut > 0.02 && order.indexOf(k) > fi });
    const carsOn = !!cars?.ready && project.cars !== false && solid && buildingAlpha > 0.995 && !drawing;
    cars?.setVisible(carsOn);
    for (const [level, f] of Object.entries(floors)) {
      const li = order.indexOf(level);
      f.group.position.y = explode * EXPLODE_GAP * li;
      const above = fi >= 0 && li > fi;
      const finished = state.finish > 0.5 && level === project.typical;
      for (const m of f.meshes) {
        let base = materials[m.userData.cat === 'Glass' ? `Glass@${level}` : m.userData.cat];
        if (finished) { prepFinishMesh(m); base = finishMaterial(m.userData.cat, level); }
        if (above && cut > 0.02) {
          // floors above the focus fade to a ghost as the cut-away deepens, then disappear
          m.material = ghost; m.visible = cut < 0.98 || m.userData.cat === 'Plot';
          ghost.opacity = 0.14 * (1 - cut);
        } else if (!solid && drawing) { m.material = depthOnly; m.visible = true; }   // occluders for the line drawing
        else { m.material = base; m.visible = solid; }
        if (project.cars === false && m.userData.cat.startsWith('Car')) m.visible = false;
        if (m.userData.cat.startsWith('Car')) m.layers.set(carsOn ? 1 : 0);   // undrawn, but still there for the walk maps
        m.castShadow = m.visible && shadows && CAST.has(m.userData.cat) && !(real && m.userData.cat === 'CarTyre') && solid && !(above && cut > 0.02);
      }
      if (drawing && f.meshes.some((m) => !m.userData.line && !NO_WIRE.has(m.userData.cat))) wireQueue.add(f);
      for (const ls of f.lines || []) ls.visible = drawing && ls.userData.src.visible && !(above && cut > 0.02);
    }
    wireMat.opacity = wire * 0.85;
    building.visible = solid || drawing;
    nb.visible = state.context > 0.01; nbMat.opacity = state.context;
    if (atmo) { atmo.setContext(state.context); nb.visible = true; }
    if (atmo) atmo.setInterior(Math.max(state.unitAlpha, state.finish));
    for (const m of nb.children) m.castShadow = shadows && state.context > 0.5;   // shadow maps ignore opacity
    for (const m of [...Object.values(materials), ...Object.values(finishBase)]) {
      const t = m.userData.baseOpacity ?? 1;
      m.transparent = buildingAlpha < 0.995 || t < 1;
      m.opacity = t * buildingAlpha;
      m.depthWrite = buildingAlpha > 0.5 && (!(t < 1) || !!m.userData.solid);   // solid: glazing the real look draws as a closed pane
    }
    for (const [id, u] of Object.entries(units)) {
      const show = state.unit === id && state.unitAlpha > 0.01;
      u.group.visible = show && u.ready;
      // a flat type stands in for any of its copies: mirrored about the model axes, on any floor
      const at = (state.unit === id && state.unitAt) || null;
      u.group.scale.set(at?.sx || 1, 1, at?.sz || 1);
      u.group.position.y = levelY[at?.level || project.typical] || 0;
      for (const o of u.lids) o.visible = state.unit === id && state.inside > 0.5;   // the ceiling goes back on for views from inside a room
      for (const m of u.mats) {
        const t = m.userData.baseOpacity ?? 1;
        m.transparent = state.unitAlpha < 0.995 || m.userData.baseTransparent;
        m.opacity = t * state.unitAlpha; m.depthWrite = state.unitAlpha > 0.5 && !m.userData.baseTransparent;
      }
    }
    flatG.visible = state.flats > 0.01;
    flatG.position.y = (levelY[state.flatLevel || project.typical] || 0) + explode * EXPLODE_GAP * Math.max(0, order.indexOf(state.flatLevel || project.typical));
    for (const m of flatG.children) {
      const hot = state.flatHot === m.userData.flat.key;
      m.material.opacity = 0.94 * state.flats; flatGlow(m, hot);
      m.userData.edge.material.opacity = state.flats;
    }
    finishSet.visible = state.finish > 0.01;
    for (const m of finishMats) {
      const t = m.userData.baseOpacity ?? 1;
      m.transparent = state.finish < 0.995 || m.userData.baseTransparent;
      m.opacity = t * state.finish; m.depthWrite = state.finish > 0.5 && !m.userData.baseTransparent;
    }
    renderer.shadowMap.needsUpdate = true;
  }
  // Every material has more than one compiled form: solid or see-through (while it fades), and the cut-away,
  // flat-picker and finished-floor states bring in materials of their own. Compiled on first sight, each
  // costs a frame of a tenth of a second or more just as a transition starts. So each state is put on once
  // out of sight, its programs are handed to the driver (which compiles them off the main thread), and the
  // promise settles when all are ready.
  const warmRT = new THREE.WebGLRenderTarget(1, 1);
  const toTarget = () => (atmo && !atmo.fxDirect ? warmRT : null);   // with post effects on, the scene is drawn into a buffer: another form again
  // the shadow pass has programs of its own, and geometry is only handed to the graphics card when it is drawn:
  // one real frame of the state, into a buffer of a single pixel
  function warmDraw() {
    const rt0 = renderer.getRenderTarget();
    renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(warmRT); renderer.render(scene, camera); renderer.setRenderTarget(rt0);
    renderer.shadowMap.needsUpdate = true;
  }
  const WARM = [{ buildingAlpha: 0.5 }, { focus: project.typical, cut: 0.5, flats: 1 }, { focus: project.typical, cut: 1, flats: 1 }, { focus: project.typical, cut: 1, finish: 0.5 }, { focus: project.typical, cut: 1, finish: 1 }];
  async function warm() {
    if (!alive || !coreReady || !renderer.compileAsync) return;
    const keep = { ...state }, rt = toTarget(); let back = keep;
    try {
      const sts = WARM;
      for (const st of sts) {
        Object.assign(state, keep, st); applyState();
        renderer.setRenderTarget(rt); renderer.compile(scene, camera); renderer.setRenderTarget(null);
      }
      Object.assign(state, keep); applyState();
      renderer.setRenderTarget(rt); const done = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null);
      await done;
      if (!alive) return;
      const now = back = { ...state };   // the view may have been set (a deep link) while the programs were compiling: that is what is put back
      for (const st of sts) { Object.assign(state, now, st); applyState(); warmDraw(); }   // the programs are ready by now: these frames are cheap
      Object.assign(state, now); applyState();
    } catch (e) { Object.assign(state, back); applyState(); renderer.setRenderTarget(null); }
    dirty();
  }
  const warmQ = []; let pumping = false;
  const pump = () => { const job = warmQ.shift(); if (!job || !alive) { pumping = false; warmQ.length = 0; return; } try { job(); } catch (e) { renderer.setRenderTarget(null); } setTimeout(pump, 36); };
  // a state put on for one job and taken off again before anything is shown
  const inState = (st, fn) => { const keep = { ...state }; Object.assign(state, st); applyState(); try { fn(); } finally { renderer.setRenderTarget(null); Object.assign(state, keep); applyState(); } };
  // the same for what arrives after the first view is up (the detail model): a state at a time, between frames
  function warmLater() {
    if (!alive || !renderer.compileAsync) return;
    for (const draw of [false, true]) for (const st of WARM) warmQ.push(() => inState(st, () => { if (draw) warmDraw(); else { renderer.setRenderTarget(toTarget()); renderer.compile(scene, camera); } }));
    if (!pumping) { pumping = true; setTimeout(pump, 60); }
  }
  // A furnished flat, as soon as it has arrived, is made ready in small jobs between frames, so that opening it
  // costs no long frame: its programs for each state it is seen in, its textures one at a time, its geometry a
  // few meshes at a time (drawn once into the one-pixel buffer, nothing else of the building with them), and its
  // walk map (lib/walk.js). All flats share one queue; whatever is not done when a flat is opened is done then.
  function warmUnit(id, rec) {
    if (!alive || !renderer.compileAsync) return;
    const f = project.typical, alone = { unit: id, unitAlpha: 1, buildingAlpha: 0, focus: f, cut: 1, inside: 1 };
    // fading in over the cut-away, on its own, from inside, and behind its door in the whole building
    for (const st of [{ unit: id, unitAlpha: 0.5, buildingAlpha: 0.5, focus: f, cut: 1 }, { unit: id, unitAlpha: 1, buildingAlpha: 0, focus: f, cut: 1 }, alone, { unit: id, unitAlpha: 1, buildingAlpha: 1, inside: 1 }])
      warmQ.push(() => inState(st, () => { renderer.setRenderTarget(toTarget()); renderer.compile(rec.group, camera, scene); }));
    const tex = new Set();
    for (const m of rec.mats) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'lightMap', 'alphaMap']) if (m[k]?.image) tex.add(m[k]);
    for (const t of tex) warmQ.push(() => renderer.initTexture(t));
    const meshes = []; rec.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (let i = 0; i < meshes.length; i += 24) warmQ.push(() => inState(alone, () => {
      const was = meshes.map((m) => [m.visible, m.frustumCulled]);
      meshes.forEach((m, k) => { m.visible = k >= i && k < i + 24; m.frustumCulled = false; });
      try { warmDraw(); } finally { meshes.forEach((m, k) => { [m.visible, m.frustumCulled] = was[k]; }); }
    }));
    if (!pumping) { pumping = true; setTimeout(pump, 60); }
    if (rec.walk === undefined && !rec.walkJob) unitWalkJob(rec);
  }
  function setNight(t) {
    hemi.intensity = lerp(0.6, 0.16, t);
    sun.intensity = lerp(2.6, 0.08, t);
    fill.intensity = lerp(0.45, 0.2, t);
    moon.intensity = lerp(0, 0.5, t);
    lamp.intensity = lerp(0, 40, t);
    scene.environmentIntensity = lerp(0.5, 0.12, t);
    renderer.toneMappingExposure = lerp(1.0, 0.85, t);
    if (scene.background) { scene.background.copy(DAY_BG).lerp(NIGHT_BG, t); scene.fog.color.copy(scene.background); }   // the real look's sky sets its own fog
    groundMat.color.setHex(0xbfc5b6).lerp(new THREE.Color(0x1b2638), t);
    nbMat.color.setHex(0xcfcbc2).lerp(new THREE.Color(0x2a3650), t);
    nbMat.emissive.setHex(0x000000).lerp(new THREE.Color(0x0a1220), t);   // neighbours stay silhouettes against the sky
    stars.visible = t > 0.01; stars.material.opacity = Math.max(0, (t - 0.35) / 0.65) * 0.9;
    for (const m of glassMats) { m.emissiveIntensity = t * m.userData.night * 3.2; m.opacity = lerp(m.userData.baseOpacity ?? .8, .95, t); }
    el.classList.toggle('night-stage', t > 0.5);
  }

  if (real) atmo = createAtmosphere({ onFx: () => resize(), scene, renderer, camera, el, fx, sun, hemi, fill, moon, lamp, ground, groundMat, nb, stars, center, H, project, shadows, narrow, dirty: () => dirty(), setNightBase: setNight });

  // ---------- camera ----------
  const camPos = new THREE.Vector3(center.x + 60, 30, center.z + 90), look = center.clone();
  function setCamera(pos, target, fov) {
    camPos.set(pos[0], pos[1], pos[2]); look.set(target[0], target[1], target[2]);
    if (fov && Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    // standing in a room the eye can be a hand's width from a wall: pull the near plane in so the wall is not cut open
    const near = camPos.distanceTo(look) < 0.5 ? 0.03 : 0.1;
    if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
    dirty();
  }
  let yaw = 0, pitch = 0;   // drag offset
  let zoom = 1;              // dolly towards the look point (1 = the tour's framing)
  let shift = 0, shiftTo = 0; // horizontal frame shift (px) so the subject centres in the part of the stage not under the panel
  let split = null;          // fraction of the canvas width: CAD linework left of it, finished render right
  const listeners = new Set();
  let dirtyFlag = true, alive = true;
  const dirty = () => { dirtyFlag = true; };
  function resize() {
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    if (atmo) {
      // real look: the cost of a frame goes with its pixels, so the pixel ratio is held to a budget of pixels for the
      // effects tier (a dense laptop screen would otherwise draw three times what a plain one does); never below
      // one pixel per CSS pixel
      const dpr = devicePixelRatio || 1, cap = Math.min(dpr, maxDpr || (narrow ? 1.75 : 1.6)), t = atmo.fx;
      const pr = Math.max(Math.min(cap, Math.sqrt((t === 'high' || t === 'mid' ? 2.8e6 : 1.6e6) / (w * h))), Math.min(cap, 1));
      if (Math.abs(pr - renderer.getPixelRatio()) > 0.01) renderer.setPixelRatio(pr);
    }
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); atmo?.resize(w, h); dirty();
  }
  resize();
  const ro = new ResizeObserver(resize); ro.observe(el);
  function frame() {
    if (!alive) return;
    requestAnimationFrame(frame);
    if (wireQueue.size) { const f = wireQueue.values().next().value; wireQueue.delete(f); wireFor(f); applyState(); dirtyFlag = true; }
    if (!dirtyFlag) return;
    dirtyFlag = false;
    draw();
    for (const fn of listeners) fn();
  }
  function draw() {
    // drag to look around: rotate the camera about the look point
    const off = camPos.clone().sub(look);
    const r = Math.hypot(off.x, off.z), a = Math.atan2(off.z, off.x) + yaw;
    const p = new THREE.Vector3(look.x + Math.cos(a) * r, off.y + look.y + pitch * r * 0.25, look.z + Math.sin(a) * r);
    p.sub(look).divideScalar(zoom).add(look);
    camera.position.copy(p); camera.lookAt(look);
    hideInner(camera);
    if (atmo && atmo.update(camera, look)) dirtyFlag = true;   // neighbours still fading out of the line of sight
    atmo?.fitShadow?.(camera, look);   // the sun's shadow map follows what is in view (it is redrawn only when the view has moved on)
    const cw = el.clientWidth, ch = el.clientHeight;
    if (Math.abs(shift) > 0.5) camera.setViewOffset(cw, ch, -shift, 0, cw, ch); else if (camera.view?.enabled) camera.clearViewOffset();
    if (split == null) { if (atmo) atmo.render(); else renderer.render(scene, camera); return; }
    const w = el.clientWidth, h = el.clientHeight, sx = Math.round(w * split);
    renderer.setScissorTest(true);
    renderer.setScissor(sx, 0, w - sx, h); renderer.render(scene, camera);   // finished first: it also refreshes the shadow map
    renderer.setScissor(0, 0, sx, h); renderCad();
    renderer.setScissorTest(false);
  }

  // ---------- CAD linework (the "before" of the before/after slider) ----------
  const CAD_BG = new THREE.Color(0x10294a);
  const cadFill = new THREE.MeshBasicMaterial({ color: 0x1a3a63, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const cadLine = new THREE.LineBasicMaterial({ color: 0xd9e8ff });
  const cadScene = new THREE.Scene();
  const cadEdges = {};   // level -> group of edge lines following that floor
  function edgesFor(level) {
    if (cadEdges[level] !== undefined) return cadEdges[level];
    const f = floors[level]; if (!f) return null;
    const g = new THREE.Group();
    for (const m of f.meshes) {
      if (m.userData.cat === 'Plot') continue;
      const ls = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), cadLine);
      ls.position.copy(m.position); ls.quaternion.copy(m.quaternion); ls.scale.copy(m.scale);
      g.add(ls);
    }
    cadScene.add(g); cadEdges[level] = g;
    return g;
  }
  function renderCad() {
    const bg = scene.background, fog = scene.fog, hidden = [finishSet, ground, nb, stars, ...Object.values(units).map((u) => u.group)];
    const vis = hidden.map((o) => o.visible);
    scene.background = CAD_BG; scene.fog = null; scene.overrideMaterial = cadFill; hidden.forEach((o) => { o.visible = false; });
    renderer.render(scene, camera);
    scene.background = bg; scene.fog = fog; scene.overrideMaterial = null; hidden.forEach((o, i) => { o.visible = vis[i]; });
    const level = state.focus || project.typical;
    for (const [k, g] of Object.entries(cadEdges)) if (g) g.visible = k === level;
    const g = edgesFor(level);
    if (g) {
      g.position.y = floors[level].group.position.y;
      const ac = renderer.autoClear; renderer.autoClear = false;
      renderer.render(cadScene, camera);
      renderer.autoClear = ac;
    }
  }
  requestAnimationFrame(frame);

  // drag: temporary look-around that eases back when released
  let dragging = false, lx = 0, ly = 0;
  const onDown = (e) => { dragging = true; lx = e.clientX; ly = e.clientY; el.classList.add('dragging'); };
  const onMove = (e) => { if (!dragging) return; yaw += (e.clientX - lx) * 0.004; pitch += (e.clientY - ly) * 0.002; pitch = Math.max(-0.8, Math.min(0.8, pitch)); lx = e.clientX; ly = e.clientY; dirty(); };
  const onUp = () => { dragging = false; el.classList.remove('dragging'); };
  // drag: false leaves the pointer to the caller (the showroom runs its own persistent orbit)
  if (drag) { el.addEventListener('pointerdown', onDown); window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); }
  let relax = setInterval(() => {
    if (!dragging && (Math.abs(yaw) > 1e-3 || Math.abs(pitch) > 1e-3)) { yaw *= 0.9; pitch *= 0.9; dirty(); }
    if (Math.abs(shift - shiftTo) > 0.5) { shift += (shiftTo - shift) * 0.15; dirty(); } else if (shift !== shiftTo) { shift = shiftTo; dirty(); }
  }, 32);

  return {
    scene, camera, renderer, state, levels, levelY, center, H, floors,
    get lifts() { return lifts; },
    get doors() { return doors; },
    doorUnder(cx, cy, level, key) { return !!doors?.under(camera, el, cx, cy, level, key); },
    load, loadUnit, setCamera, dirty, pickFlat, sight, unitWalk, pick, groundWalk, levelWalk, floorPoint, prewalk, warm,
    /** rooms of a loaded unit, from its floor plates: [{ key, cat, c: [x, z], size: [w, d] }] in the unit's frame */
    unitRooms(id) { return units[id]?.rooms || []; },
    /** dolly factor towards the look point (1 = tour framing) */
    setZoom(k) { zoom = Math.max(0.6, Math.min(3, k)); dirty(); return zoom; },
    get zoom() { return zoom; },
    /** ease the framing sideways by px (positive = right) */
    setShift(px) { shiftTo = px; },
    /** before/after slider: null for the normal render, else 0..1 of the canvas width */
    setSplit(f) { split = f == null ? null : Math.max(0, Math.min(1, f)); dirty(); },
    /** called after every rendered frame (for screen-space callouts) */
    onFrame(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** PNG of the current view at a higher pixel ratio, cropped to a CSS-pixel rect of the stage */
    capture({ scale = 2, crop = null } = {}) {
      const pr = renderer.getPixelRatio(), w = el.clientWidth, h = el.clientHeight;
      renderer.setPixelRatio(scale); renderer.setSize(w, h, false);
      draw();
      const c = crop || { x: 0, y: 0, w, h };
      const out = document.createElement('canvas'); out.width = Math.round(c.w * scale); out.height = Math.round(c.h * scale);
      out.getContext('2d').drawImage(canvas, c.x * scale, c.y * scale, c.w * scale, c.h * scale, 0, 0, out.width, out.height);
      renderer.setPixelRatio(pr); renderer.setSize(w, h, false); dirty();
      return new Promise((res) => out.toBlob(res, 'image/png'));
    },
    set(partial) { Object.assign(state, partial); applyState(); dirty(); },
    setNight(t) { state.night = t; setNight(t); dirty(); },
    /** real look only: sun, sky and surroundings for local clock hours on a day of the year */
    setTime(hour, doy) { if (!atmo) return null; const i = atmo.setTime(hour, doy); state.night = i.night; setBake(i.el); for (const m of flatG.children) flatGlow(m, state.flatHot === m.userData.flat.key); return i; },
    /** real look only: image-effects tier ('off' | 'low' | 'mid' | 'high') */
    setFx(t) { atmo?.setFx(t); }, get fx() { return atmo?.fx || 'off'; },
    /** real look only: outline one storey on the exterior (y0..y1 in metres), null to clear */
    highlightLevel(y0, y1, color) { atmo?.highlightLevel(y0, y1, color); },
    /** world -> screen position (px) for callouts */
    project(v) { const p = new THREE.Vector3(...v).project(camera); return [(p.x + 1) / 2 * el.clientWidth, (1 - p.y) / 2 * el.clientHeight, p.z < 1]; },
    dispose() {
      alive = false; clearInterval(relax); ro.disconnect();
      el.removeEventListener('pointerdown', onDown); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
      scene.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); });
      Object.values(materials).forEach((m) => m.dispose()); Object.values(finishBase).forEach((m) => m.dispose()); finishMats.forEach((m) => m.dispose());
      cadScene.traverse((o) => { if (o.isLineSegments) o.geometry.dispose(); });
      cars?.dispose();
      atmo?.dispose();
      ghost.dispose(); wireMat.dispose(); depthOnly.dispose(); stars.geometry.dispose(); stars.material.dispose(); renderer.dispose(); canvas.remove(); listeners.clear();
    },
  };
}
