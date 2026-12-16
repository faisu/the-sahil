'use client';
// Shown when a page throws while rendering or in an effect (for example a browser that cannot start the 3D view).
export default function Error({ reset }) {
  return (
    <main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', padding: '2rem', textAlign: 'center', background: '#0f1b2d', color: '#eef2f7' }}>
      <div style={{ maxWidth: 460 }}>
        <p style={{ fontSize: '.7rem', letterSpacing: '.3em', textTransform: 'uppercase', opacity: 0.7 }}>Something went wrong</p>
        <h1 style={{ fontFamily: 'var(--serif)', fontSize: 'clamp(2rem, 6vw, 3rem)', margin: '.6rem 0 1rem' }}>This page could not be shown</h1>
        <p style={{ lineHeight: 1.6, opacity: 0.85 }}>The 3D view did not start in this browser. Try again, or open the page in a current version of Chrome or Safari.</p>
        <p style={{ marginTop: '1.6rem', display: 'flex', gap: '.8rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => reset()} style={{ minHeight: 44, padding: '.6rem 1.6rem', borderRadius: 12, background: '#c97a2b', color: '#fff', fontWeight: 600, letterSpacing: '.12em', textTransform: 'uppercase', fontSize: '.72rem' }}>Try again</button>
          <a href="/" style={{ minHeight: 44, padding: '.6rem 1.6rem', borderRadius: 12, border: '1px solid rgba(255,255,255,.3)', color: '#fff', letterSpacing: '.12em', textTransform: 'uppercase', fontSize: '.72rem', display: 'inline-flex', alignItems: 'center' }}>All projects</a>
        </p>
      </div>
    </main>
  );
}
