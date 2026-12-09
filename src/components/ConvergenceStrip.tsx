import { getLinks, getTechniques } from '../atlas/localized';
import { L } from '../i18n';
import type { SpecimenId } from '../atlas/types';

export const getSpecimens = () => new Map(getTechniques().flatMap((t) => t.specimens.map((s) => [s.id, s] as const)));

export const shortName = (id: SpecimenId) => getSpecimens().get(id)!.nameUk.split(' (')[0];

interface ConvergenceStripProps {
  activeLinkId: string | null;
  onSelect: (id: string | null) => void;
}

/** Зв'язки між далекими видами: два фото, з'єднані лінією свого кольору */
export function ConvergenceStrip({ activeLinkId, onSelect }: ConvergenceStripProps) {
  const specimens = getSpecimens();
  return (
    <section aria-labelledby="links-heading">
      <h2 id="links-heading" className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {L('Далекі види, схоже рішення — натисніть, щоб порівняти поруч', 'Distant species, similar solution: click to compare side by side')}
      </h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {getLinks().map((link) => {
          const active = link.id === activeLinkId;
          const photo = (id: SpecimenId) => (
            <figure className="w-[84px] shrink-0 text-center">
              <img
                src={specimens.get(id)!.photoUrl}
                alt=""
                className="mx-auto h-14 w-14 rounded-full border-2 bg-white object-cover"
                style={{ borderColor: link.color }}
              />
              <figcaption className="mt-1 text-[11px] leading-tight text-slate-600">{shortName(id)}</figcaption>
            </figure>
          );
          return (
            <button
              key={link.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(active ? null : link.id)}
              className="flex items-start rounded-xl border bg-white p-2.5 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-sky-600"
              style={active ? { borderColor: link.color, boxShadow: `0 0 0 2px ${link.color}` } : { borderColor: '#e2e8f0' }}
            >
              {photo(link.a)}
              <span className="relative mx-1 flex h-14 flex-1 items-center justify-center">
                <span className="absolute inset-x-0 top-1/2 h-0.5" style={{ backgroundColor: link.color }} />
                <span
                  className="relative rounded-full border bg-white px-2 py-0.5 text-center text-[11px] font-semibold leading-tight text-slate-800"
                  style={{ borderColor: link.color }}
                >
                  {link.labelUk}
                </span>
              </span>
              {photo(link.b)}
            </button>
          );
        })}
      </div>
    </section>
  );
}
