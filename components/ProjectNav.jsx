import Link from 'next/link';
import { PROJECT_LIST } from '@/lib/projects';

// Top bar for the GSAP project tours and the landing page. On a project tour it carries one action,
// the 3D showroom: the tour's steps are the dots at the side, the other projects are at its end.
export default function ProjectNav({ project = null }) {
  return (
    <nav className="nav gs-nav" aria-label="Primary">
      <Link className="brand" href="/">
        <span className="gs-mark">3D</span>
        <span className="gs-brandtxt"><b>{project ? project.name : 'Property showcase'}</b><small>{project ? project.developer : 'Virtual tours from the drawings'}</small></span>
      </Link>
      {!project && (
        <>
          <ul>{PROJECT_LIST.map((p) => <li key={p.slug}><Link href={p.href}>{p.name}</Link></li>)}</ul>
          <div className="gs-switch">
            {PROJECT_LIST.map((p) => (
              <Link key={p.slug} href={p.href} title={p.name}>{p.name.split(' ')[0] === 'The' ? p.name.split(' ')[1] : p.name.split(' ')[0]}</Link>
            ))}
          </div>
        </>
      )}
      <Link className="cta" href={project ? `${project.href}/showroom` : PROJECT_LIST[0].href}>{project ? 'Open the 3D showroom' : 'Start a tour'}</Link>
    </nav>
  );
}
