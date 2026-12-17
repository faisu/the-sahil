import Link from 'next/link';
import { SITE } from '@/lib/site';

// Top bar of a project's guided tour. It carries one action, the 3D showroom: the tour's steps are the dots at
// the side. The mark leads back to the landing page.
export default function ProjectNav({ project = null }) {
  return (
    <nav className="nav gs-nav" aria-label="Primary">
      <Link className="brand" href="/">
        <span className="gs-mark">3D</span>
        <span className="gs-brandtxt"><b>{project ? project.name : SITE.name}</b><small>{project ? project.developer : SITE.line}</small></span>
      </Link>
      <Link className="cta" href={project ? `${project.href}/showroom` : `/${SITE.demo}`}>{project ? 'Open the 3D showroom' : 'Start a tour'}</Link>
    </nav>
  );
}
