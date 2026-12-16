import Showroom from '@/components/Showroom';
import { getProject } from '@/lib/projects';
import '../../showroom.css';

const p = getProject('krishna-kaveri');
export const metadata = {
  title: `${p.name} — 3D showroom | ${p.developer}`,
  description: `Walk through ${p.name} in 3D: the exterior by day and night, every floor, twelve furnished flats you can walk inside, and the ground floor on foot.`,
  alternates: { canonical: '/krishna-kaveri/showroom' },
  openGraph: { type: 'website', url: '/krishna-kaveri/showroom', siteName: p.developer, title: `${p.name}: walk through it in 3D`, description: `${p.tagline}. ${p.type}, ${p.place}. Indicative 3D model built from the architect’s drawings.`, images: [{ url: '/assets/img/kk/og.jpg', width: 1200, height: 630, alt: `${p.name}: rendered view of the building from the road` }] },
  twitter: { card: 'summary_large_image', images: ['/assets/img/kk/og.jpg'] },
};
export const viewport = { themeColor: '#0f1b2d', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function Page() {
  return <Showroom slug="krishna-kaveri" />;
}
