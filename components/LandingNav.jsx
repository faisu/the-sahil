import Link from 'next/link';
import { SITE } from '@/lib/site';

export default function LandingNav() {
  return (
    <header className="lp-nav">
      <Link className="lp-brand" href="/" aria-label={`${SITE.name}: home`}><b>{SITE.name}</b></Link>
      <nav aria-label="On this page">
        <a href="#what">What we do</a>
        <a href="#how">How it works</a>
        <a href="#outputs">Outputs</a>
        <a href="#demo">The demo</a>
        <a href="#contact">Contact</a>
      </nav>
      <Link className="lp-btn sm" href={`/${SITE.demo}/showroom`}>Explore the live demo</Link>
    </header>
  );
}
