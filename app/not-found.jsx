import Link from 'next/link';
export const metadata = { title: 'Page not found' };
export default function NotFound() {
  return (
    <main style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', padding: '2rem', textAlign: 'center', background: '#0f1b2d', color: '#eef2f7' }}>
      <div style={{ maxWidth: 460 }}>
        <p style={{ fontSize: '.7rem', letterSpacing: '.3em', textTransform: 'uppercase', opacity: 0.7 }}>404</p>
        <h1 style={{ fontFamily: 'var(--serif)', fontSize: 'clamp(2rem, 6vw, 3rem)', margin: '.6rem 0 1rem' }}>This page does not exist</h1>
        <p style={{ lineHeight: 1.6, opacity: 0.85 }}>The link may be old. The projects and their 3D showrooms are one step away.</p>
        <p style={{ marginTop: '1.6rem', display: 'flex', gap: '.8rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/" style={{ minHeight: 44, padding: '.6rem 1.6rem', borderRadius: 12, background: '#c97a2b', color: '#fff', fontWeight: 600, letterSpacing: '.12em', textTransform: 'uppercase', fontSize: '.72rem', display: 'inline-flex', alignItems: 'center' }}>All projects</Link>
          <Link href="/krishna-kaveri/showroom" style={{ minHeight: 44, padding: '.6rem 1.6rem', borderRadius: 12, border: '1px solid rgba(255,255,255,.3)', color: '#fff', letterSpacing: '.12em', textTransform: 'uppercase', fontSize: '.72rem', display: 'inline-flex', alignItems: 'center' }}>Krishna Kaveri showroom</Link>
        </p>
      </div>
    </main>
  );
}
