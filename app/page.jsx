import LandingNav from '@/components/LandingNav';
import Landing from '@/components/Landing';
import { SITE } from '@/lib/site';
import { stillUrl } from '@/lib/assetV.js';
import './landing.css';

const title = `${SITE.name} · immersive 3D experiences for real-estate projects, built from your drawings`;
const description = 'An AI-native company that turns a real-estate project’s drawings into an immersive 3D experience, from a single-storey bungalow to a multi-storey residential project. One 3D model, many outputs: web experience, stills, 360° views, pamphlets and video. See the live demonstration.';
export const metadata = {
  title, description,
  alternates: { canonical: '/' },
  openGraph: { type: 'website', url: '/', siteName: SITE.name, title, description, images: [{ url: stillUrl('/assets/media/og-landing.jpg'), width: 1200, height: 630, alt: 'A residential building rendered from its drawings, at dusk' }] },
  twitter: { card: 'summary_large_image', title, description, images: [stillUrl('/assets/media/og-landing.jpg')] },
};
export const viewport = { themeColor: '#0f1b2d', width: 'device-width', initialScale: 1 };

export default function Home() {
  return (
    <>
      <LandingNav />
      <Landing />
    </>
  );
}
