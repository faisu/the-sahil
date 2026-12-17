// A sample pamphlet for the demonstration project: two A4 pages laid out from the model's rendered stills and the
// figures in lib/projects.js. It prints as it shows; public/assets/media/krishna-kaveri-pamphlet.pdf is this page
// printed to PDF. It is a sample of an output, not the developer's sales document, and says so.
import Link from 'next/link';
import { getProject } from '@/lib/projects';
import { SITE } from '@/lib/site';
import { sqft } from '@/lib/showroom';
import { stillUrl } from '@/lib/assetV.js';
import './brochure.css';

const p = getProject('krishna-kaveri');
export const metadata = {
  title: `${p.name} · sample pamphlet | ${SITE.name}`,
  description: `A two-page sample pamphlet of ${p.name}, laid out from the 3D model’s rendered stills and areas.`,
  alternates: { canonical: '/krishna-kaveri/brochure' },
};
const img = (f) => stillUrl(`/assets/media/pamphlet_${f}.jpg`);

export default function Page() {
  return (
    <main className="br">
      <p className="br-bar">Sample pamphlet, made from the 3D model. <a href={stillUrl('/assets/media/krishna-kaveri-pamphlet.pdf')}>Open as PDF</a> · <Link href="/krishna-kaveri/showroom">3D showroom</Link> · <Link href="/">{SITE.name}</Link></p>

      <section className="br-page">
        <figure className="br-hero"><img src={img('hero_facade_day')} alt={`${p.name} from the road`} /></figure>
        <div className="br-head">
          <p className="k">{p.developer}</p>
          <h1>{p.name}</h1>
          <p className="tag">{p.tagline}</p>
          <p className="where">{p.place}</p>
        </div>
        <ul className="br-facts">{p.facts.map(([v, l]) => <li key={l}><b>{v}</b>{l}</li>)}</ul>
        <p className="br-blurb">{p.blurb}</p>
        <div className="br-pair">
          <figure><img src={img('hero_entrance_night')} alt="The entrance by night" /><figcaption>The entrance by night</figcaption></figure>
          <figure><img src={img('hero_aerial_day')} alt="From above" /><figcaption>Two wings around the inner chowk</figcaption></figure>
        </div>
        <p className="br-fine">Rendered from a 3D model built from the architect’s drawings. Indicative.</p>
      </section>

      <section className="br-page">
        <p className="k">The flats</p>
        <h2>{p.type.replace(/^.*· /, '')}</h2>
        <ul className="br-units">
          {p.units.map((u) => (
            <li key={u.id}>
              <figure><img src={img(`unit_${u.id}_living`)} alt={`${u.name}: the living room`} /></figure>
              <div>
                <h3>{u.name}</h3>
                <p className="area"><b>{u.carpet}</b><span>{sqft(u.carpet)} sq ft · carpet, as modelled</span></p>
                <p>{u.rooms}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="br-foot">
          <ul className="br-levels">{p.levels.map(([k, y, label]) => <li key={k}><b>{label}</b>+{y.toFixed(2)} m</li>)}</ul>
          <div>
            <p className="qr">See it in 3D<b>{SITE.url.replace(/^https?:\/\//, '')}/krishna-kaveri/showroom</b></p>
            <p className="br-fine">This is a sample pamphlet produced from the 3D model by {SITE.name} to show the output. It is not a sales document of the developer. The model is generated from the architect’s drawings and is indicative: finishes, furniture and colours are proposed, and specifications, layouts and areas are subject to the agreement and to the approval of the authorities.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
