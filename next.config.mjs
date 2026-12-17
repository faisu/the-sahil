import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// versions for lib/assetV.js: one per texture, one for all the rendered stills (the sub-folders of /assets/img)
// and the landing page's media (/assets/media)
const sha = (buf) => createHash('sha1').update(buf).digest('hex');
const texV = Object.fromEntries(readdirSync('public/assets/tex').filter((f) => f.endsWith('.webp')).sort().map((f) => [f.slice(0, -5), sha(readFileSync(join('public/assets/tex', f))).slice(0, 8)]));
const walk = (d) => readdirSync(d).sort().flatMap((f) => { const q = join(d, f); return statSync(q).isDirectory() ? walk(q) : [q]; });
const imgV = sha([...readdirSync('public/assets/img').sort().filter((f) => statSync(join('public/assets/img', f)).isDirectory()).map((d) => join('public/assets/img', d)), 'public/assets/media'].flatMap((d) => walk(d)).map((f) => f + sha(readFileSync(f))).join('|')).slice(0, 8);

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_TEX_V: JSON.stringify(texV), NEXT_PUBLIC_IMG_V: imgV },
  reactStrictMode: true,
  // the GLBs live in /private (never served statically); ship them with the route that encrypts them
  outputFileTracingIncludes: { '/api/scene/part/[name]': ['./private/models/**'] },
  async redirects() {
    // projects that are no longer hosted: their old addresses lead to the landing page (not permanent, they may return)
    return ['/sahil', '/sahil/:path*', '/units', '/mansouza', '/mansouza/:path*'].map((source) => ({ source, destination: '/', permanent: false }));
  },
  async headers() {
    return [
      {
        // brochure images never change without a new filename; textures and stills that are baked or rendered again
        // under the same name are asked for with a content version (lib/assetV.js)
        source: '/assets/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // ask AI crawlers not to train on or index the site's media
        source: '/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noai, noimageai' }],
      },
    ];
  },
};
export default nextConfig;
