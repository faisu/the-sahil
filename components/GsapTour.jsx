'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { getProject, PROJECT_LIST } from '@/lib/projects';
import { createProjectStage } from '@/lib/projectStage';
import { sqft } from '@/lib/showroom';
import FinishStudio from '@/components/FinishStudio';
import { keyframes } from '@/lib/tourKeys';
import { stillUrl } from '@/lib/assetV.js';

gsap.registerPlugin(ScrollTrigger);

// Scroll-driven, GSAP-timed tour of a Dadamiya project. The 3D stage is fixed behind the page;
// each story section is a ScrollTrigger that scrubs the camera along an orbit between keyframes
// and drives the model state (cut-away level, exploded stack, furnished unit overlay, night).
// Panels, numbers and the progress rail are animated with GSAP as they enter.

const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function orbitLerp(a, b, t) {
  const look = lerp3(a.look, b.look, t);
  const da = [a.cam[0] - a.look[0], a.cam[1] - a.look[1], a.cam[2] - a.look[2]];
  const db = [b.cam[0] - b.look[0], b.cam[1] - b.look[1], b.cam[2] - b.look[2]];
  const ra = Math.max(.1, Math.hypot(da[0], da[2])), rb = Math.max(.1, Math.hypot(db[0], db[2]));
  let aa = Math.atan2(da[2], da[0]), ab = Math.atan2(db[2], db[0]);
  if (ab - aa > Math.PI) ab -= 2 * Math.PI; else if (aa - ab > Math.PI) ab += 2 * Math.PI;
  const ang = lerp(aa, ab, t), r = Math.exp(lerp(Math.log(ra), Math.log(rb), t)), h = lerp(da[1], db[1], t) * (r / lerp(ra, rb, t));
  return { look, cam: [look[0] + Math.cos(ang) * r, look[1] + h, look[2] + Math.sin(ang) * r], fov: lerp(a.fov || 38, b.fov || 38, t) };
}

export default function GsapTour({ slug }) {
  const project = getProject(slug);
  const root = useRef(null);
  const [stageApi, setStageApi] = useState(null);
  const [finishOn, setFinishOn] = useState(false);

  useEffect(() => {
    const p = project; if (!p) return;
    const el = root.current;
    const stageEl = el.querySelector('#gstage');
    const narrow = matchMedia('(max-width: 820px)').matches;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let stage;
    try { stage = createProjectStage(stageEl, p, { narrow }); }
    catch (e) {   // no WebGL: the brochure text stays readable over a rendered still
      if (!e.noWebGL) throw e;
      const still = p.stills ? stillUrl(`${p.stills.base}/hero_facade_day.webp`) : p.card;
      stageEl.style.cssText += `;background:#0f1b2d url(${still}) center/cover no-repeat`; stageEl.classList.add('ready');
      el.querySelector('.loader')?.classList.add('done'); const n = el.querySelector('.load-note'); if (n) n.textContent = 'This browser cannot show 3D: rendered view shown';
      return undefined;
    }
    setStageApi(stage);
    const K = keyframes({ ...p, H: stage.H });
    const sections = [...el.querySelectorAll('main > section[id], main > footer[id]')];
    const DEF = { explode: 0, cut: 0, focus: null, night: 0, unit: null, finish: 0 };
    const keys = sections.map((s) => ({ ...DEF, ...(K[s.id] || K.arrive), id: s.id }));
    // sections without a key hold the previous camera
    for (let i = 1; i < keys.length; i++) if (!K[sections[i].id]) keys[i] = { ...keys[i - 1], id: sections[i].id, night: keys[i - 1].night };

    const loader = el.querySelector('.loader i'), note = el.querySelector('.load-note'), prog = el.querySelector('.gs-prog i'), sticky = el.querySelector('.gs-sticky');
    stage.load(({ loaded, total }) => { if (loader && total) loader.style.width = `${Math.min(100, 100 * loaded / total)}%`; })
      .then(() => { stageEl.classList.add('ready'); loader?.parentElement.classList.add('done'); note?.classList.add('done'); })
      .catch((e) => { console.error(e); note && (note.textContent = 'The 3D model could not be loaded'); });
    // the furnished flats are 2–3 MB each. On a wide screen they start at once; on a phone, or with data saver on,
    // they wait until the first section that shows them is two screens away
    const lazy = narrow || !!navigator.connection?.saveData;
    let unitsAsked = false;
    const askUnits = () => { if (unitsAsked) return; unitsAsked = true; for (const u of p.units || []) stage.loadUnit(u.id).catch(() => {}); };
    const firstFlat = sections.find((s) => { const k = K[s.id]; return k && (k.finish || k.unit); });
    const lazySt = lazy && firstFlat ? ScrollTrigger.create({ trigger: firstFlat, start: 'top 300%', once: true, onEnter: askUnits }) : null;
    if (!lazySt) askUnits();

    // ---- camera + model state scrubbed per section ----
    const cur = { t: 0 };   // global progress in section units
    const apply = (gi) => {
      const i = Math.max(0, Math.min(keys.length - 1, Math.floor(gi))), f = gi - i;
      const a = keys[i], b = keys[Math.min(keys.length - 1, i + 1)];
      const s = f < 0.5 ? 0 : (f - 0.5) * 2;   // hold the first half of a section, move during the second
      const e = s * s * (3 - 2 * s);
      let cam;
      if (a.orbit && b.orbit && a.unit === b.unit) cam = a;
      else cam = orbitLerp(a, b, e);
      // inside a unit section the camera orbits slowly around the furnished unit
      const ob = f < 0.5 ? a : b;
      if (ob.orbit && (f < 0.5 ? true : e > 0.95)) {
        const ang = (f < 0.5 ? f : f - 1) * Math.PI * 0.9 + Math.PI * 0.25;
        cam = { cam: [ob.orbit.c[0] + Math.cos(ang) * ob.orbit.r, ob.orbit.c[1] + ob.orbit.h, ob.orbit.c[2] + Math.sin(ang) * ob.orbit.r], look: ob.orbit.c, fov: ob.fov };
      }
      stage.setCamera(cam.cam, cam.look, cam.fov);
      const unit = e < 0.5 ? a.unit : b.unit;
      const unitAlpha = a.unit === b.unit ? (a.unit ? 1 : 0) : (a.unit ? Math.max(0, 1 - e * 2) : Math.max(0, e * 2 - 1));
      const focus = e < 0.5 ? a.focus : b.focus;
      stage.set({
        explode: lerp(a.explode, b.explode, e), cut: lerp(a.cut, b.cut, e), focus,
        unit, unitAlpha, buildingAlpha: 1 - unitAlpha, finish: lerp(a.finish, b.finish, e),
      });
      // the finished-floor tools appear while the tour holds on the floor stop
      setFinishOn(!!a.finish && e < 0.02);
      stage.setNight(lerp(a.night, b.night, e));
    };
    const st = ScrollTrigger.create({
      trigger: el.querySelector('main'), start: 'top top', end: 'bottom bottom', scrub: reduced ? false : 0.6,
      onUpdate: (self) => { if (prog) prog.style.transform = `scaleX(${self.progress})`; sticky?.classList.toggle('off', self.progress < 0.04 || self.progress > 0.93); const gi = self.progress * (sections.length - 1); gsap.to(cur, { t: gi, duration: reduced ? 0 : 0.35, overwrite: true, ease: 'power2.out', onUpdate: () => apply(cur.t) }); },
    });
    apply(0);

    // ---- panel reveals, counters, rail ----
    const ctx = gsap.context(() => {
      gsap.utils.toArray('.gs-rv').forEach((node) => {
        gsap.fromTo(node, { y: 36, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: node, start: 'top 88%', toggleActions: 'play none none reverse' } });
      });
      gsap.utils.toArray('.gs-num').forEach((n) => {
        const target = parseFloat(n.dataset.n), dec = (n.dataset.n.split('.')[1] || '').length;
        const o = { v: 0 }; if (reduced) return;   // the real figure is already in the page
        gsap.to(o, { v: target, duration: 1.6, ease: 'power2.out', scrollTrigger: { trigger: n, start: 'top 90%' }, onUpdate: () => { n.textContent = o.v.toFixed(dec); } });
      });
      // hero intro
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.from('.gs-hero .gs-line', { yPercent: 110, duration: 1.1, stagger: 0.12 }, 0.2)
        .from('.gs-hero .gs-sub', { y: 20, autoAlpha: 0, duration: 0.8 }, 0.8)
        .from('.gs-hero .gs-fact', { y: 24, autoAlpha: 0, duration: 0.7, stagger: 0.1 }, 1.0)
        .from('.gs-hero .cue', { autoAlpha: 0, duration: 0.8 }, 1.4);
      // progress rail
      const dots = [...el.querySelectorAll('.gs-rail a')];
      sections.forEach((s, i) => {
        ScrollTrigger.create({ trigger: s, start: 'top 50%', end: 'bottom 50%', onToggle: (self) => { if (self.isActive) { dots.forEach((d, j) => d.classList.toggle('on', j === i)); document.body.classList.toggle('night', keys[i].night > 0.5); } } });
      });
      // panel parallax: the brochure column drifts slightly slower than the page
      gsap.utils.toArray('.gs-panel .body').forEach((body) => {
        gsap.fromTo(body, { y: narrow ? 0 : 40 }, { y: narrow ? 0 : -40, ease: 'none', scrollTrigger: { trigger: body.closest('section'), start: 'top bottom', end: 'bottom top', scrub: true } });
      });
    }, el);

    return () => { st.kill(); lazySt?.kill(); ctx.revert(); stage.dispose(); setStageApi(null); document.body.classList.remove('night'); };
  }, [project]);

  if (!project) return null;
  const p = project;
  const next = PROJECT_LIST[(PROJECT_LIST.findIndex((x) => x.slug === p.slug) + 1) % PROJECT_LIST.length];
  const steps = p.story;

  return (
    <div ref={root} className="gs" style={{ '--accent': p.accent }}>
      <div className="loader"><i /></div>
      <div className="load-note">Loading 3D model</div>
      <div id="gstage" className="stage" role="img" aria-label={`3D model of ${p.name}. Drag to look around.`} />
      <div className="hint"><span className="h-drag">Drag to look around</span><span className="h-swipe">Swipe sideways to look around</span><span className="h-scroll">Scroll to tour</span></div>
      {p.finish && <FinishStudio project={p} stage={stageApi} active={finishOn} />}
      <div className="gs-prog" aria-hidden="true"><i /></div>
      <Link className="gs-sticky off" href={`${p.href}/showroom`}>Open the 3D showroom →</Link>
      <nav className="gs-rail" aria-label="Tour steps">
        <a href="#cover" className="on" title="Start" />
        {steps.map((s) => <a key={s.id} href={`#${s.id}`} title={s.title} />)}
        <a href="#contact" title="Contact" />
      </nav>

      <main>
        <section id="cover" className="sec cover gs-hero" data-title={p.name}>
          <div className="inner">
            <p className="gs-sub kicker">{p.developer} · {p.place}</p>
            <h1 className="hero"><span className="gs-clip"><span className="gs-line">{p.name.split(' ')[0]}</span></span><span className="gs-clip"><em className="gs-line">{p.name.split(' ').slice(1).join(' ') || p.tagline.split(',')[0]}</em></span></h1>
            <p className="gs-sub where">{p.tagline} · {p.type}</p>
            <ul className="facts" aria-label="At a glance">
              {p.facts.map(([v, l]) => <li key={l} className="gs-fact"><b>{v}</b>{l}</li>)}
            </ul>
            <p className="gs-sub copy">{p.blurb}</p>
          </div>
          <a className="cue" href={`#${steps[0].id}`}>Scroll to start the tour <i /></a>
        </section>

        {steps.map((s, i) => {
          const unit = s.unit ? p.units.find((u) => u.id === s.unit) : null;
          return (
            <section key={s.id} id={s.id} className={`sec split gs-panel${s.id === 'night' ? ' nightsec' : ''}`} data-title={s.title}>
              <div className="panel">
                <div className="logo-top"><span className="gs-brand">{p.name}</span><span className="step">{s.step}</span></div>
                <div className="body">
                  <p className="kicker gs-rv">{s.kicker}</p>
                  <h2 className="display sm gs-rv">{s.title}</h2>
                  {unit ? (
                    <>
                      <p className="copy gs-rv">{unit.name}. {unit.rooms}.</p>
                      <ul className="gs-stats gs-rv">
                        <li><b><span className="gs-num" data-n={parseFloat(unit.carpet)}>{parseFloat(unit.carpet)}</span> m²</b>carpet (modelled) · {sqft(unit.carpet)} sq ft</li>
                        <li><b>{p.levels.filter((l) => /^F/.test(l[0])).length}</b>floors with this unit</li>
                      </ul>
                      <p className="copy small gs-rv">Furnished from the architect’s furniture and electrical drawing: every bed, wardrobe, sofa, dining set, kitchen platform, sanitary fitting, fan, downlight, switch board, socket and AC point sits where the drawing puts it. Scroll slowly to orbit the flat.</p>
                    </>
                  ) : <p className="copy gs-rv">{s.copy}</p>}
                  {s.id === 'floor' && p.finish && (
                    <p className="copy small gs-rv fs-tip">{p.finish.copies ? `All ${p.units.length * p.finish.copies.length} flats furnished. ` :'Finished in oak and warm white. '}Tap a pin for room sizes, drag the before/after divider to compare the CAD linework with the finished floor, or open the floor specs.</p>
                  )}
                  {s.id === 'stack' && (
                    <ul className="gs-levels gs-rv">
                      {[...p.levels].reverse().map(([k, y, label]) => <li key={k}><b>{label}</b><span>+{y.toFixed(2)} m</span></li>)}
                    </ul>
                  )}
                </div>
                <div className="logo-bot"><span className="gs-dev">{p.developer}</span></div>
              </div>
            </section>
          );
        })}

        <footer id="contact" className="footer gs-footer" data-title="Contact">
          <div className="wrap">
            <p className="kicker" style={{ color: 'var(--accent)' }}>{p.developer}</p>
            <h2 className="display sm">{p.name}</h2>
            <p className="tag">{p.place}</p>
            <ul className="facts" style={{ justifyContent: 'center', margin: '1.5rem 0' }}>{p.facts.map(([v, l]) => <li key={l}><b>{v}</b>{l}</li>)}</ul>
            <div className="gs-next">
              <Link className="cta" href={`${p.href}/showroom`}>Explore in the 3D showroom</Link>
              <Link className="ghost" href={next.href}>Next project: {next.name} →</Link>
            </div>
            <p className="disclaimer">The 3D model is generated from the architect’s AutoCAD drawings (plans, section and elevations) and furnished from the furniture and electrical layout; it is indicative. Specifications, layouts and areas are subject to the agreement and to approval of the authorities. Furniture: Poly Haven and Kenney (CC0).</p>
            <p className="fine">Virtual tour · {p.name} · {p.developer}</p>
          </div>
        </footer>
      </main>
    </div>
  );
}
