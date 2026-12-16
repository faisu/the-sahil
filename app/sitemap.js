// The public pages, for search engines. The model API is not listed (robots.js turns crawlers away from it).
const BASE = process.env.NEXT_PUBLIC_SITE_URL || 'https://the-sahil.vercel.app';
const PAGES = ['/', '/sahil', '/sahil/units', '/krishna-kaveri', '/krishna-kaveri/showroom', '/mansouza', '/mansouza/showroom'];

export default function sitemap() {
  return PAGES.map((path) => ({ url: `${BASE}${path === '/' ? '' : path}`, changeFrequency: 'monthly', priority: path === '/' ? 1 : /showroom|units/.test(path) ? 0.7 : 0.8 }));
}
