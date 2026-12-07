'use client';
// Twin on-screen thumbsticks for touch devices, as on a game pad: one ring in each bottom corner with a
// knob that follows the thumb. The host decides what they do (left moves or zooms, right looks or orbits):
// `onFrame({ lx, ly, rx, ry }, dt)` is called once a frame while a stick is off centre, each value in
// -1..1 (x to the right, y upwards), with a dead zone at the centre and eased in and out so a view never
// jerks. Each stick tracks its own finger, so both work at once. Nothing is drawn on a device with a
// mouse; `?sticks=1` in the address shows them anywhere (testing), `?sticks=0` hides them.
import { useEffect, useRef, useState } from 'react';

const DEAD = 0.14;        // centre of a stick that does nothing (share of its radius)
const EASE = 12;          // how fast the output follows the thumb (1/s)

export function useTouchDevice() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('sticks');
    if (q === '1' || q === '0') { setOn(q === '1'); return; }
    const mq = matchMedia('(hover: none) and (pointer: coarse)');
    const set = () => setOn(mq.matches && (navigator.maxTouchPoints || 0) > 0);
    set(); mq.addEventListener?.('change', set);
    return () => mq.removeEventListener?.('change', set);
  }, []);
  return on;
}

export default function ThumbSticks({ onFrame, onStart, left = 'Move', right = 'Look', hidden = false, className = '' }) {
  const touch = useTouchDevice();
  const box = useRef(null), fn = useRef({});
  fn.current = { onFrame, onStart };
  const show = touch && !hidden;

  useEffect(() => {
    const root = box.current; if (!root || !show) return;
    const sticks = [...root.querySelectorAll('.ts-stick')].map((el) => ({ el, knob: el.querySelector('.ts-knob'), id: null, tx: 0, ty: 0, x: 0, y: 0, cx: 0, cy: 0, R: 1 }));
    let raf = 0, t0 = 0;
    const tick = (t) => {
      const dt = Math.min(0.05, (t - t0) / 1000) || 0.016; t0 = t;
      const k = 1 - Math.exp(-EASE * dt); let live = false;
      for (const s of sticks) {
        s.x += (s.tx - s.x) * k; s.y += (s.ty - s.y) * k;
        if (s.id == null && Math.abs(s.x) < 0.004 && Math.abs(s.y) < 0.004) { s.x = 0; s.y = 0; } else live = true;
      }
      const [l, r] = sticks;
      if (l.x || l.y || r.x || r.y) fn.current.onFrame?.({ lx: l.x, ly: l.y, rx: r.x, ry: r.y }, dt);
      raf = live ? requestAnimationFrame(tick) : 0;
    };
    const run = () => { if (!raf) { t0 = performance.now(); raf = requestAnimationFrame(tick); } };
    const place = (s, e) => {
      let dx = (e.clientX - s.cx) / s.R, dy = (e.clientY - s.cy) / s.R;
      const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
      s.knob.style.transform = `translate(${dx * s.R}px, ${dy * s.R}px)`;
      // past the dead zone the push is rescaled to 0..1 and squared: fine control near the centre, full speed at the rim
      const mm = Math.min(1, m), a = mm <= DEAD ? 0 : ((mm - DEAD) / (1 - DEAD)) ** 2, n = mm > 0 ? a / mm : 0;
      s.tx = dx * n; s.ty = -dy * n;
    };
    const offs = [];
    const on = (el, ev, f, opt) => { el.addEventListener(ev, f, opt); offs.push(() => el.removeEventListener(ev, f, opt)); };
    for (const s of sticks) {
      const release = (e) => { if (e.pointerId !== s.id) return; s.id = null; s.tx = 0; s.ty = 0; s.knob.style.transform = ''; s.el.classList.remove('on'); };
      on(s.el, 'pointerdown', (e) => {
        if (s.id != null) return;
        e.preventDefault(); e.stopPropagation();
        const b = s.el.getBoundingClientRect(); s.cx = b.left + b.width / 2; s.cy = b.top + b.height / 2; s.R = b.width * 0.34;
        s.id = e.pointerId; s.el.setPointerCapture?.(e.pointerId); s.el.classList.add('on');
        fn.current.onStart?.(); place(s, e); run();
      });
      on(s.el, 'pointermove', (e) => { if (e.pointerId === s.id) { e.preventDefault(); place(s, e); } });
      on(s.el, 'pointerup', release); on(s.el, 'pointercancel', release); on(s.el, 'lostpointercapture', release);
      on(s.el, 'contextmenu', (e) => e.preventDefault());
    }
    return () => { cancelAnimationFrame(raf); offs.forEach((f) => f()); };
  }, [show]);

  if (!show) return null;
  return (
    <div className={`ts ${className}`} ref={box} aria-hidden="true">
      {[['l', left], ['r', right]].map(([side, label]) => (
        <div key={side} className={`ts-stick ts-${side}${label ? '' : ' off'}`}>
          <i className="ts-ring" /><i className="ts-knob" />{label && <span>{label}</span>}
        </div>
      ))}
    </div>
  );
}
