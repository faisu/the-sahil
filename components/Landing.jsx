'use client';
// The landing page: a pitch to project developers. It shows pictures, panoramas, a pamphlet and clips made from
// the Krishna Kaveri model and sends the visitor into the live demonstration. It never downloads the 3D model
// itself: the hero is a still first and a short captured loop once the page is idle, so it is quick on a phone
// and needs no WebGL.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { SITE, hasContact } from '@/lib/site';
import { getProject } from '@/lib/projects';
import { WHAT, HOW, MORE_OUTPUTS, RANGE, FEATURES, HONEST } from '@/lib/landing';
import { stillUrl } from '@/lib/assetV.js';

const M = (f) => stillUrl(`/assets/media/${f}`);
const TIMES = [['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']];
const VIEWS = [['facade', 'From the road'], ['aerial', 'From above'], ['entrance', 'The entrance'], ['terrace', 'The terrace']];

// the three sizes the pitch covers, as elevations drawn to one scale
function RangeArt({ id }) {
  const floors = { bungalow: 1, mid: 6, tower: 14 }[id], w = { bungalow: 54, mid: 46, tower: 38 }[id], h = floors * 7 + (id === 'bungalow' ? 6 : 0), x = (80 - w) / 2, y = 112 - h;
  return (
    <svg className="lp-range-art" viewBox="0 0 80 120" aria-hidden="true">
      <line x1="4" y1="112" x2="76" y2="112" />
      {id === 'bungalow' && <path d={`M${x - 4} ${y + 6} L40 ${y - 6} L${x + w + 4} ${y + 6}`} />}
      <rect x={x} y={id === 'bungalow' ? y + 6 : y} width={w} height={id === 'bungalow' ? h - 6 : h} />
      {Array.from({ length: floors - 1 }, (_, i) => <line key={i} x1={x} x2={x + w} y1={112 - (i + 1) * 7} y2={112 - (i + 1) * 7} className="f" />)}
    </svg>
  );
}

export default function Landing() {
  const p = getProject(SITE.demo), demo = `/${SITE.demo}`;
  const root = useRef(null);
  const [loop, setLoop] = useState(null);        // the hero's captured loop is on (after the still, when the page is idle)
  const [tod, setTod] = useState('dusk'), [view, setView] = useState('facade');

  // the hero loop: asked for only when the page has come to rest, never on a data-saving connection or with reduced motion
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData) return undefined;
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1200));
    const id = idle(() => setLoop(matchMedia('(max-width: 700px)').matches ? 'hero-loop-sm.mp4' : 'hero-loop.mp4'), { timeout: 2500 });
    return () => (window.cancelIdleCallback || clearTimeout)(id);
  }, []);
  // sections come up as they are scrolled to
  useEffect(() => {
    const els = root.current?.querySelectorAll('.lp-rv') || [];
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) { els.forEach((e) => e.classList.add('in')); return undefined; }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);

  const c = SITE.contact;
  return (
    <main className="lp" ref={root}>
      {/* ---------- hero ---------- */}
      <section className="lp-hero" id="top">
        <div className="lp-hero-media">
          <picture>
            <source media="(max-width: 700px)" srcSet={M('hero-poster-sm.webp')} />
            <img src={M('hero-poster.webp')} alt={`${p.name}, the demonstration project, seen from the road`} fetchPriority="high" />
          </picture>
          {loop && <video className="lp-hero-vid" src={M(loop)} muted loop playsInline autoPlay preload="auto" aria-hidden="true" onCanPlay={(e) => e.currentTarget.classList.add('on')} />}
        </div>
        <div className="lp-hero-copy">
          <p className="lp-kicker">{SITE.name} · an AI-native company</p>
          <h1>Your drawings, turned into a place <em>people can walk through.</em></h1>
          <p className="lp-lede">We build immersive 3D experiences for real-estate projects, from a single-storey bungalow to a full multi-storey residential project. From that one 3D model come the web experience, the pamphlet, the video and whatever else the launch needs.</p>
          <div className="lp-actions">
            <Link className="lp-btn" href={`${demo}/showroom`}>Explore the live demo</Link>
            <Link className="lp-btn ghost" href={demo}>Take the guided tour</Link>
          </div>
        </div>
        <p className="lp-hero-cap"><i />Captured from the live model of {p.name}, our demonstration project</p>
      </section>

      {/* ---------- what we do ---------- */}
      <section className="lp-sec" id="what">
        <div className="lp-wrap">
          <p className="lp-kicker lp-rv">What we do</p>
          <h2 className="lp-rv">One 3D model of your project. <em>Every way to show it.</em></h2>
          <ol className="lp-what">
            {WHAT.map((w) => <li key={w.k} className="lp-rv"><b>{w.k}</b><h3>{w.title}</h3><p>{w.copy}</p></li>)}
          </ol>
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section className="lp-sec lp-dark" id="how">
        <div className="lp-wrap">
          <p className="lp-kicker lp-rv">How it works</p>
          <h2 className="lp-rv">Drawings in. Model. <em>Experiences out.</em></h2>
          <p className="lp-lede lp-rv">This is how the demonstration on this page was made. AI agents do the building at each step; a person directs the work and checks it against the drawings.</p>
          <ol className="lp-how">
            {HOW.map((s) => (
              <li key={s.n} className="lp-rv">
                <span className="n">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.copy}</p>
                <p className="ai"><b>Where AI does the work</b>{s.ai}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- one model, many outputs ---------- */}
      <section className="lp-sec" id="outputs">
        <div className="lp-wrap">
          <p className="lp-kicker lp-rv">One model, many outputs</p>
          <h2 className="lp-rv">Each of these was made from <em>the same model.</em></h2>
          <p className="lp-lede lp-rv">All of them are of {p.name}. Open any one.</p>

          <div className="lp-out">
            <article className="lp-card wide lp-rv">
              <Link href={`${demo}/showroom`} className="lp-shot"><img src={M('shot-showroom.webp')} alt="The 3D showroom: the building with its controls" loading="lazy" /><span className="lp-pill"><i />Live</span></Link>
              <div className="b"><p className="t">Web experience</p><h3>The 3D showroom</h3><p>The whole building in the browser: the exterior by day and night, every floor, twelve furnished flats, the ground floor on foot.</p><Link className="lp-link" href={`${demo}/showroom`}>Open the showroom →</Link></div>
            </article>
            <article className="lp-card lp-rv">
              <Link href={demo} className="lp-shot"><img src={M('shot-tour.webp')} alt="The guided tour: the building beside its story" loading="lazy" /><span className="lp-pill"><i />Live</span></Link>
              <div className="b"><p className="t">Web experience</p><h3>The guided tour</h3><p>A scroll-through story of the project for a first visit: arrival, the stack of floors, the plan, the flats.</p><Link className="lp-link" href={demo}>Take the tour →</Link></div>
            </article>
            <article className="lp-card lp-rv">
              <a href={M('krishna-kaveri-pamphlet.pdf')} className="lp-shot paper" target="_blank" rel="noopener"><img src={M('pamphlet-p1.webp')} alt="First page of the sample pamphlet" loading="lazy" /></a>
              <div className="b"><p className="t">Print</p><h3>A pamphlet</h3><p>A two-page A4 sample laid out from the model’s stills, floor plan and areas. Ready to print, or to send as a PDF.</p><a className="lp-link" href={M('krishna-kaveri-pamphlet.pdf')} target="_blank" rel="noopener">Open the PDF →</a></div>
            </article>

            <article className="lp-card wide lp-rv">
              <div className="lp-shot"><video src={M('walkthrough.mp4')} poster={M('walkthrough-poster.webp')} controls playsInline preload="none" aria-label="Walk-through clip: from the lift lobby into a flat" /></div>
              <div className="b"><p className="t">Video</p><h3>A walk-through clip</h3><p>From the lift to the flat’s door and into its rooms. Captured straight from the live model, with no editing.</p></div>
            </article>
            <article className="lp-card wide lp-rv">
              <div className="lp-shot still">
                <img key={`${view}-${tod}`} src={stillUrl(`/assets/img/kk/hero_${view}_${tod}.webp`)} alt={`${p.name}: rendered still, ${VIEWS.find((v) => v[0] === view)[1].toLowerCase()}, ${tod}`} loading="lazy" />
                <div className="lp-seg" role="group" aria-label="Time of day">{TIMES.map(([k, l]) => <button key={k} type="button" aria-pressed={tod === k} onClick={() => setTod(k)}>{l}</button>)}</div>
              </div>
              <div className="b"><p className="t">Rendered stills</p><h3>The same camera, any hour</h3><p>Path-traced pictures for brochures, hoardings and listings.</p>
                <div className="lp-seg line" role="group" aria-label="View">{VIEWS.map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div></div>
            </article>
            <article className="lp-card wide lp-rv">
              <Link href={`${demo}/showroom?unit=A&pos=1%2C1&floor=F03`} className="lp-shot pano" style={{ backgroundImage: `url(${stillUrl('/assets/img/kk/unit_A_pano_A5.webp')})` }} aria-label="A 360° room photo, panning. Open it in the showroom." />
              <div className="b"><p className="t">360° views</p><h3>Room panoramas</h3><p>Rendered 360° photos of the rooms, linked so a buyer steps from one to the next.</p><Link className="lp-link" href={`${demo}/showroom?unit=A&pos=1%2C1&floor=F03`}>Open a flat →</Link></div>
            </article>
            <div className="lp-more lp-rv">
              <p><b>Also possible from the same model</b>No sample of these on this page yet.</p>
              <ul>{MORE_OUTPUTS.map((m) => <li key={m}>{m}</li>)}</ul>
            </div>
          </div>

        </div>
      </section>

      {/* ---------- the range ---------- */}
      <section className="lp-sec lp-tint" id="range">
        <div className="lp-wrap">
          <p className="lp-kicker lp-rv">From a bungalow to a tower</p>
          <h2 className="lp-rv">The size of the project changes the number of sheets, <em>not the method.</em></h2>
          <ul className="lp-range">
            {RANGE.map((r) => (
              <li key={r.id} className={`lp-rv${r.demo ? ' demo' : ''}`}>
                <RangeArt id={r.id} />
                <h3>{r.title}</h3><p>{r.copy}</p>
                {r.demo ? <Link className="lp-link" href={`${demo}/showroom`}>See it live →</Link> : <span className="lp-note">Same pipeline · not shown here</span>}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ---------- the demo, feature by feature ---------- */}
      <section className="lp-sec" id="demo">
        <div className="lp-wrap">
          <p className="lp-kicker lp-rv">The demonstration</p>
          <h2 className="lp-rv">{p.name}, <em>feature by feature.</em></h2>
          <p className="lp-lede lp-rv">{p.type}. {p.place}. Each picture is a screenshot of the live showroom, and opens it at that point.</p>
          <ul className="lp-feat">
            {FEATURES.map((f) => (
              <li key={f.id} className={`lp-rv${f.tall ? ' tall' : ''}`}>
                <Link href={f.href}><figure><img src={M(`${f.img}.webp`)} alt={`Screenshot: ${f.title.toLowerCase()}`} loading="lazy" /></figure><h3>{f.title}</h3><p>{f.copy}</p></Link>
              </li>
            ))}
          </ul>
          <ul className="lp-honest lp-rv">{HONEST.map((h) => <li key={h}>{h}</li>)}</ul>
        </div>
      </section>

      {/* ---------- contact ---------- */}
      <section className="lp-sec lp-dark lp-cta" id="contact">
        <div className="lp-wrap">
          <p className="lp-kicker lp-rv">Start with your drawings</p>
          <h2 className="lp-rv">Send us the plan set. <em>See your project the way a buyer will.</em></h2>
          <p className="lp-lede lp-rv">Tell us what you are building and which drawings exist. We will tell you what can be made from them.</p>
          <div className="lp-actions lp-rv">
            {c.whatsapp && <a className="lp-btn" href={`https://wa.me/${c.whatsapp}`} target="_blank" rel="noopener">WhatsApp us</a>}
            {c.phone && <a className={`lp-btn${c.whatsapp ? ' ghost' : ''}`} href={`tel:${c.phone.replace(/\s/g, '')}`}>Call {c.phone}</a>}
            {c.email && <a className="lp-btn ghost" href={`mailto:${c.email}`}>{c.email}</a>}
            {!hasContact() && <p className="lp-todo">Contact details to be added</p>}
            <Link className="lp-btn ghost" href={`${demo}/showroom`}>Explore the live demo</Link>
          </div>
          {c.person && <p className="lp-person lp-rv">{c.person}</p>}
        </div>
      </section>

      <footer className="lp-foot">
        <div className="lp-wrap">
          <span className="lp-brand"><b>{SITE.name}</b></span>
          <span>{SITE.line}</span>
          <nav aria-label="The demonstration"><Link href={demo}>Guided tour</Link><Link href={`${demo}/showroom`}>3D showroom</Link><Link href={`${demo}/brochure`}>Pamphlet</Link></nav>
        </div>
      </footer>
    </main>
  );
}
