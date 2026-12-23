// Realistic look for the showroom stage: textured facade materials, a physical sky with the sun at
// its true position for a clock time and date (Mumbai), sun shadows, sky-lit reflections, and a
// neighbourhood that lights up after dark (street lamps with light pools on the ground, lit windows
// in the neighbouring blocks, the stilt lit from inside). Installed by createProjectStage when it
// is created with { real: true }; the guided tour keeps the plain look.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { createPost } from './postfx.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { texUrl } from './assetV.js';
import { createWorld } from './world.js';

const LAT = 19.07, LON = 72.88, TZ = 5.5;   // Mumbai suburbs, IST
const D2R = Math.PI / 180;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- shader groundwork for the real look's light (every material, so it is done on three's own chunks) ----------
// Both changes sit behind a switch only the real look throws, so the plain look compiles the code it always did:
// 1. Haze. A scene whose fog is a FogExp2 gets aerial perspective in place of three's exp2 fog: density falls off
//    with height, starts HAZE_START metres from the eye (nothing at showroom distances or indoors), and its colour
//    leans to uHazeCol toward the sun and stays fogColor away from it. The sky shader ends in the same colours at
//    the horizon, so distance dissolves into the sky. The extra uniforms live in ShaderLib as typed arrays, which
//    three shares by reference between materials (it clones Vector/Color uniforms): one write reaches them all.
//    A ShaderMaterial with fog: true that does not carry them gets plain distance haze in fogColor.
// 2. Two shadow maps for one sun. When exactly two directional lights cast shadows, the second is the wide map of
//    the first: light 0 reads its own map (fitted to the view) where it reaches and the wide one beyond.
const HAZE_START = 30;
const HAZE = (() => {
  const SL = THREE.ShaderLib, SC = THREE.ShaderChunk;
  if (!SL.standard.uniforms.uHazeSun) {
    const sun = new Float32Array(4), col = new Float32Array(4);   // sun: xyz world direction to the sun, w strength; col: rgb toward the sun, a 1 / scale height
    for (const k in SL) if (SL[k].uniforms?.fogColor) { SL[k].uniforms.uHazeSun = { value: sun }; SL[k].uniforms.uHazeCol = { value: col }; }
    SC.fog_pars_vertex = SC.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n#ifdef FOG_EXP2\n\tvarying vec3 vHazeRay;\n#endif');
    SC.fog_vertex = SC.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n#ifdef FOG_EXP2\n\tvHazeRay = mvPosition.xyz * mat3( viewMatrix );\n#endif');
    SC.fog_pars_fragment = SC.fog_pars_fragment.replace('uniform float fogDensity;', 'uniform float fogDensity;\n\t\tuniform vec4 uHazeSun;\n\t\tuniform vec4 uHazeCol;\n\t\tvarying vec3 vHazeRay;');
    SC.fog_fragment = SC.fog_fragment.replace('float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );', `float hzL = length( vHazeRay );
		vec3 hzD = vHazeRay / max( hzL, 1e-4 );
		float hzT = max( hzL - ${HAZE_START.toFixed(1)}, 0.0 );
		float hzA = clamp( hzD.y * hzL * uHazeCol.a, -12.0, 12.0 );
		float hzF = abs( hzA ) < 1e-3 ? 1.0 : ( 1.0 - exp( - hzA ) ) / hzA;
		float hzTau = fogDensity * exp( - max( cameraPosition.y, 0.0 ) * uHazeCol.a ) * hzF * hzT + fogDensity * fogDensity * 3.2 * hzT * hzT;
		float fogFactor = 1.0 - exp( - hzTau );
		vec3 hzC = mix( fogColor, uHazeCol.rgb, pow( max( dot( hzD, uHazeSun.xyz ), 0.0 ), 4.0 ) * uHazeSun.w );`)
      .replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', '#ifdef FOG_EXP2\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, hzC, fogFactor );\n\t#else\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );\n\t#endif');
    const one = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
    if (!SC.lights_fragment_begin.includes(one)) console.warn('atmosphere: three changed its directional shadow lookup; the view-fitted shadow map is off');
    SC.lights_fragment_begin = SC.lights_fragment_begin.replace(one, `#if ( NUM_DIR_LIGHT_SHADOWS == 2 ) && ( UNROLLED_LOOP_INDEX == 0 )
		if ( directLight.visible && receiveShadow ) {
			vec3 csNear = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
			vec2 csEdge = abs( csNear.xy - 0.5 ) * 2.0;
			float csIn = 1.0 - smoothstep( 0.88, 0.98, max( csEdge.x, csEdge.y ) );
			float csS = 1.0;
			// light that grazes a surface needs more depth bias, by the slope (a roof or a ledge top in a low sun speckled without it)
			float csD = saturate( dot( geometryNormal, directLight.direction ) );
			float csT = min( sqrt( 1.0 - csD * csD ) / max( csD, 0.03 ), 10.0 ) * 0.83;
			vec4 csC0 = vDirectionalShadowCoord[ 0 ]; csC0.z += directionalLightShadows[ 0 ].shadowBias * csT * csC0.w;
			vec4 csC1 = vDirectionalShadowCoord[ 1 ]; csC1.z += directionalLightShadows[ 1 ].shadowBias * csT * csC1.w;
			if ( csIn > 0.0 ) csS = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, csC0 );
			if ( csIn < 1.0 ) csS = mix( getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, csC1 ), csS, csIn );
			directLight.color *= csS;
		}
		#elif ( NUM_DIR_LIGHT_SHADOWS == 2 ) && ( UNROLLED_LOOP_INDEX == 1 )
		// the wide map belongs to light 0
		#else
		${one}
		#endif`);
  }
  return { sun: SL.standard.uniforms.uHazeSun.value, col: SL.standard.uniforms.uHazeCol.value };
})();

/** Sun elevation / azimuth (degrees, azimuth clockwise from north) for local clock hours on a day of the year */
export function sunPosition(hour, doy, lat = LAT, lon = LON, tz = TZ) {
  const B = (2 * Math.PI * (doy - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);   // minutes
  const decl = 23.45 * Math.sin((2 * Math.PI * (284 + doy)) / 365) * D2R;
  const lst = hour + (4 * (lon - 15 * tz) + eot) / 60;
  const hra = 15 * (lst - 12) * D2R, phi = lat * D2R;
  const sinEl = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(hra);
  const el = Math.asin(Math.max(-1, Math.min(1, sinEl)));
  let az = Math.acos(Math.max(-1, Math.min(1, (Math.sin(decl) * Math.cos(phi) - Math.cos(decl) * Math.sin(phi) * Math.cos(hra)) / Math.max(1e-6, Math.cos(el)))));
  if (hra > 0) az = 2 * Math.PI - az;
  return { el: el / D2R, az: az / D2R };
}
/** Clock hours of sunrise and sunset (sun centre at -0.83 deg) for a day of the year */
export function sunTimes(doy) {
  const find = (a, b) => { for (let i = 0; i < 40; i++) { const m = (a + b) / 2; (sunPosition(m, doy).el > -0.83) === (sunPosition(a, doy).el > -0.83) ? (a = m) : (b = m); } return (a + b) / 2; };
  return { rise: find(3, 12.5), set: find(12.5, 21) };
}
export const dayOfYear = (d = new Date()) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);

// facade finishes: texture set, metres per repeat, and how the texture is tinted
// Painted surfaces carry no image texture (box-projected plaster showed seams and blotches): they are
// a flat paint colour with a faint world-space mottle added in the shader. Only paving and wood
// keep texture sets.
const PAINT = {
  ArchWalls: { rough: 0.82 }, CompoundWall: { rough: 0.85 },
  Chajja: { color: 0xf6f3ec, rough: 0.7 }, Parapets: { color: 0xf6f3ec, rough: 0.7 }, Trim: { color: 0xf6f3ec, rough: 0.65 },
  TerraceCore: { color: 0xf1ede4, rough: 0.8 }, LMR: { color: 0xf1ede4, rough: 0.8 },
  Slabs: { color: 0xf1ede4, rough: 0.8 }, Plinth: { color: 0xb9b2a6, rough: 0.9 }, OverheadTank: { color: 0xdfe2e6, rough: 0.75 },
  Columns: { color: 0xf1ede4, rough: 0.8 },
  // finished ground-floor rooms (proposed schedule: tile cladding to 1.2 m, emulsion above)
  LobbyClad: { color: 0xcfc5b2, rough: 0.35 }, LobbyPaint: { color: 0xf1ede4, rough: 0.85 }, LobbyCeil: { color: 0xf6f4ee, rough: 0.9 },
};
const NO_AO = new Set(['Glass', 'Grills', 'Signage', 'SignLogo', 'Water']);
const TEX_CAT = {
  Terrace: { tex: 'square_concrete_pavers', size: 1.2, color: 0xd9d2c6 },
  Plot: { tex: 'square_concrete_pavers', size: 1.6, color: 0xe0d6c8 },
  Doors: { tex: 'oak_veneer_01', size: 1.2 },
  LobbyFloor: { tile: 0.6, size: 0.6, color: 0xd6cbb9 },   // 600 mm vitrified tile, drawn here: one tile per repeat
};
const AVG = { plastered_wall_02: [186, 178, 163], white_stucco: [215, 211, 208], square_concrete_pavers: [124, 103, 82], oak_veneer_01: [161, 126, 87] };

/** planar texture coordinates per triangle, projected on the dominant axis (metres / size) */
function boxUV(mesh, size) {
  let g = mesh.geometry;
  if (g.attributes.uv && g.userData.boxUV) return;
  if (g.index) g = g.toNonIndexed();
  const pos = g.attributes.position, uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const k = 1 / size;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let j = 0; j < 3; j++) {
      const p = j === 0 ? a : j === 1 ? b : c;
      const [u, v] = ay >= ax && ay >= az ? [p.x, p.z] : ax >= az ? [p.z, p.y] : [p.x, p.y];
      uv[(i + j) * 2] = u * k; uv[(i + j) * 2 + 1] = v * k;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.userData.boxUV = true;
  mesh.geometry = g;
}

function canvasTex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

// A surface that faces down indoors (a ceiling) must not take the hemisphere light's ground colour or the outdoor
// environment's ground: both are the earth outside, and they turned white ceilings tan. Such a material takes the
// sky side of the hemisphere light whatever its normal, and no environment light.
const UNDER = THREE.ShaderChunk.lights_fragment_begin.replace('getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal )', 'getHemisphereLightIrradiance( hemisphereLights[ i ], hemisphereLights[ i ].direction )');
// The stilt lobby's ceiling has no baked light (the flats' ceilings do), and the sky light alone leaves a white ceiling
// mid grey by day and near black at night, under fittings that are always on. This is the light of those fittings on it.
const LOBBY_CEIL_GLOW = 0.5;
export function underside(m) {
  if (m.userData.underside) return; m.userData.underside = true;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) { prev?.call(this, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', UNDER); };
  m.customProgramCacheKey = function () { return (key ? key.call(this) : '') + '|underside'; };
  m.envMapIntensity = 0; m.needsUpdate = true;
}

export function createAtmosphere(ctx) {
  const { scene, renderer, camera, el, sun, hemi, fill, moon, lamp, ground, groundMat, nb, stars, center, H, project, shadows, dirty, setNightBase } = ctx;
  renderer.toneMapping = THREE.NeutralToneMapping;   // keeps paint colours truer than ACES
  const narrow = ctx.narrow;
  const north = project.north || 0;   // radians: drawing north is model -Z unless a project says otherwise
  const tl = new THREE.TextureLoader();
  const texCache = {};
  const tex = (name, kind) => {
    const key = `${name}_${kind}`;
    if (!texCache[key]) {
      const t = tl.load(texUrl(key), dirty);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace;
      texCache[key] = t;
    }
    return texCache[key];
  };

  // ---------- facade materials ----------
  const mottle = (m, amount) => {
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaintW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvPaintW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vPaintW;
float pHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pHash(i), pHash(i + vec3(1,0,0)), f.x), mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x), mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  float pm = pNoise(vPaintW * 0.35) * 0.6 + pNoise(vPaintW * 1.7) * 0.3 + pNoise(vPaintW * 9.0) * 0.1;
  diffuseColor.rgb *= 1.0 + (pm - 0.5) * ${amount.toFixed(3)};`);
    };
    m.customProgramCacheKey = () => 'paint' + amount;
  };
  const one = (name, opts = {}) => {
    if (!texCache[name]) { const t = tl.load(texUrl(name), dirty); t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8; if (opts.flipY === false) t.flipY = false; texCache[name] = t; }
    return texCache[name];
  };
  const catInfo = {};   // category -> { ao: every mesh so far has a second UV set, normals: real normals }

  // ---------- surface kit: what paint, paving, tile, glass and car paint add to three's standard material ----------
  // One patch per material, put together from parts (albedo, roughness, normal, emitted light, after the lights), all
  // in world space so nothing needs texture coordinates and nothing shows a seam. Uniforms are shared objects.
  const glassNight = { value: 0 };
  const lv = (project.levels || []).map((l) => (Array.isArray(l) ? { key: l[0], y: l[1] } : l));
  const flH = project.floorH || 0, firstY = lv.length > 1 ? lv[1].y : 0, groundY = lv[0]?.y ?? 0;
  const KIT_TEX = !narrow;                             // phones: no detail texture, no interior behind the glass
  const SU = {
    uGlassNight: glassNight,
    uPlNor: { value: KIT_TEX ? tex('white_stucco', 'nor') : null },
    uLv: { value: new THREE.Vector4(firstY, flH || 1e4, H, groundY) },   // first upper floor, storey height, top, ground
    uBand: { value: new THREE.Vector4(-9, -9, -9, -9) },                  // heights above a floor of the undersides rain runs off
    uSite: { value: new THREE.Vector4(project.bounds.x[0], project.bounds.z[0], project.bounds.x[1], project.bounds.z[1]) },
    uLobbyL: { value: Array.from({ length: 16 }, () => new THREE.Vector3(0, -99, 0)) },   // ceiling fittings of the stilt lobby
    uStilt: { value: new THREE.Color(0, 0, 0) },                          // the stilt's ceiling fittings after dark (set with the time of day)
    uLit: { value: 0 }, uLamp: { value: null }, uLampF: { value: new THREE.Vector3(0, 0, 0) }, uLampCol: { value: new THREE.Color(0, 0, 0) },   // the street lamps' map (lib/world.js), put in below
  };
  const KIT_F = `
varying vec3 vPaintW; varying vec3 vPaintN;
uniform float uGlassNight; uniform vec4 uLv; uniform vec4 uBand; uniform vec4 uSite; uniform vec3 uLobbyL[16];
uniform vec3 uStilt; uniform float uLit; uniform sampler2D uLamp; uniform vec3 uLampF; uniform vec3 uLampCol;
${KIT_TEX ? 'uniform sampler2D uPlNor;' : ''}
float pHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pHash(i), pHash(i + vec3(1,0,0)), f.x), mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x), mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float pHash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// a world-space normal moved by a height field (metres): three's bump mapping, done in world space
vec3 pBump(vec3 n, float h, float k) { vec3 dx = dFdx(vPaintW), dy = dFdy(vPaintW); vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - k * g); }
// fine grain from a tangent-space normal texture laid along the three axes
vec3 pGrain(vec3 n, float scale, float k) {
${KIT_TEX ? `  vec3 w = pow(abs(n), vec3(6.0)); w /= (w.x + w.y + w.z); vec3 q = vPaintW * scale;
  vec2 tx = texture2D(uPlNor, q.zy).xy * 2.0 - 1.0, ty = texture2D(uPlNor, q.xz).xy * 2.0 - 1.0, tz = texture2D(uPlNor, q.xy).xy * 2.0 - 1.0;
  return normalize(n + k * (w.x * vec3(0.0, tx.y, tx.x) + w.y * vec3(ty.x, 0.0, ty.y) + w.z * vec3(tz.x, tz.y, 0.0)));` : '  return n;'}
}
// Light after dark that comes from no light object: the stilt's ceiling fittings, even on everything under the
// building (soffit, floor, columns, cars), and the street lamps round the plot from the surroundings' lamp map
// (irradiance on the ground and its horizontal direction), on the paving, the compound wall and the lower storeys.
vec3 pNight(vec3 p, vec3 n) {
  if (uLit < 0.003) return vec3(0.0);
  vec2 q = max(uSite.xy - p.xz, p.xz - uSite.zw);
  float yk = n.y < -0.5 ? 1.0 - step(uLv.x + 0.3, p.y) : 1.0 - smoothstep(uLv.x - 0.5, uLv.x - 0.1, p.y);
  float under = (1.0 - smoothstep(-0.6, 2.2, max(q.x, q.y))) * yk;
  vec3 e = uStilt * under * (n.y < -0.5 ? 0.75 : n.y > 0.5 ? 1.0 : 0.6);
  vec4 lm = texture2D(uLamp, (p.xz - uLampF.xy) * uLampF.z + 0.5);
  float le = abs(n.y) < 0.5 ? max(dot(normalize(n.xz + 1e-5), lm.gb), 0.0) + 0.12 * lm.r : lm.r * step(0.0, n.y);
  return e + uLampCol * le * smoothstep(12.0, 3.0, p.y) * (1.0 - under) * uLit;
}
// the light of the lobby's ceiling fittings on a surface (the same layout is taken for the lift lobby of every floor)
float pLobby(vec3 p, vec3 n) {
  p.y = p.y - uLv.y * max(0.0, floor((p.y - uLv.w + 0.05) / uLv.y)) ;
  float e = 0.0;
  for (int i = 0; i < 16; i++) { vec3 d = uLobbyL[i] - p; if (uLobbyL[i].y < -50.0) break; float l2 = dot(d, d) + 0.05; vec3 dn = d * inversesqrt(l2);
    e += max(dot(n, dn), 0.0) * max(dn.y, 0.0) / l2; }
  return e;
}`;
  function kit(m, key, parts) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, SU, parts.uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaintW;\nvarying vec3 vPaintN;\n' + (parts.vhead || ''))
        .replace('#include <project_vertex>', '#include <project_vertex>\nvPaintW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPaintN = normalize(mat3(modelMatrix) * objectNormal);\n' + (parts.vmain || ''));
      let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + KIT_F + (parts.head || ''));
      const after = (chunk, code) => { if (code) f = f.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`); };
      after('color_fragment', parts.color); after('roughnessmap_fragment', parts.rough); after('normal_fragment_maps', parts.normal);
      after('emissivemap_fragment', parts.emissive); after('lights_fragment_begin', parts.lit); after('lights_fragment_end', parts.end);
      if (parts.hemi) f = f.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal )', parts.hemi));
      sh.fragmentShader = f;
    };
    m.customProgramCacheKey = () => 'kit:' + key;
    m.userData.kit = key; m.needsUpdate = true;
  }
  const fl = (v) => Number(v).toFixed(4);
  // Paint on plaster. o: mottle (albedo variation), grain (fine relief), bump (trowel undulation, metres), weather 0..1
  // (rain streaks below chajjas, sills and copings, splash-back near the ground, dust on ledges, dirt where the baked
  // shading says a corner is tight), tile { size, joint, vary, dark, bevel, tilt, stain } for paved faces that look up,
  // lobby (light of the ceiling fittings), gloss (mirror of the ceiling and its fittings in a polished floor).
  function surface(m, o) {
    const t = o.tile, W = o.weather || 0;
    const color = `
  vec3 pN = normalize(vPaintN); vec3 pA = abs(pN);
  float pVert = 1.0 - smoothstep(0.3, 0.7, pA.y);
  float pm = pNoise(vPaintW * 0.35) * 0.6 + pNoise(vPaintW * 1.7) * 0.3 + pNoise(vPaintW * 9.0) * 0.1;
  diffuseColor.rgb *= 1.0 + (pm - 0.5) * ${fl(o.mottle ?? 0.05)};
  float pDirt = 0.0;
  float tJ = 0.0, tUp = 0.0; vec2 tId = vec2(0.0), tB = vec2(0.0);
${t ? `  { tUp = smoothstep(0.6, 0.9, pN.y);
    vec2 uv = vPaintW.xz / vec2(${fl(t.size)}, ${fl(t.sz ?? t.size)}); vec2 w = max(fwidth(uv), vec2(1e-5));
    ${t.bond ? 'uv.x += 0.5 * mod(floor(uv.y), 2.0);' : ''}
    tId = floor(uv); vec2 f = uv - tId, e = min(f, 1.0 - f);
    vec2 jw = vec2(${fl(t.joint / t.size * 0.5)}, ${fl(t.joint / (t.sz ?? t.size) * 0.5)});
    vec2 j = (1.0 - smoothstep(jw - w * 0.5, jw + w * 0.5, e)) * clamp(2.0 * jw / w, 0.0, 1.0);
    float far = 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y));
    tJ = max(j.x, j.y) * tUp * mix(0.35, 1.0, far);
    tB = (1.0 - smoothstep(jw, jw + vec2(${fl((t.bevel ?? 0.012) / t.size)}, ${fl((t.bevel ?? 0.012) / (t.sz ?? t.size))}), e)) * sign(f - 0.5) * far * tUp * clamp(jw * 6.0 / w, 0.0, 1.0);
    float th = pHash2(tId);
    diffuseColor.rgb *= 1.0 + (th - 0.5) * ${fl(t.vary ?? 0.08)} * tUp * mix(0.4, 1.0, far);
    diffuseColor.rgb *= 1.0 - tJ * ${fl(t.dark ?? 0.4)};
    pDirt += tUp * ${fl(t.stain ?? 0)} * (smoothstep(0.55, 0.8, pNoise(vPaintW * 0.8 + 4.0)) + 0.6 * smoothstep(0.5, 0.75, pNoise(vPaintW * 2.9)));
  }` : ''}
${W ? `  {
    float pU = vPaintW.x * step(pA.x, pA.z) + vPaintW.z * step(pA.z, pA.x);   // the way along the wall
    float st = 0.3 + 0.7 * smoothstep(0.35, 0.75, pNoise(vec3(pU * 6.0, vPaintW.y * 0.3, 3.7)));
    float below = 0.0, yr = vPaintW.y - uLv.x;
    for (int i = 0; i < 4; i++) { float d = mod(uBand[i] - yr, uLv.y);
      float drips = smoothstep(0.48, 0.72, pNoise(vec3(pU * 0.8, floor((uBand[i] - yr) / uLv.y) * 3.1 + float(i) * 7.3, 2.0)));   // only stretches of a ledge drip
      below += step(-0.5, uBand[i]) * exp(-d * 1.7) * smoothstep(0.0, 0.04, d) * drips; }
    below *= step(uLv.x - uLv.y, vPaintW.y) * step(vPaintW.y, uLv.z + 0.3);
    below += ${fl(o.cope ?? 0)} * exp(-max(${fl(o.top ?? 0)} - vPaintW.y, 0.0) * 1.6);   // under its own coping
    float streak = st * below * pVert;
    float splash = (1.0 - smoothstep(0.0, 0.9, vPaintW.y - ${fl(o.ground ?? groundY)})) * (0.35 + 0.65 * pNoise(vec3(pU * 2.3, vPaintW.y * 3.0, 1.0))) * pVert;
    float ledge = smoothstep(0.75, 0.95, pN.y) * (0.45 + 0.55 * pNoise(vPaintW * 1.3)) * (1.0 - tUp);
    float tight = 0.0;
    #ifdef USE_AOMAP
      tight = smoothstep(0.02, 0.5, 1.0 - texture2D(aoMap, vAoMapUv).r) * (0.5 + 0.5 * pNoise(vPaintW * 3.1));
    #endif
    pDirt += (streak * 1.0 + splash * 0.6 + ledge * 0.5 + tight * 0.3) * ${fl(W)};
  }` : ''}
  pDirt = clamp(pDirt, 0.0, 1.0);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.64, 0.60), pDirt * 0.42);`;
    const rough = `  roughnessFactor = clamp(roughnessFactor + pDirt * 0.12 + (pm - 0.5) * 0.12 + tJ * 0.3${t ? ` + (pHash2(tId + 5.5) - 0.5) * ${fl(t.rvary ?? 0.06)}` : ''}, 0.04, 1.0);`;
    const normal = `  {
    vec3 wn = inverseTransformDirection(normal, viewMatrix);
    ${o.grain ? `wn = pGrain(wn, ${fl(o.grainScale ?? 0.9)}, ${fl(o.grain)} * (1.0 - tJ));` : ''}
    ${o.bump ? `wn = pBump(wn, pNoise(vPaintW * 2.3) + 0.45 * pNoise(vPaintW * 6.1), ${fl(o.bump)});` : ''}
    ${t ? `wn.xz += tB * ${fl(t.bevelK ?? 0.5)} + (vec2(pHash2(tId + 7.1), pHash2(tId + 3.3)) - 0.5) * ${fl(t.tilt ?? 0)} * tUp; wn = normalize(wn);` : ''}
    normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
  }`;
    let emissive = '';
    if (!o.indoor && o.night !== 0) emissive += `
  { vec3 wn = inverseTransformDirection(normal, viewMatrix); float nAo = 1.0;
    #ifdef USE_AOMAP
      nAo = 0.35 + 0.65 * texture2D(aoMap, vAoMapUv).r;
    #endif
    totalEmissiveRadiance += diffuseColor.rgb * pNight(vPaintW, wn) * nAo; }`;
    if (o.lobby) emissive += `
  { vec3 wn = inverseTransformDirection(normal, viewMatrix);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.93, 0.84) * (pLobby(vPaintW, wn) * ${fl(o.lobby)} + ${fl(o.lobbyAmb ?? 0.1)}); }`;
    if (o.gloss) emissive += `
  { vec3 wn = inverseTransformDirection(normal, viewMatrix); vec3 V = normalize(cameraPosition - vPaintW); vec3 R = reflect(-V, wn);
    if (R.y > 0.02 && wn.y > 0.5) {
      float fy = vPaintW.y - uLv.y * max(0.0, floor((vPaintW.y - uLv.w + 0.05) / uLv.y));
      float ceilY = uLv.w + ${fl(o.ceil ?? 2.35)};
      float tt = (ceilY - fy) / R.y; vec2 hp = vPaintW.xz + R.xz * tt;
      float F = 0.04 + 0.96 * pow(1.0 - max(dot(wn, V), 0.0), 5.0);
      vec3 refl = vec3(0.50, 0.48, 0.45);
      for (int i = 0; i < 16; i++) { if (uLobbyL[i].y < -50.0) break; float d = length(hp - uLobbyL[i].xz); refl += vec3(1.0, 0.92, 0.8) * 5.0 * (1.0 - smoothstep(0.12, 0.2 + tt * 0.012, d)) + vec3(1.0, 0.9, 0.76) * 0.5 * exp(-d * 1.6); }
      totalEmissiveRadiance += refl * F * ${fl(o.gloss)} * exp(-tt * 0.05) * (1.0 - tJ);
    } }`;
    // a room with no window of its own: none of the sun, the lamps outside or the blue of the sky; a share of the day, greyed, comes in by the doors
    const indoor = o.indoor ? { hemi: 'vec3( dot( hemisphereLights[ i ].skyColor, vec3( 0.3, 0.5, 0.2 ) ) ) * vec3( 1.0, 0.97, 0.92 ) * 0.3', lit: '  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0);' } : {};
    kit(m, 'surf:' + JSON.stringify(o), { color, rough, normal, emissive, ...indoor });
  }
  // car paint: a base coat under a clear coat that mirrors the surroundings; under the building the mirror image
  // overhead is the stilt's soffit, not the sky
  function coat(m, o) {
    kit(m, 'coat:' + JSON.stringify(o), {
      color: o.flake ? `  { float fk = pNoise(vPaintW * 900.0); diffuseColor.rgb *= 1.0 + (fk - 0.5) * ${fl(o.flake)}; }` : '',
      emissive: (o.glow ? `  totalEmissiveRadiance += diffuseColor.rgb * uGlassNight * ${fl(o.glow)};\n` : '') + '  totalEmissiveRadiance += diffuseColor.rgb * pNight(vPaintW, inverseTransformDirection(normal, viewMatrix)) * 0.8;',
      end: `
  #ifdef USE_ENVMAP
  { float ccF = ${fl(o.f0 ?? 0.04)} + ${fl(1 - (o.f0 ?? 0.04))} * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 5.0);
    vec3 ccR = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    float under = step(uSite.x, vPaintW.x) * step(vPaintW.x, uSite.z) * step(uSite.y, vPaintW.z) * step(vPaintW.z, uSite.w) * step(vPaintW.y, uLv.x);
    float sof = mix(1.0, 0.16, under * smoothstep(0.08, 0.45, ccR.y));
    reflectedLight.indirectSpecular *= mix(1.0, 0.45, under * smoothstep(0.0, 0.5, ccR.y));
    reflectedLight.indirectSpecular += min(getIBLRadiance(geometryViewDir, geometryNormal, ${fl(o.rough ?? 0.03)}), vec3(1.3)) * ccF * sof * ${fl(o.k ?? 1)}; }
  #endif`,
    });
  }
  // Glazing. Seen from outside, a pane is a mirror of the sky (three's own reflection, stronger at a glancing angle)
  // over a room that is really behind it: a box found by following the eye's ray from the pane (interior mapping),
  // with a floor, a ceiling, a back wall, a piece of furniture, and curtains or a blind in some windows. By day the
  // room is in the dim light a window lets in; after dark some rooms have their lamp on. The room belongs to the
  // window (all its panes share it): glassPrep works the windows out from the panes. From inside the building the
  // same panes are clear.
  function glazing(m) {
    kit(m, 'glass' + (KIT_TEX ? '' : '-lite'), {
      vhead: 'attribute vec4 aWin;\nattribute vec3 aWinE;\nvarying vec3 vGp;\nvarying vec4 vGw;',
      vmain: 'vGp = mat3(modelMatrix) * (position - aWin.xyz);\nvGw = vec4(aWinE, aWin.w);',
      head: `
varying vec3 vGp; varying vec4 vGw;
float gHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float gH(float s, float k) { return fract(sin(s * 91.73 + k * 17.31) * 43758.5453); }`,
      color: `
  if (vGw.w >= 0.0) { if (vGw.z > 0.5) diffuseColor = vec4(vec3(0.012), min(1.0, diffuseColor.a / 0.8)); else if (vGw.z < -0.5) diffuseColor.a *= 0.16; }`,
      emissive: `
  if (vGw.w < 0.0) totalEmissiveRadiance = vec3(1.0, 0.78, 0.5) * uGlassNight * 0.5;     // ground-floor glazing: plain
  else if (vGw.z < 0.5) totalEmissiveRadiance = vec3(0.0);
  else {
    float sd = fract(vGw.w + floor((vPaintW.y - uLv.w) / uLv.y) * 0.618034), hw = vGw.x, hh = vGw.y;   // floors share one geometry: each storey its own rooms
    vec3 gn = normalize(vPaintN), gt = vec3(-gn.z, 0.0, gn.x), rdW = normalize(vPaintW - cameraPosition);
    float cosV = max(dot(-rdW, gn), 0.0), Fr = 0.04 + 0.96 * pow(1.0 - cosV, 5.0);
    float on = step(0.42, gH(sd, 1.0)), lvl = 0.45 + 0.55 * gH(sd, 2.0);
    vec3 tint = mix(vec3(1.0, 0.74, 0.46), vec3(1.0, 0.95, 0.86), step(0.6, gH(sd, 3.0)));
    vec3 sky = vec3(0.5);
    #if NUM_HEMI_LIGHTS > 0
      sky = hemisphereLights[0].skyColor;
    #endif
    vec3 dayC = mix(vec3(dot(sky, vec3(0.3, 0.5, 0.2))), sky, 0.45);
${KIT_TEX ? `    vec3 o = vec3(dot(vGp, gt), vGp.y, 0.0), d = vec3(dot(rdW, gt), rdW.y, dot(rdW, gn));
    d.z = min(d.z, -0.02); d.xy += step(abs(d.xy), vec2(1e-4)) * 2e-4;
    float sill = hh > 0.95 ? 0.08 : 0.82;
    vec3 bmin = vec3(-hw - 0.35 - 1.5 * gH(sd, 4.0), -hh - sill, -(2.7 + 1.6 * gH(sd, 5.0)));
    vec3 bmax = vec3(hw + 0.35 + 1.5 * gH(sd, 6.0), -hh - sill + 2.55, 0.0);
    vec3 tv = (mix(bmin, bmax, step(0.0, d)) - o) / d;
    float t = min(min(tv.x, tv.y), tv.z);
    vec3 hp = o + d * t, q = (hp - bmin) / (bmax - bmin);
    vec3 wallC = mix(mix(vec3(0.80, 0.76, 0.66), vec3(0.74, 0.79, 0.76), step(0.5, gH(sd, 7.0))), vec3(0.82, 0.70, 0.62), step(0.8, gH(sd, 8.0)));
    vec3 room; float edge;
    if (tv.y <= t + 1e-4) { room = d.y > 0.0 ? vec3(0.86, 0.85, 0.82) : vec3(0.52, 0.47, 0.41) * (0.9 + 0.1 * step(0.5, fract(hp.x / 0.6)) * step(0.5, fract(hp.z / 0.6))); edge = min(min(q.x, 1.0 - q.x), q.z) * 4.0; }
    else if (tv.x <= t + 1e-4) { room = wallC * 0.93; edge = min(min(q.y, 1.0 - q.y), q.z) * 4.0; }
    else { room = wallC; edge = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)) * 4.0;
      // on the back wall: a door or a cupboard, and a picture
      vec2 bw = vec2(hp.x - mix(bmin.x, bmax.x, 0.25 + 0.5 * gH(sd, 9.0)), hp.y - bmin.y);
      if (abs(bw.x) < 0.45 && bw.y < 2.05) room = mix(vec3(0.42, 0.30, 0.20), vec3(0.62, 0.58, 0.52), step(0.5, gH(sd, 10.0))) * (abs(bw.x) > 0.41 || bw.y > 2.0 ? 0.7 : 1.0);
      vec2 pc = vec2(hp.x - mix(bmin.x, bmax.x, 0.75 - 0.5 * gH(sd, 9.0)), bw.y - 1.5);
      if (abs(pc.x) < 0.3 && abs(pc.y) < 0.22) room = mix(vec3(0.25, 0.3, 0.36), vec3(0.6, 0.42, 0.3), gH(sd, 11.0)) * (0.7 + 0.5 * pNoise(vec3(pc * 9.0, sd * 40.0)));
    }
    room *= 0.55 + 0.45 * smoothstep(0.0, 0.6, edge);
    // a piece of furniture standing on the floor: a bed, a sofa, a cupboard
    { float fh = mix(0.5, 1.9, step(0.72, gH(sd, 12.0)) ) ; float fx = mix(bmin.x, bmax.x, 0.2 + 0.6 * gH(sd, 13.0));
      vec3 fmin = vec3(fx - 0.9, bmin.y, bmin.z + 0.05), fmax = vec3(fx + 0.9, bmin.y + fh, bmin.z + (fh > 1.0 ? 0.6 : 1.9));
      vec3 ta = (fmin - o) / d, tb = (fmax - o) / d; vec3 t0 = min(ta, tb), t1 = max(ta, tb);
      float tn = max(max(t0.x, t0.y), t0.z), tf = min(min(t1.x, t1.y), t1.z);
      if (tn < tf && tn > 0.0 && tn < t) { t = tn; hp = o + d * t; vec3 fc = mix(vec3(0.45, 0.33, 0.24), mix(vec3(0.34, 0.40, 0.50), vec3(0.62, 0.30, 0.26), gH(sd, 14.0)), step(fh, 1.0) * step(0.35, gH(sd, 15.0)));
        room = fc * (t0.y >= tn - 1e-4 ? 1.0 : t0.z >= tn - 1e-4 ? 0.8 : 0.62); } }
    float depth = -hp.z;
    vec3 lp = vec3(mix(bmin.x, bmax.x, 0.5), bmax.y - 0.35, bmin.z * 0.5); float ld = length(hp - lp);
    vec3 light = dayC * (0.03 + 0.3 * exp(-depth * 0.7)) + tint * on * lvl * uGlassNight * (0.25 + 1.4 / (1.0 + ld * ld * 0.4));
    vec3 col = room * light;
    // the fitting itself: a tube light on the back wall, or a bulb
    { vec2 tl = vec2(hp.x - lp.x, hp.y - (bmax.y - 0.42)); float tube = step(abs(tl.x), 0.55) * step(abs(tl.y), 0.035) * step(depth, -bmin.z + 0.01) * step(-bmin.z - 0.02, depth);
      col += tint * on * uGlassNight * tube * 7.0 * step(0.6, gH(sd, 3.0)); }
    // curtains and blinds hang just behind the pane
    { float kind = gH(sd, 16.0); vec2 c = o.xy + d.xy * (0.1 / -d.z); float cu = c.x / (hw + 0.05), cv = (c.y + hh) / (2.0 * hh);
      vec3 cc = mix(mix(vec3(0.86, 0.82, 0.72), vec3(0.62, 0.38, 0.32), step(0.55, gH(sd, 17.0))), vec3(0.42, 0.52, 0.56), step(0.82, gH(sd, 17.0)));
      float cover = 0.0, fold = 1.0;
      if (kind < 0.34) { float open = 0.25 + 0.5 * gH(sd, 18.0); cover = step(open, abs(cu + (gH(sd, 19.0) - 0.5) * 0.5)); fold = 0.72 + 0.28 * sin(c.x * 46.0 + sin(c.y * 3.0) * 1.5); }
      else if (kind < 0.5) { cover = 1.0; fold = 0.8 + 0.2 * sin(c.x * 40.0 + sin(c.y * 2.0)); cc = mix(cc, vec3(0.9, 0.88, 0.82), 0.6); }
      else if (kind < 0.66) { cover = step(1.0 - (0.3 + 0.6 * gH(sd, 18.0)), cv); fold = 0.7 + 0.3 * step(0.25, fract(c.y / 0.05)); cc = vec3(0.82, 0.8, 0.74); }
      cover *= step(abs(cu), 1.0);
      vec3 cl = cc * fold * (dayC * 0.5 + tint * on * lvl * uGlassNight * 0.8);
      col = mix(col, cl, cover * (kind < 0.5 && kind >= 0.34 ? 0.82 : 0.96)); }` : `    float gY = (vGp.y + hh) / (2.0 * hh);
    vec3 col = dayC * 0.03 + tint * on * lvl * uGlassNight * mix(1.0, 0.55, smoothstep(0.15, 0.6, gY)) * 1.1;`}
    totalEmissiveRadiance = col * (1.0 - Fr) * vec3(0.9, 0.94, 0.92);
    // the sky in the pane: both faces of the glass mirror it, far more at a glancing angle
    #ifdef USE_ENVMAP
      totalEmissiveRadiance += getIBLRadiance(normalize(vViewPosition), normal, 0.0) * (0.045 + 0.955 * pow(1.0 - cosV, 4.0)) * 1.25;
    #endif
  }`,
    });
  }
  // The panes of a glazing mesh are thin boxes. Their big faces are grouped into windows (same plane, side by side),
  // and every vertex is told its window: aWin = centre (in the geometry's own space) and a seed, aWinE = half width,
  // half height (metres) and which side of the pane it is (+1 outside, -1 room side, 0 an edge). The outside is the
  // side toward the edge of the building where that is near, otherwise toward the middle of the plan (a courtyard).
  function glassPrep(mesh) {
    const g = mesh.geometry; if (g.attributes.aWin || !g.index) return;
    const pos = g.attributes.position, nor = g.attributes.normal, ix = g.index.array, n = pos.count, mw = mesh.matrixWorld;
    const aWin = new Float32Array(n * 4), aWinE = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) aWin[i * 4 + 3] = -1;
    g.setAttribute('aWin', new THREE.BufferAttribute(aWin, 4)); g.setAttribute('aWinE', new THREE.BufferAttribute(aWinE, 3));
    if (/^G_/.test(mesh.name)) return;                                   // the ground floor's own glazing stays plain
    const par = new Int32Array(n).map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let i = 0; i < ix.length; i += 3) { par[find(ix[i])] = find(ix[i + 1]); par[find(ix[i])] = find(ix[i + 2]); }
    const faces = new Map(), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(mw);
    for (let i = 0; i < n; i++) {
      const r = find(i); let f = faces.get(r); if (!f) faces.set(r, (f = { v: [], box: new THREE.Box3(), n: new THREE.Vector3() }));
      f.v.push(i); f.box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(mw)); f.n.add(v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize());
    }
    const B = project.bounds, panes = [], rest = [];
    for (const f of faces.values()) {
      f.n.normalize(); f.c = f.box.getCenter(new THREE.Vector3());
      const dir = new THREE.Vector3(f.n.x, 0, f.n.z); if (Math.abs(f.n.y) > 0.3 || dir.lengthSq() < 0.5) { rest.push(f); continue; }
      dir.normalize(); if (dir.x < -1e-3 || (Math.abs(dir.x) <= 1e-3 && dir.z < 0)) dir.negate();
      f.dir = dir; f.tan = new THREE.Vector3(-dir.z, 0, dir.x);
      let u0 = Infinity, u1 = -Infinity; for (const i of f.v) { const u = v.fromBufferAttribute(pos, i).applyMatrix4(mw).dot(f.tan); u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
      f.u0 = u0; f.u1 = u1; f.off = f.c.dot(dir); f.y0 = f.box.min.y; f.y1 = f.box.max.y;
      if (u1 - u0 < 0.12 || f.y1 - f.y0 < 0.3) { rest.push(f); continue; }
      panes.push(f);
    }
    const wp = panes.map((_, i) => i), wf = (i) => { while (wp[i] !== i) i = wp[i] = wp[wp[i]]; return i; };
    for (let a = 0; a < panes.length; a++) for (let b = a + 1; b < panes.length; b++) {
      const A = panes[a], Bp = panes[b];
      if (A.dir.dot(Bp.dir) < 0.98 || Math.abs(A.off - Bp.off) > 0.25) continue;
      if (Math.min(A.y1, Bp.y1) - Math.max(A.y0, Bp.y0) < 0.5 * Math.min(A.y1 - A.y0, Bp.y1 - Bp.y0)) continue;
      if (Math.max(A.u0, Bp.u0) - Math.min(A.u1, Bp.u1) > 0.4) continue;
      wp[wf(a)] = wf(b);
    }
    const wins = new Map();
    panes.forEach((f, i) => { const r = wf(i); let w = wins.get(r); if (!w) wins.set(r, (w = { f: [], u0: Infinity, u1: -Infinity, y0: Infinity, y1: -Infinity, off: 0, dir: f.dir, tan: f.tan })); w.f.push(f); w.u0 = Math.min(w.u0, f.u0); w.u1 = Math.max(w.u1, f.u1); w.y0 = Math.min(w.y0, f.y0); w.y1 = Math.max(w.y1, f.y1); w.off += f.off; });
    const inv = new THREE.Matrix4().copy(mw).invert(), mid = new THREE.Vector3((B.x[0] + B.x[1]) / 2, 0, (B.z[0] + B.z[1]) / 2);
    const exit = (c, d) => Math.min(d.x > 1e-3 ? (B.x[1] - c.x) / d.x : d.x < -1e-3 ? (B.x[0] - c.x) / d.x : Infinity, d.z > 1e-3 ? (B.z[1] - c.z) / d.z : d.z < -1e-3 ? (B.z[0] - c.z) / d.z : Infinity);
    const put = (f, c, hw, hh, side, seed) => { for (const i of f.v) { aWin[i * 4] = c.x; aWin[i * 4 + 1] = c.y; aWin[i * 4 + 2] = c.z; aWin[i * 4 + 3] = seed; aWinE[i * 3] = hw; aWinE[i * 3 + 1] = hh; aWinE[i * 3 + 2] = side; } };
    const list = [];
    for (const w of wins.values()) {
      w.off /= w.f.length;
      const c = new THREE.Vector3().addScaledVector(w.dir, w.off).addScaledVector(w.tan, (w.u0 + w.u1) / 2).setY((w.y0 + w.y1) / 2);
      const ep = Math.max(0, exit(c, w.dir)), en = Math.max(0, exit(c, v.copy(w.dir).negate()));
      const out = Math.min(ep, en) < 2.6 ? (ep < en ? 1 : -1) : (v.copy(mid).sub(c).dot(w.dir) > 0 ? 1 : -1);
      const seed = (Math.abs(Math.sin(c.x * 12.9898 + c.y * 78.233 + c.z * 37.719) * 43758.5453) % 1);
      w.c = c; w.box = new THREE.Box3(); for (const f of w.f) w.box.union(f.box); w.box.expandByScalar(0.12);
      const cl = c.clone().applyMatrix4(inv);
      for (const f of w.f) put(f, cl, (w.u1 - w.u0) / 2, (w.y1 - w.y0) / 2, f.n.dot(w.dir) * out > 0 ? 1 : -1, seed);
      w.cl = cl; w.seed = seed; list.push(w);
    }
    for (const f of rest) { const w = list.find((q) => q.box.containsPoint(f.c)); if (w) put(f, w.cl, (w.u1 - w.u0) / 2, (w.y1 - w.y0) / 2, 0, w.seed); }
  }
  // normals smoothed across edges flatter than the crease angle (the car kit comes faceted; three's own helper
  // rounds positions too coarsely for meshes this small)
  function creased(mesh, deg) {
    let g = mesh.geometry; if (g.userData.creased) return; if (g.index) g = g.toNonIndexed();
    const pos = g.attributes.position, n = pos.count, s = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).x || 1, k = s * 2000, cd = Math.cos(deg * D2R);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new Float32Array(n), map = new Map(), keys = new Array(n);
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
      b.sub(a); c.sub(a); b.cross(c);                                    // length = twice the area: big faces weigh more
      for (let j = 0; j < 3; j++) { fn[i + j] = 0; }
      const f = [b.x, b.y, b.z, b.length() || 1];
      for (let j = 0; j < 3; j++) { a.fromBufferAttribute(pos, i + j); const key = `${Math.round(a.x * k)},${Math.round(a.y * k)},${Math.round(a.z * k)}`; keys[i + j] = key; let l = map.get(key); if (!l) map.set(key, (l = [])); l.push(f); }
      keys[i] = [keys[i], f]; keys[i + 1] = [keys[i + 1], f]; keys[i + 2] = [keys[i + 2], f];
    }
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const [key, f] = keys[i]; let x = 0, y = 0, z = 0;
      for (const q of map.get(key)) if ((q[0] * f[0] + q[1] * f[1] + q[2] * f[2]) / (q[3] * f[3]) >= cd) { x += q[0]; y += q[1]; z += q[2]; }
      const l = Math.hypot(x, y, z) || 1; out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
    }
    g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); g.userData.creased = true; mesh.geometry = g;
  }
  // where rain runs off: the undersides of chajjas, sill bands and cornices, as heights above the floor they belong to
  const bandHist = new Map();
  function bandsFrom(mesh) {
    if (!flH || !/^F\d/.test(mesh.name)) return;
    const pos = mesh.geometry.attributes.position, nor = mesh.geometry.attributes.normal, v = new THREE.Vector3(), mw = mesh.matrixWorld;
    for (let i = 0; i < pos.count; i++) { if (nor.getY(i) > -0.9) continue; const y = v.fromBufferAttribute(pos, i).applyMatrix4(mw).y; const o = Math.round((((y - firstY) % flH) + flH) % flH * 10) / 10; bandHist.set(o, (bandHist.get(o) || 0) + 1); }
    const top = [...bandHist.entries()].sort((p, q) => q[1] - p[1]).slice(0, 4).map((e) => e[0]);
    SU.uBand.value.set(top[0] ?? -9, top[1] ?? -9, top[2] ?? -9, top[3] ?? -9);
  }
  function lobbyLights(mesh) {
    const g = mesh.geometry, pos = g.attributes.position, v = new THREE.Vector3(), pts = [];
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); const p = pts.find((q) => Math.hypot(q.c.x / q.n - v.x, q.c.z / q.n - v.z) < 0.6); if (p) { p.c.add(v); p.n++; } else pts.push({ c: v.clone(), n: 1 }); }
    const step = Math.max(1, Math.ceil(pts.length / 16));
    SU.uLobbyL.value.forEach((u, i) => { const p = pts[i * step]; if (p) u.copy(p.c).multiplyScalar(1 / p.n); else u.set(0, -99, 0); });
  }
  const PAVE = {
    Plot: { size: 0.4, sz: 0.2, bond: true, joint: 0.008, vary: 0.2, dark: 0.45, bevel: 0.012, bevelK: 0.6, tilt: 0.02, stain: 0.6, rvary: 0.12 },   // 400 x 200 concrete pavers, half-lapped
    Terrace: { size: 0.3, joint: 0.008, vary: 0.07, dark: 0.35, bevel: 0.01, bevelK: 0.4, tilt: 0.008, stain: 0.45, rvary: 0.08 },
    Plinth: { size: 3.0, joint: 0.012, vary: 0.03, dark: 0.45, bevel: 0.01, bevelK: 0.5, tilt: 0, stain: 0.7, rvary: 0.02 },
    LobbyFloor: { size: 0.6, joint: 0.005, vary: 0.04, dark: 0.6, bevel: 0.004, bevelK: 0.25, tilt: 0.014, stain: 0, rvary: 0.03 },
  };
  function dress(m, cat) {
    const d = TEX_CAT[cat], ci = catInfo[cat] || {}, sch = project.schedule;
    // a project with a material schedule (lib/materialSchedule.js, generated) takes its paint colours from it
    const SCH = sch && { Chajja: sch.ext_trim, Parapets: sch.ext_trim, Trim: sch.ext_trim, TerraceCore: sch.column, LMR: sch.column, Slabs: sch.column, Columns: sch.column, Plinth: sch.plinth }[cat];
    const pnt = PAINT[cat] && SCH != null ? { ...PAINT[cat], color: SCH } : PAINT[cat];
    if (ci.normals) m.flatShading = false;
    if (ci.ao && project.ao && !NO_AO.has(cat)) { m.aoMap = one(project.ao, { linear: true, flipY: false }); m.aoMap.channel = 1; m.aoMapIntensity = 1.0; }
    if (cat === 'Glass') { Object.assign(m, { roughness: 0.03, metalness: 0.0, envMapIntensity: 1, opacity: 0.86 }); m.color.set(0x1d2b33); m.userData.baseOpacity = 0.86; m.userData.solid = true; glazing(m); return; }
    // frames are powder-coated aluminium, railings and the gate enamelled steel: paint over metal, so little of the metal shows
    if (cat === 'WindowFrames') { m.color.set(sch?.ext_frame ?? 0x23272b); m.roughness = 0.42; m.metalness = 0.25; surface(m, { mottle: 0.03 }); return; }
    if (cat === 'Handrails' || cat === 'Railings' || cat === 'Ironwork') { m.color.set(0x1d2023); m.roughness = 0.34; m.metalness = 0.15; m.envMapIntensity = 1.3; return; }
    if (cat === 'Grills') { Object.assign(m, { map: one('kk_grill', { flipY: false }), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.2 }); m.color.set(0x1a1c1f); return; }
    if (cat === 'Signage' || cat === 'SignLogo') { Object.assign(m, { map: one(cat === 'Signage' ? 'kk_sign' : 'kk_logo', { flipY: false }), alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.3, metalness: 0.75 }); m.color.set(0xffffff);
      kit(m, 'sign', { emissive: '  totalEmissiveRadiance += diffuseColor.rgb * uGlassNight * 0.5;' }); return; }   // letters lit from the front after dark
    if (cat === 'Cars' || cat === 'CarsB' || cat === 'CarsC' || cat === 'CarsD') { Object.assign(m, { roughness: 0.42, metalness: cat === 'CarsC' ? 0.1 : 0.35, envMapIntensity: 0.7 }); m.color.set({ Cars: 0x8d9299, CarsB: 0x27405e, CarsC: 0xe4e4e0, CarsD: 0x7a1f1f }[cat]); coat(m, { k: 1, flake: cat === 'CarsC' ? 0.03 : 0.1 }); return; }
    if (cat === 'CarGlass') { Object.assign(m, { roughness: 0.04, metalness: 0, envMapIntensity: 1 }); m.color.set(0x0b0f12); coat(m, { k: 1, f0: 0.07, rough: 0.02 }); return; }
    if (cat === 'CarTyre') { m.color.set(0x0e0e0f); m.roughness = 0.86; m.metalness = 0; m.envMapIntensity = 0.5; return; }
    if (cat === 'CarTrim') { m.color.set(0x1b1c1e); m.roughness = 0.38; m.metalness = 0.55; m.envMapIntensity = 1; coat(m, { k: 0.5, rough: 0.12 }); return; }
    if (cat === 'CarLight' || cat === 'CarTail') { m.color.set(cat === 'CarLight' ? 0xe9e9e4 : 0x7a0f0f); m.roughness = 0.12; m.metalness = 0; coat(m, { k: 1, f0: 0.08, glow: cat === 'CarLight' ? 0.12 : 0.5 }); return; }
    if (cat === 'LobbyTrim') { m.color.set(0x2a2a2c); m.roughness = 0.22; m.metalness = 0.1; m.envMapIntensity = 0.3; surface(m, { mottle: 0.02, lobby: 3.2, lobbyAmb: 0.1, indoor: 1 }); return; }
    if (cat === 'LobbyLight') { m.color.set(0xffffff); m.emissive.set(0xfff0d8); m.emissiveIntensity = 1.5; return; }
    if (cat === 'FurnSteel') { m.color.set(0xaeb2b6); m.roughness = 0.35; m.metalness = 0.8; return; }
    if (cat === 'ArchWalls' && project.paint) m.color.set(project.paint);
    if (pnt) {
      if (pnt.color != null) m.color.set(pnt.color); m.roughness = pnt.rough;
      if (cat === 'CompoundWall' && (project.paint || project.wall)) m.color.set(project.paint || project.wall);
      if (cat === 'ArchWalls') surface(m, { mottle: 0.06, grain: 2.6, bump: 0.006, weather: 0.8 });
      else if (cat === 'CompoundWall') surface(m, { mottle: 0.08, grain: 2.6, bump: 0.006, weather: 1.3, cope: 1.0, top: 1.75, ground: 0 });
      else if (cat === 'Plinth') surface(m, { mottle: 0.1, grain: 1.6, grainScale: 1.7, bump: 0.002, weather: 0.8, tile: PAVE.Plinth });
      else if (cat === 'LobbyClad') { m.envMapIntensity = 0.25; surface(m, { mottle: 0.04, lobby: 3.2, lobbyAmb: 0.1, indoor: 1 }); }
      else if (cat === 'LobbyPaint') { m.envMapIntensity = 0; surface(m, { mottle: 0.03, grain: 1.2, lobby: 3.2, lobbyAmb: 0.1, indoor: 1 }); }
      else if (cat === 'LobbyCeil') { surface(m, { mottle: 0.02, night: 0 }); underside(m); m.emissive.set(pnt.color); m.emissiveIntensity = LOBBY_CEIL_GLOW; }
      else surface(m, { mottle: 0.04, grain: 1.8, bump: 0.002, weather: cat === 'Columns' ? 0.5 : 0.8 });
      return;
    }
    const pv = PAVE[cat];
    if (pv) {   // paving and floor tile: drawn in the shader from the world position, one tile per size
      m.color.set(d?.color ?? 0xffffff);
      if (cat === 'LobbyFloor') { m.roughness = 0.16; m.envMapIntensity = 0; surface(m, { mottle: 0.05, tile: pv, lobby: 3.2, lobbyAmb: 0.1, gloss: 1.6, indoor: 1 }); }
      else { m.roughness = 0.84; surface(m, { mottle: 0.12, grain: 2.0, grainScale: 2.3, bump: 0.003, weather: 0.5, tile: pv }); }
      return;
    }
    if (!d) return;
    m.map = tex(d.tex, 'diff'); m.normalMap = tex(d.tex, 'nor'); m.roughnessMap = tex(d.tex, 'rough');
    m.normalScale = new THREE.Vector2(0.6, 0.6); m.roughness = 1;
    // tint: divide out the texture's average so the finish keeps the architect's colour
    const avg = AVG[d.tex].map((v) => new THREE.Color().setRGB(v / 255, v / 255, v / 255, THREE.SRGBColorSpace).r);
    const target = new THREE.Color(d.tint ? m.color : (d.color ?? 0xffffff));
    if (d.tint || d.color) m.color.setRGB(target.r / avg[0], target.g / avg[1], target.b / avg[2]);
    else m.color.set(0xffffff);
    m.needsUpdate = true;
  }
  function prep(mesh, cat) {
    const g = mesh.geometry, ci = (catInfo[cat] = catInfo[cat] || { ao: true, normals: true });   // normals: always true once prep has run
    if (!g.attributes.uv1) ci.ao = false;
    if (!g.attributes.normal) {
      // older models carry no normals: give each face its own, so the occlusion pass and smooth lighting have something to work with
      const ng = g.index ? g.toNonIndexed() : g; ng.computeVertexNormals(); mesh.geometry = ng;
    }
    const d = TEX_CAT[cat]; if (d) boxUV(mesh, d.size);
    if (cat === 'Glass') glassPrep(mesh);
    else if (cat === 'Chajja' || cat === 'Trim') bandsFrom(mesh);
    else if (cat === 'LobbyLight') lobbyLights(mesh);
    else if (/^Car(s[B-D]?|Trim|Tyre|Glass)$/.test(cat) && !narrow) creased(mesh, cat === 'CarTyre' ? 35 : 42);
  }

  // ---------- sky ----------
  const sky = new Sky();
  sky.scale.setScalar(900); sky.position.copy(center).setY(0);
  const su = sky.material.uniforms;
  su.turbidity.value = 7; su.rayleigh.value = 1.6; su.mieCoefficient.value = 0.006; su.mieDirectionalG.value = 0.82;
  su.uNight = { value: 0 }; su.uNightCol = { value: new THREE.Color(0x0a1424) }; su.uNightHor = { value: new THREE.Color(0x232735) }; su.uGain = { value: 0.55 };
  su.uTwi = { value: 0 }; su.uTwiZen = { value: new THREE.Color(0x16265a) }; su.uTwiHor = { value: new THREE.Color(0x6f7fae) }; su.uTwiGlow = { value: new THREE.Color(0xff9a5a) };
  su.uCloudLit = { value: new THREE.Color(1, 1, 1) }; su.uCloudShade = { value: new THREE.Color(0.6, 0.66, 0.75) };
  su.uCover = { value: 0.5 }; su.uCloudShift = { value: new THREE.Vector2(3.1, 1.7) };
  su.uSunCol = { value: new THREE.Color(0, 0, 0) };            // the sun's colour times how much of it is up
  su.uMoonDir = { value: new THREE.Vector3(0, 1, 0) }; su.uMoonCol = { value: new THREE.Color(0, 0, 0) };
  su.uHazeCol = { value: new THREE.Color(0.6, 0.68, 0.78) }; su.uHazeSunCol = { value: new THREE.Color(1, 0.9, 0.8) }; su.uHazeW = { value: 0.6 };
  su.uHazeK = { value: 9 };                                     // how fast the horizon haze thins with height
  su.uEnv = { value: 0 };                                       // 1 while the reflections are baked: a broad soft sun, no stars
  sky.material.fragmentShader = sky.material.fragmentShader
    .replace('L0 += ( vSunE * 19000.0 * Fex ) * sundisk;', '')   // the disc is drawn below, where its brightness is under control
    .replace('void main() {', `uniform float uNight; uniform vec3 uNightCol; uniform vec3 uNightHor; uniform float uGain;
uniform float uTwi; uniform vec3 uTwiZen; uniform vec3 uTwiHor; uniform vec3 uTwiGlow;
uniform vec3 uCloudLit; uniform vec3 uCloudShade; uniform float uCover; uniform vec2 uCloudShift;
uniform vec3 uSunCol; uniform vec3 uMoonDir; uniform vec3 uMoonCol;
uniform vec3 uHazeCol; uniform vec3 uHazeSunCol; uniform float uHazeW; uniform float uHazeK; uniform float uEnv;
float cHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cHash(i), cHash(i + vec2(1, 0)), f.x), mix(cHash(i + vec2(0, 1)), cHash(i + vec2(1, 1)), f.x), f.y); }
float cFbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * cNoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
float sHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
// one layer of stars: a point somewhere in a share of the cells of a grid laid through the sky dome
float starLayer(vec3 d, float scale, float share, float size) {
  vec3 p = d * scale, ip = floor(p), fp = fract(p) - 0.5;
  float h = sHash(ip);
  vec3 off = (vec3(sHash(ip + 1.7), sHash(ip + 5.3), sHash(ip + 9.1)) - 0.5) * 0.6;
  float b = max(h - (1.0 - share), 0.0) / share;
  return (1.0 - smoothstep(size * 0.25, size, length(fp - off))) * b * b;
}
void main() {`)
    .replace('gl_FragColor = vec4( retColor, 1.0 );', `retColor *= uGain;
			float skyH = max(direction.y, 0.0);
			float towardSun = max(dot(normalize(direction.xz + 1e-5), normalize(vSunDirection.xz + 1e-5)), 0.0);
			float sunC = max(cosTheta, 0.0);
			// the hour after sunset: deep blue overhead, a pale band at the horizon, a warm glow where the sun went down
			vec3 twi = mix(uTwiHor, uTwiZen, pow(skyH, 0.42));
			twi += uTwiGlow * pow(towardSun, 3.0) * pow(1.0 - skyH, 7.0) * 0.8;
			retColor = mix(retColor, twi, uTwi);
			// night: a city sky, paler toward the horizon, with stars and the moon behind the clouds
			if (uNight > 0.001) {
				vec3 nightC = mix(uNightHor, uNightCol, pow(skyH, 0.38));
				float moonA = length(direction - uMoonDir);
				if (uEnv < 0.5) {
					float st = starLayer(direction, 150.0, 0.085, 0.13) * 0.9 + starLayer(direction, 61.0, 0.03, 0.055) * 2.6;
					vec3 tint = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.85, 1.0), sHash(floor(direction * 61.0) + 3.3));
					nightC += tint * st * smoothstep(0.03, 0.4, direction.y) * smoothstep(0.035, 0.07, moonA) * 1.6;
				}
				float moonDisc = 1.0 - smoothstep(0.0092, 0.0105, moonA);
				float maria = 0.72 + 0.28 * cNoise((direction.xy - uMoonDir.xy) * 190.0 + 3.0) - 0.18 * cNoise((direction.zy - uMoonDir.zy) * 420.0);
				nightC += uMoonCol * (moonDisc * maria * 1.6 + exp(-moonA * 55.0) * 0.16 + exp(-moonA * 9.0) * 0.035);
				retColor = mix(retColor, nightC, uNight);
			}
			// the sun: a disc that is bright enough to flare, in a tight and a broad glow
			float sunA = length(direction - vSunDirection);
			float sunSeen = smoothstep(-0.03, 0.015, direction.y);
			vec3 sunL = uEnv > 0.5
				? uSunCol * 24.0 * (1.0 - smoothstep(0.02, 0.055, sunA))
				: uSunCol * ((1.0 - smoothstep(0.0082, 0.0098, sunA)) * 42.0 + exp(-sunA * 46.0) * 1.3 + exp(-sunA * 9.0) * 0.3 + pow(sunC, 6.0) * 0.07);
			// broken cloud: lit from the sun's side, darker where it is thick, bright rims toward the sun
			float cover = 0.0; vec3 cloud = vec3(0.0);
			if (direction.y > 0.0) {
				vec2 cp = direction.xz / (direction.y + 0.14) * 1.9;
				float dens = smoothstep(uCover, uCover + 0.24, cFbm(cp + uCloudShift) - 0.05 * cNoise(cp * 9.0));
				if (dens > 0.0) {
					vec2 toS = vSunDirection.xz / (max(vSunDirection.y, 0.0) + 0.14) * 1.9 - cp;
					float tl = length(toS);
					vec2 stp = toS / max(tl, 1e-3) * min(tl, 0.26);
					float dSun = smoothstep(uCover, uCover + 0.24, cFbm(cp + stp + uCloudShift));
					float lightT = exp(-dSun * 1.5) * (1.0 - 0.5 * dens) + 0.18 * (1.0 - dens);
					cloud = mix(uCloudShade, uCloudLit, clamp(lightT * 1.35, 0.0, 1.0));
					cloud += uSunCol * (pow(sunC, 12.0) * 1.3 + pow(sunC, 3.0) * 0.18) * dens * (1.0 - dens) * 2.2 * exp(-dSun * 2.0);
					cover = dens * 0.94 * smoothstep(0.015, 0.2, direction.y);
				}
			}
			// high thin cloud, streaked
			if (direction.y > 0.0) {
				vec2 hp = direction.xz / (direction.y + 0.3) * vec2(0.55, 1.9) + uCloudShift.yx * 2.3;
				float ci = smoothstep(0.5, 0.95, cFbm(hp)) * smoothstep(0.02, 0.3, direction.y) * 0.2;
				retColor = mix(retColor, mix(uCloudShade, uCloudLit, 0.8), ci);
			}
			retColor += sunL * sunSeen * (1.0 - cover * 0.92);
			retColor = mix(retColor, cloud, cover);
			// humid air: the sky ends in the same haze the scene fades into, warmer and brighter toward the sun
			vec3 hazeC = mix(uHazeCol, uHazeSunCol, pow(sunC, 4.0) * uHazeW);
			float haze = direction.y < 0.0 ? 1.0 : exp(-direction.y * uHazeK);
			retColor = mix(retColor, hazeC + sunL * sunSeen * 0.25 * (1.0 - cover), haze);
			gl_FragColor = vec4( retColor, 1.0 );`);
  scene.add(sky);
  const prevBg = scene.background, prevFog = scene.fog;
  scene.background = null;
  // aerial perspective (see HAZE above): density per metre at the ground; the colours are set with the time of day
  scene.fog = new THREE.FogExp2(0xc9d6e2, 0.00065);
  su.uHazeCol.value = scene.fog.color;
  // the reflections come from the same sky, re-baked when the sun has moved far enough. The bake carries the sun as a
  // broad bright spot (a point-sized one would sparkle in the blurred levels) and a ground in the light of the hour.
  const envScene = new THREE.Scene();
  const envSky = new Sky(); envSky.material = sky.material; envSky.scale.setScalar(100); envScene.add(envSky);
  const envGroundMat = new THREE.MeshBasicMaterial({ color: 0x6f6a5c });
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), envGroundMat);
  envGround.position.y = -2; envScene.add(envGround);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envKey = '';
  function bakeEnv(key) {
    if (key === envKey) return;
    envKey = key;
    su.uEnv.value = 1;
    const rt = pmrem.fromScene(envScene, 0.02, 0.1, 400);
    su.uEnv.value = 0;
    if (envRT) envRT.dispose();
    envRT = rt; scene.environment = rt.texture;
  }

  // ---------- ground and surroundings (lib/world.js) ----------
  const P = project.bounds.plot;
  let context = 1;
  const world = createWorld({ scene, renderer, project, center, H, shadows, narrow, dirty, ground, nb, tex, context: () => context });
  const { headMat, poolMat, haloMat, streetLights, stiltLight, pools, nbMats } = world;
  if (world.lampU) { SU.uLamp = world.lampU.uLamp; SU.uLampF = world.lampU.uLampF; SU.uLampCol = world.lampU.uLampCol; SU.uLit = world.lampU.uLit; }
  // how far the nearest thing of interest is from the eye: far enough, and the contact shading pass has nothing to do
  const rangeBox = new THREE.Box3(new THREE.Vector3(P.x[0] - 60, -5, P.z[0] - 60), new THREE.Vector3(P.x[1] + 60, H + 26, P.z[1] + 60));
  const update = (cam, look) => { post.setRange?.(rangeBox.distanceToPoint(cam.position)); return world.update(cam, look); };
  // a second side light (see the time of day)
  const fill2 = new THREE.DirectionalLight(0xffffff, 0); scene.add(fill2);

  // ---------- time of day ----------
  // Light levels are set so that a wall facing the sun comes out at about its paint colour (the tone curve leaves
  // mid tones alone), with the sun about three times the sky and ground light together: shade reads as shade.
  const C = (r, g, b) => new THREE.Color(r, g, b);   // linear values, as light
  const WARM = new THREE.Color(0xff9a52), GOLD = new THREE.Color(0xffd2a1), NOON = new THREE.Color(0xfff5e8), MOONLIGHT = new THREE.Color(0x9db6ea);
  const SKY_DAY = C(0.47, 0.56, 0.74), SKY_GOLD = C(0.60, 0.55, 0.60), SKY_TWI = C(0.17, 0.24, 0.52), SKY_NIGHT = C(0.045, 0.065, 0.13);   // light from the sky on a face that looks up
  // an opened-up flat keeps the even, near-neutral light it was furnished under
  const IN_DAY = new THREE.Color(0xe4ebf2), IN_GOLD = new THREE.Color(0xf3c9a0), IN_TWI = new THREE.Color(0x6f86c9), IN_NIGHT = new THREE.Color(0x2c3c63);
  const GROUND_ALB = C(0.33, 0.29, 0.23);                                 // what the paving and earth round the building give back
  const HAZE_DAY = C(0.50, 0.62, 0.80), HAZE_GOLD = C(0.50, 0.44, 0.46), HAZE_TWI = C(0.20, 0.24, 0.40), HAZE_NIGHT = C(0.030, 0.036, 0.056);
  const HAZE_SUN_DAY = C(0.86, 0.86, 0.84), HAZE_SUN_GOLD = C(0.85, 0.56, 0.34), HAZE_SUN_TWI = C(0.80, 0.42, 0.26);
  const dir = new THREE.Vector3(), tmpC = new THREE.Color(), tmpD = new THREE.Color(), bounce = new THREE.Color();
  const moonDir = new THREE.Vector3(0, 1, 0);

  // ---------- sun shadows: a map fitted to what the camera sees, and a wide one for everything else ----------
  // The sun's own map covers the part of the site that is in view (the whole plot from an orbit, a few tens of
  // metres round the eye on a walk or in a room) and moves in whole steps of its own texels, so edges do not crawl.
  // The second map (carried by the moon light, which gives no light of its own here) covers the neighbourhood and
  // only follows the sun and the scene, not the camera. After dark the same pair serves the moonlight.
  // (the large near map is some 130 MiB of graphics memory: the top effects tier only)
  const tier0 = ctx.fx || (narrow ? 'low' : 'high');
  const nearFor = (tier) => (narrow ? 1024 : tier === 'high' && renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048);
  let NEAR_MAP = nearFor(tier0); const FAR_MAP = narrow ? 1024 : 2048;
  const SH_D = 320, SH_FAR = 640;                    // light distance and depth range: every caster up-sun of the map is inside
  const spanP = Math.max(P.x[1] - P.x[0], P.z[1] - P.z[0]);
  const FAR_R = spanP * 2.4 + H;                    // half width of the wide map
  const siteC = new THREE.Vector3((P.x[0] + P.x[1]) / 2, 0, (P.z[0] + P.z[1]) / 2);
  const sitePts = []; for (const x of [P.x[0] - 5, P.x[1] + 5]) for (const y of [-0.5, H + 8]) for (const z of [P.z[0] - 5, P.z[1] + 5]) sitePts.push(new THREE.Vector3(x, y, z));
  const shDir = new THREE.Vector3(0.5, 0.7, 0.4).normalize(), shX = new THREE.Vector3(), shY = new THREE.Vector3(), shV = new THREE.Vector3(), shF = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const lastLook = center.clone();
  let fitS = 0, fitX = NaN, fitY = NaN, fitDir = null;
  if (shadows) {
    sun.shadow.mapSize.set(NEAR_MAP, NEAR_MAP); sun.shadow.map?.dispose(); sun.shadow.map = null;
    moon.castShadow = true; moon.shadow.mapSize.set(FAR_MAP, FAR_MAP);
    moon.shadow.autoUpdate = false; moon.shadow.needsUpdate = true;
    Object.assign(moon.shadow.camera, { left: -FAR_R, right: FAR_R, top: FAR_R, bottom: -FAR_R, near: 1, far: SH_FAR });
    moon.shadow.camera.updateProjectionMatrix();
    const texel = (2 * FAR_R) / FAR_MAP;
    moon.shadow.bias = -(texel * 0.7 + 0.01) / SH_FAR; moon.shadow.normalBias = Math.min(0.12, texel * 1.2);
  }
  function shadowTier(tier) {
    const n = nearFor(tier); if (!shadows || n === NEAR_MAP) return;
    NEAR_MAP = n; sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null;
    fitS = 0; fitX = NaN; renderer.shadowMap.needsUpdate = true;   // fitted again at the next frame, with the bias of the new texel
  }
  function fitShadow(cam, look) {
    if (!shadows) return;
    if (look) lastLook.copy(look);
    if (renderer.shadowMap.needsUpdate) moon.shadow.needsUpdate = true;   // the scene or the light changed: the wide map follows
    const turned = !fitDir || fitDir.distanceToSquared(shDir) > 1e-10;
    if (turned) {
      (fitDir = fitDir || new THREE.Vector3()).copy(shDir);
      moon.position.copy(siteC).addScaledVector(shDir, SH_D); moon.target.position.copy(siteC); moon.target.updateMatrixWorld();
      moon.shadow.needsUpdate = true;
    }
    shX.crossVectors(UP, shDir); if (shX.lengthSq() < 1e-10) shX.set(1, 0, 0); shX.normalize(); shY.crossVectors(shDir, shX);
    // the site, and a sphere round the near part of the view, both seen from the light
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of sitePts) { const x = p.dot(shX), y = p.dot(shY); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    // On foot (walking the ground floor, standing in a room) a sphere just ahead of the eye is small enough to be
    // worth following; so is a close orbit of a large site. Otherwise the whole site is the fit, and nothing is
    // redrawn as the camera moves. A sphere keeps its size as the view turns, so the texel grid stays put.
    const siteNeed = Math.max(x1 - x0, y1 - y0);
    const d = cam.position.distanceTo(lastLook);
    let r;
    if (d < 6) r = cam.near < 0.05 ? 14 : 24;
    else { const F = d * 1.6 + 10, t2 = Math.tan(cam.fov * D2R / 2) ** 2 * (1 + cam.aspect * cam.aspect); r = t2 >= 1 ? F * Math.sqrt(t2) : Math.hypot(F * (1 - t2) / 2, F * Math.sqrt(t2)); }
    if (2 * r < siteNeed * 0.7) {
      cam.updateMatrixWorld(); cam.getWorldDirection(shF);
      shV.copy(cam.position).addScaledVector(shF, r * 0.85);
      const bx = shV.dot(shX), by = shV.dot(shY);
      x0 = bx - r; x1 = bx + r; y0 = by - r; y1 = by + r;
    }
    // size from a ladder (with slack before it shrinks) and a centre on a coarse grid of whole texels: the map is
    // redrawn only when the view has moved on by a cell
    const need = (Math.max(x1 - x0, y1 - y0) * 1.03 + 0.8) / (1 - 1 / 32);
    let S = fitS; if (!(need <= S && need > S / 1.5)) S = Math.pow(1.2, Math.ceil(Math.log(need) / Math.log(1.2)));
    const cell = S / 32, cx = Math.round((x0 + x1) / 2 / cell) * cell, cy = Math.round((y0 + y1) / 2 / cell) * cell;
    if (!turned && S === fitS && cx === fitX && cy === fitY) return;
    fitS = S; fitX = cx; fitY = cy;
    sun.target.position.set(0, 0, 0).addScaledVector(shX, cx).addScaledVector(shY, cy).addScaledVector(shDir, siteC.dot(shDir));
    sun.position.copy(sun.target.position).addScaledVector(shDir, SH_D);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -S / 2, right: S / 2, top: S / 2, bottom: -S / 2, near: 1, far: SH_FAR });
    sun.shadow.camera.updateProjectionMatrix();
    const texel = S / NEAR_MAP;
    sun.shadow.bias = -(texel * 0.7 + 0.006) / SH_FAR; sun.shadow.normalBias = Math.max(0.008, Math.min(0.06, texel * 1.3));
    renderer.shadowMap.needsUpdate = true;
  }

  let info = { el: 0, az: 0, night: 0 };
  let interior = 0;   // 0..1: a furnished flat or floor is open
  function setTime(hour, doy) {
    const { el, az } = sunPosition(hour, doy);
    const a = az * D2R + north, e = el * D2R;
    dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    const lit = smooth(1.5, -4.5, el);               // lamps and windows come on through sunset
    const dark = smooth(-4, -15, el);                // the sky and the ambient light go last
    const twi = smooth(2.5, -3, el) * (1 - dark);    // blue hour
    const night = lit;
    const golden = 1 - smooth(4, 22, el);           // low sun: warm light, long shadows
    const day = 1 - Math.max(twi, dark);
    setNightBase(dark);                              // glazing opacity (its lights are all set again below)
    stars.visible = false;                           // the sky draws its own stars, behind the clouds
    glassNight.value = lit;
    // direct light: the sun at its true position; once it has set, the same light (and its shadows) is the moon, opposite
    const sunUp = smooth(-1.2, 5, el), sunK = sunUp * lerp(0.7, 1, smooth(2, 30, el));
    moonDir.set(-dir.x * 0.6, Math.max(0.8, -dir.y), -dir.z * 0.6).normalize();
    const moonK = el < -2.6 ? dark : 0;
    if (el < -2.6) { shDir.copy(moonDir); sun.intensity = 0.3 * moonK; sun.color.copy(MOONLIGHT); }
    else {
      shDir.copy(dir).setY(Math.max(dir.y, 0.03)).normalize();
      sun.intensity = lerp(4.4 * sunK, 3.0 * smooth(-1.5, 6, el) * (0.55 + 0.45 * smooth(5, 40, el)), interior);
      sun.color.copy(NOON).lerp(GOLD, golden).lerp(WARM, smooth(0.6, 1, golden));
    }
    moon.intensity = 0;   // it carries the wide shadow map only
    // sky light from above, and what the lit ground throws back up under soffits and chajjas
    hemi.intensity = 1;
    hemi.color.copy(SKY_DAY).lerp(SKY_GOLD, golden * day).lerp(SKY_TWI, twi).lerp(SKY_NIGHT, dark);
    bounce.copy(sun.color).multiplyScalar(sun.intensity * Math.max(shDir.y, 0)).add(hemi.color).multiply(GROUND_ALB);
    hemi.groundColor.copy(bounce).multiplyScalar(0.62);
    if (interior > 0) {
      const k = lerp(lerp(0.85, 0.45, twi), 0.2, dark) + (project.unitLight ? 0.05 : 0.35);   // flats without baked light get extra fill
      hemi.color.lerp(tmpC.copy(IN_DAY).lerp(IN_GOLD, golden * (1 - twi)).lerp(IN_TWI, twi).lerp(IN_NIGHT, dark).multiplyScalar(k), interior);
      hemi.groundColor.lerp(tmpC.set(0xb8a88e).lerp(tmpD.set(0x2a2f3d), Math.max(twi, dark)).lerp(tmpD.set(0x141a24), dark).multiplyScalar(k), interior);
    }
    // a little sky light from the side away from the sun gives the shaded faces some shape
    // (from either side of the sun's bearing, 80 degrees off it, not from opposite it: the sky is brightest round
    // the sun, so of two faces in shade the one turned more toward the sun's side is the brighter and the warmer,
    // and the building keeps its shape on the sides the sun does not reach)
    { const hl = Math.hypot(shDir.x, shDir.z) || 1, sx = shDir.x / hl, sz = shDir.z / hl, c80 = 0.174, s80 = 0.985;
      fill.position.copy(center).add(shV.set(sx * c80 - sz * s80, 0, sx * s80 + sz * c80).multiplyScalar(90).setY(50)); fill.target.position.copy(center); fill.target.updateMatrixWorld();
      fill2.position.copy(center).add(shV.set(sx * c80 + sz * s80, 0, -sx * s80 + sz * c80).multiplyScalar(90).setY(50)); fill2.target.position.copy(center); fill2.target.updateMatrixWorld(); }
    fill.color.copy(hemi.color).lerp(tmpC.copy(sun.color).multiplyScalar(0.9), (0.42 + 0.2 * golden * day) * (1 - dark));
    fill.intensity = lerp(lerp(0.74, 0.26, Math.max(twi, dark)), 0.07, interior);
    fill2.color.copy(fill.color); fill2.intensity = fill.intensity;
    // sky
    su.sunPosition.value.copy(dir);
    su.uTwi.value = twi; su.uNight.value = dark * 0.985;
    su.turbidity.value = lerp(6, 10, golden);
    su.uSunCol.value.copy(sun.color).multiplyScalar(el < -2.6 ? 0 : sunUp * lerp(0.55, 1, smooth(0, 14, el)));
    su.uMoonDir.value.copy(moonDir); su.uMoonCol.value.setRGB(0.80, 0.86, 1.0).multiplyScalar(dark);
    su.uCloudLit.value.setRGB(1.12, 1.1, 1.06).lerp(tmpC.setRGB(1.15, 0.74, 0.46), golden * day).lerp(tmpC.setRGB(0.46, 0.4, 0.5), twi).lerp(tmpC.setRGB(0.075, 0.085, 0.125), dark);
    su.uCloudShade.value.setRGB(0.5, 0.56, 0.67).lerp(tmpC.setRGB(0.36, 0.33, 0.43), golden * day).lerp(tmpC.setRGB(0.17, 0.2, 0.33), twi).lerp(tmpC.setRGB(0.028, 0.034, 0.06), dark);
    // haze: bluer away from the sun, warm and bright toward it; thicker in the low sun, thin and dark at night
    scene.fog.color.copy(HAZE_DAY).lerp(HAZE_GOLD, golden * day).lerp(HAZE_TWI, twi).lerp(HAZE_NIGHT, dark);
    su.uHazeSunCol.value.copy(HAZE_SUN_DAY).lerp(HAZE_SUN_GOLD, golden * day).lerp(HAZE_SUN_TWI, twi).lerp(HAZE_NIGHT, dark);
    su.uHazeW.value = lerp(0.55, 0.8, golden) * (1 - dark);
    su.uHazeK.value = lerp(lerp(12, 8, golden), 9, dark);
    scene.fog.density = 0.00065 * lerp(lerp(1, 1.25, golden), 0.7, dark);
    HAZE.sun[0] = dir.x; HAZE.sun[1] = dir.y; HAZE.sun[2] = dir.z; HAZE.sun[3] = su.uHazeW.value;
    HAZE.col[0] = su.uHazeSunCol.value.r; HAZE.col[1] = su.uHazeSunCol.value.g; HAZE.col[2] = su.uHazeSunCol.value.b; HAZE.col[3] = 1 / 70;
    // reflections: the ground of the baked surroundings in this hour's light
    envGroundMat.color.copy(bounce).multiplyScalar(1 / Math.PI);
    scene.environmentIntensity = lerp(lerp(lerp(0.55, 0.8, twi), 0.6, dark), lerp(lerp(0.75, 0.9, twi), 0.45, dark), interior);
    renderer.toneMappingExposure = lerp(lerp(lerp(lerp(0.86, 1.2, golden), 1.2, twi), 1.05, dark), lerp(lerp(0.82, 1.05, twi), 1.0, dark), interior);
    // surroundings after dark: warm-white lamps that light the ground and the lower floors, the stilt lit from inside
    headMat.emissiveIntensity = lit * 9; poolMat.opacity = lit * 0.3; haloMat.opacity = lit * 0.4;
    for (const l of streetLights) l.intensity = lit * 44;
    // the stilt: an even light from its ceiling fittings on everything under the building (the kit's pNight), and
    // one real light at its middle for some fall-off
    stiltLight.intensity = lit * 6;
    SU.uStilt.value.setRGB(1.0, 0.85, 0.66).multiplyScalar(0.36 * lit);
    lamp.intensity = lit * 9;
    groundMat.color.set(0xffffff);
    for (const m of nbMats) if (m.emissiveMap) m.emissiveIntensity = lit * 1.6;
    for (const m of nbMats) if (m.map) m.color.set(0xffffff);
    for (const m of nbMats) if (!m.map) m.color.set(0xb9b3a8);
    world.setTime({ lit, dark, twi, golden, dir, sunColor: sun.color, sunK: el < -2.6 ? 0 : sunK });
    post.setLit(lit);
    post.setSun?.(tmpV3.copy(dir), el < -2.6 ? 0 : sunUp, sun.color);
    post.setMood?.({ lit, dark, twi, golden, interior });
    bakeEnv(`${Math.round(el / 2)}:${Math.round(az / 15)}`);
    renderer.shadowMap.needsUpdate = true;
    fitShadow(camera);
    info = { el, az, night, hour, doy };
    dirty();
    return info;
  }
  const tmpV3 = new THREE.Vector3();

  // ---------- one floor picked out on the exterior ----------
  const bandMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const bandLine = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, fog: false });
  const band = new THREE.Group(); band.visible = false; scene.add(band);
  const bb = project.bounds;
  const bw = bb.x[1] - bb.x[0] + 0.9, bd = bb.z[1] - bb.z[0] + 0.9;
  const bandGeo = new THREE.BoxGeometry(bw, 1, bd);
  const bandMesh = new THREE.Mesh(bandGeo, bandMat); const bandEdges = new THREE.LineSegments(new THREE.EdgesGeometry(bandGeo), bandLine);
  band.add(bandMesh, bandEdges);
  band.position.set((bb.x[0] + bb.x[1]) / 2, 0, (bb.z[0] + bb.z[1]) / 2);
  function highlightLevel(y0, y1, color) {
    if (y0 == null) { band.visible = false; dirty(); return; }
    band.visible = true; band.scale.y = Math.max(0.3, y1 - y0); band.position.y = (y0 + y1) / 2;
    if (color) { bandMat.color.set(color); bandLine.color.set(color); }
    dirty();
  }

  const post = createPost(renderer, scene, camera, { tier: ctx.fx || (narrow ? 'low' : 'high'), hideFromAO: [pools, band], onTier: (t) => { shadowTier(t); ctx.onFx?.(t); dirty(); } });
  post.setSize(el.clientWidth || 1, el.clientHeight || 1);

  return {
    dress, prep, setTime, highlightLevel, update, fitShadow,
    render() { post.render(); }, resize(w, h) { post.setSize(w, h); }, setFx(t) { post.setTier(t); dirty(); }, get fx() { return post.tier; }, get fxDirect() { return !!post.direct; },
    setInterior(v) { if (Math.abs(v - interior) > 0.02) { interior = v; if (info.hour != null) setTime(info.hour, info.doy); } }, setContext(c) { context = c; },
    get info() { return info; },
    dispose() {
      scene.background = prevBg; scene.fog = prevFog; scene.remove(fill2); envRT?.dispose(); pmrem.dispose(); post.dispose();
      Object.values(texCache).forEach((t) => t.dispose());
      world.dispose();
      sky.geometry.dispose(); sky.material.dispose();
    },
  };
}
