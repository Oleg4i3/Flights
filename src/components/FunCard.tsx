import { useEffect, useState } from 'react';
import { getFacts } from '../atlas/facts';
import { L } from '../i18n';
import type { SpecimenConfig } from '../atlas/types';

/** «Цікаво»: окрема картка, щоб теорія в паспорті лишалася серйозною */
export function FunCard({ specimen }: { specimen: SpecimenConfig }) {
  const facts = getFacts(specimen.id);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [specimen.id]);
  if (facts.length === 0) return null;
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5">
      <div className="text-xs font-semibold tracking-wide text-amber-800 uppercase">{L('Цікаво', 'Fun fact')}</div>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-800">{facts[index % facts.length]}</p>
      {facts.length > 1 && (
        <button
          type="button"
          onClick={() => setIndex((i) => (i + 1) % facts.length)}
          className="mt-2 text-xs font-medium text-amber-800 underline-offset-2 hover:underline"
        >
          {L('Ще факт', 'Another fact')} ({(index % facts.length) + 1}/{facts.length}) →
        </button>
      )}
    </div>
  );
}
