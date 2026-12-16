'use client';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import ThumbSticks from './ThumbSticks';

// 360° still of a room (equirectangular image on the inside of a sphere). Drag to look around,
// pinch or scroll to zoom. heading: degrees to turn the image so its centre column faces forward.
// links: other 360° views to step to, [{ key, label, dir: [dx, dz] }] (direction on the plan, three.js x and z); onGo(key)
export default function PanoView({ src, label, heading = 0, onClose, links = null, onGo = null, note = '360° still · drag to look around' }) {
  const el = useRef(null), stick = useRef(null), view = useRef({ yaw: 0, pitch: 0, fov: 72 }), linkEls = useRef({}), linksRef = useRef(links);
  linksRef.current = links;
  useEffect(() => {
    const box = el.current; if (!box) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    box.appendChild(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, 0.1, 100);
    const geo = new THREE.SphereGeometry(10, 64, 32); geo.scale(-1, 1, 1);
    const tex = new THREE.TextureLoader().load(src, () => { box.classList.add('ready'); draw(); });
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
    mesh.rotation.y = (heading * Math.PI) / 180; scene.add(mesh);
    let { yaw, pitch, fov } = view.current, alive = true; const v3 = new THREE.Vector3();   // the direction looked in is kept from one view to the next
    function draw() {
      if (!alive) return;
      camera.fov = fov; camera.updateProjectionMatrix();
      camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.updateMatrixWorld(); renderer.render(scene, camera);
      view.current = { yaw, pitch, fov };
      // the labels of the views to step to stand where those rooms are
      const w = box.clientWidth || 1, h = box.clientHeight || 1, shown = [];
      for (const l of linksRef.current || []) { const n = linkEls.current[l.key]; if (!n) continue;
        const dl = Math.hypot(l.dir[0], l.dir[1]) || 1; v3.set((l.dir[0] / dl) * 8, -1.1, (l.dir[1] / dl) * 8).project(camera);
        const on = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
        n.style.display = on ? '' : 'none'; if (on) shown.push([((v3.x + 1) / 2) * w, ((1 - v3.y) / 2) * h, n]); }
      // rooms that lie the same way would print over one another: each label that is close to one already placed goes a row lower
      shown.sort((p, q) => p[0] - q[0]); const placed = [];
      for (const [x, y, n] of shown) { let yy = y; while (placed.some((q) => Math.abs(q[0] - x) < 130 && Math.abs(q[1] - yy) < 40)) yy += 44; placed.push([x, yy]); n.style.transform = `translate(${x}px, ${yy}px) translate(-50%, -50%)`; }
    }
    const size = () => { const w = box.clientWidth || 1, h = box.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; draw(); };
    const ro = new ResizeObserver(size); ro.observe(box); size();
    const pts = new Map(); let pinch0 = 0, fov0 = fov;
    const down = (e) => { box.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); fov0 = fov; } };
    const move = (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { yaw += (e.clientX - p[0]) * 0.0022 * (fov / 72); pitch = Math.max(-1.3, Math.min(1.3, pitch + (e.clientY - p[1]) * 0.0022 * (fov / 72))); }
      else if (pts.size === 2) { const [a, b] = [...pts.values()]; fov = Math.max(35, Math.min(90, fov0 * pinch0 / Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])))); }
      draw();
    };
    const up = (e) => { pts.delete(e.pointerId); };
    // thumbsticks (touch): the right one looks around, the left one zooms
    stick.current = ({ ly, rx, ry }, dt) => { const k = 1.7 * dt * (fov / 72); yaw -= rx * k; pitch = Math.max(-1.3, Math.min(1.3, pitch + ry * k * 0.75)); fov = Math.max(35, Math.min(90, fov - ly * 45 * dt)); draw(); };
    const wheel = (e) => { e.preventDefault(); fov = Math.max(35, Math.min(90, fov + e.deltaY * 0.03)); draw(); };
    const key = (e) => { if (e.key === 'Escape') onClose?.(); else if (e.key === 'ArrowLeft') { yaw += 0.12; draw(); } else if (e.key === 'ArrowRight') { yaw -= 0.12; draw(); } };
    box.addEventListener('pointerdown', down); box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    box.addEventListener('wheel', wheel, { passive: false }); addEventListener('keydown', key);
    return () => { alive = false; ro.disconnect(); removeEventListener('keydown', key); geo.dispose(); tex.dispose(); mesh.material.dispose(); renderer.dispose(); renderer.domElement.remove(); };
  }, [src, heading, onClose]);
  return (
    <div className="sr-pano" role="dialog" aria-label={`360° view: ${label}`}>
      <div ref={el} className="cv" />
      <ThumbSticks className="sr-sticks" left="Zoom" right="Look" onFrame={(v, dt) => stick.current?.(v, dt)} />
      {links && links.map((l) => <button type="button" key={l.key} ref={(n) => { linkEls.current[l.key] = n; }} className="go" style={{ display: 'none' }} onClick={() => onGo?.(l.key)}>{l.label} ↑</button>)}
      <div className="cap"><b>{label}</b><small>{note}</small></div>
      <button type="button" className="x" onClick={onClose} aria-label="Close the 360° view">×</button>
    </div>
  );
}
