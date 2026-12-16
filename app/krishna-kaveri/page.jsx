import ProjectNav from '@/components/ProjectNav';
import GsapTour from '@/components/GsapTour';
import { getProject } from '@/lib/projects';

const p = getProject('krishna-kaveri');
export const metadata = {
  title: `${p.name} — 3D virtual tour | ${p.developer}`,
  description: `${p.blurb}`,
  alternates: { canonical: '/krishna-kaveri' },
  openGraph: { type: 'website', url: '/krishna-kaveri', siteName: p.developer, title: `${p.name}: 3D virtual tour`, description: `${p.tagline}. ${p.type}, ${p.place}. Indicative 3D model built from the architect’s drawings.`, images: [{ url: '/assets/img/kk/og.jpg', width: 1200, height: 630, alt: `${p.name}: rendered view of the building from the road` }] },
  twitter: { card: 'summary_large_image', images: ['/assets/img/kk/og.jpg'] },
};

export default function Page() {
  return (
    <>
      <ProjectNav project={p} />
      <GsapTour slug="krishna-kaveri" />
    </>
  );
}
