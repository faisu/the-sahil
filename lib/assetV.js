// Addresses of the showroom's textures and rendered stills, each with a version taken from the file's contents at
// build time (next.config.mjs). /assets is served as immutable, and these files keep their names when they are baked
// or rendered again: without the version a returning browser pairs its stored copy with a newer model. The baked
// shading (<tag>_ao) is the one that shows it worst, since its layout is repacked on every bake.
const TEX = JSON.parse(process.env.NEXT_PUBLIC_TEX_V || '{}');
const IMG = process.env.NEXT_PUBLIC_IMG_V || '';
export const texUrl = (name) => `/assets/tex/${name}.webp${TEX[name] ? '?v=' + TEX[name] : ''}`;
export const stillUrl = (url) => (IMG ? `${url}?v=${IMG}` : url);
