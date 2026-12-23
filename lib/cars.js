// Parked cars of the real look: six CC0 car models (Mint free 3D models, see Dadamiya/assets_cc0/mint_cars/SOURCE.md)
// stand in the bays of the stilt plan in place of the low-poly kit cars that are part of the building model.
// The kit cars stay in the scene, undrawn, so the walk maps still go round them; project.carSpots lists the bays
// ([x, z, heading], heading = the way the bonnet points, radians from +x towards +z) as read from the building model.
// One InstancedMesh per model. Wide screens only: phones keep the kit cars.
import * as THREE from 'three';

// file, length on the ground (m), front: the end of the model's long axis the bonnet is at (+1 = +z, -1 = -z)
const MODELS = [
  ['beige_hatchback', 3.85, 1], ['green_sedan', 4.3, 1], ['black_suv', 4.35, 1],
  ['blue_hatchback', 3.8, 1], ['beige_sedan', 4.3, 1], ['nineties_family_sedan', 4.35, 1],
];
const V = '1';   // bump when the files change: /assets is served as immutable

export function createCars({ parent, loader, project, shadows, renderer, camera, scene, dirty }) {
  const spots = project.carSpots || [];
  const group = new THREE.Group(); group.name = 'RealCars'; group.visible = false; group.userData.noWalk = true;
  parent.add(group);
  const mats = [];
  let ready = false, gone = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3();
  const promise = Promise.all(MODELS.map(async ([file, len, front], mi) => {
    const mine = spots.map((sp, i) => [sp, i]).filter(([, i]) => (i * 5 + (i >> 2)) % MODELS.length === mi);   // mixed, the same every visit
    if (!mine.length) return;
    const gltf = await loader.loadAsync(`/assets/models/cars/${file}.glb?v=${V}`);
    if (gone) return;
    let src = null; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
    const geo = src.geometry.clone().applyMatrix4(src.matrixWorld); geo.computeBoundingBox();
    const bb = geo.boundingBox, k = len / (bb.max.z - bb.min.z);
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);   // stands on y = 0, centred in plan
    const mat = src.material; mat.envMapIntensity = 1.0; mat.userData.noWalk = true; mats.push(mat);
    const im = new THREE.InstancedMesh(geo, mat, mine.length);
    mine.forEach(([[x, z, head]], j) => {
      q.setFromAxisAngle(up, Math.PI / 2 - head + (front < 0 ? Math.PI : 0));   // local +z -> (cos head, 0, sin head)
      m4.compose(p.set(x, project.carY ?? 0.15, z), q, s.setScalar(k)); im.setMatrixAt(j, m4);
    });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.computeBoundingBox();
    im.castShadow = shadows; im.receiveShadow = shadows; im.userData.noWalk = true;
    group.add(im);
  })).then(async () => {
    if (gone || !group.children.length) return;
    // programs and textures before first sight, so that the swap is not a long frame
    const was = group.visible; group.visible = true;
    try { await renderer.compileAsync(group, camera, scene); for (const m of mats) for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) renderer.initTexture(t); } catch (e) { /* the first frame compiles instead */ }
    group.visible = was; ready = true; dirty();
  }).catch((e) => { console.warn('cars: models not loaded, keeping the kit cars', e); });
  return {
    group, promise,
    get ready() { return ready; },
    setVisible(v) { if (group.visible !== v) { group.visible = v; } },
    dispose() { gone = true; group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); for (const m of mats) { m.map?.dispose(); m.normalMap?.dispose(); m.roughnessMap?.dispose(); m.dispose(); } group.removeFromParent(); },
  };
}
