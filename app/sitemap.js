// The public pages, for search engines. The model API is not listed (robots.js turns crawlers away from it).
import { SITE } from '@/lib/site';
const PAGES = ['/', '/krishna-kaveri', '/krishna-kaveri/showroom', '/krishna-kaveri/brochure'];

export default function sitemap() {
  return PAGES.map((path) => ({ url: `${SITE.url}${path === '/' ? '' : path}`, changeFrequency: 'monthly', priority: path === '/' ? 1 : /showroom/.test(path) ? 0.8 : 0.7 }));
}
