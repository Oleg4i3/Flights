import { getLinks } from '../atlas/localized';
import { L } from '../i18n';
import { specimenWiki, Taxa, WikiLink } from './Taxa';
import type { FlightTechnique, SpecimenConfig, StrokePhaseKind } from '../atlas/types';
import { shortName } from './ConvergenceStrip';
import { FunCard } from './FunCard';

interface SpecimenPassportProps {
  technique: FlightTechnique;
  specimen: SpecimenConfig;
  activePhaseKind: StrokePhaseKind;
  onCompare: (linkId: string) => void;
}

export function SpecimenPassport({
  technique,
  specimen,
  activePhaseKind,
  onCompare,
}: SpecimenPassportProps) {
  const links = getLinks().filter((l) => technique.specimens.some((s) => s.id === l.a || s.id === l.b));
  return (
    <section aria-labelledby="technique-heading" className="space-y-6">
      {/* Technique, Photorealistic Specimen Plate & Taxonomy Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500">
              <span className="font-mono-tabular font-semibold text-sky-700">
                {L('Тип', 'Type')} {technique.indexLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span><Taxa text={technique.groupUk} /></span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
              <span>{specimen.wingCountLabelUk}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{L('Реальна частота', 'Real frequency')}: {specimen.realHzRangeLabel}</span>
            </div>
          </div>

          <h2
            id="technique-heading"
            className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
            style={{ textWrap: 'balance' }}
          >
            {technique.titleUk}
          </h2>

          <div className="mt-4 border-t border-slate-100 pt-3.5 text-xs text-slate-600 sm:text-sm">
            <span className="font-semibold text-slate-800">
              {specimenWiki(specimen.id) ? <WikiLink title={specimenWiki(specimen.id)!}>{specimen.nameUk}</WikiLink> : specimen.nameUk}
            </span>
            <span className="mx-2 text-slate-300" aria-hidden="true">/</span>
            <span className="italic text-slate-700">
              <Taxa text={specimen.latinName} />
            </span>
            <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
            <span>
              <Taxa text={specimen.taxonomyUk} />
            </span>
          </div>

          <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{specimen.summaryUk}</p>
        </div>
      </div>

      <FunCard specimen={specimen} />

      {/* 3-Phase Kinematics Legend Strip matching PDF */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div
          className={`rounded-xl border p-4 transition-colors ${
            activePhaseKind === 'downstroke'
              ? 'border-red-300 bg-red-50/70'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-red-700">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs bg-red-600" aria-hidden="true" />
            <span>{L('1. Робочий хід', '1. Power stroke')}</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            {technique.phaseLabelsUk.downstroke}
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 transition-colors ${
            activePhaseKind === 'reversal'
              ? 'border-amber-300 bg-amber-50/70'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs bg-amber-600" aria-hidden="true" />
            <span>{L('2. Розворот профілю / вихори', '2. Profile reversal / vortices')}</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            {technique.phaseLabelsUk.reversal}
          </p>
        </div>

        <div
          className={`rounded-xl border p-4 transition-colors ${
            activePhaseKind === 'upstroke'
              ? 'border-blue-300 bg-blue-50/70'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs bg-blue-600" aria-hidden="true" />
            <span>{L('3. Зворотний хід / розвантаження', '3. Return stroke / unloading')}</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            {technique.phaseLabelsUk.upstroke}
          </p>
        </div>
      </div>

      {/* Взмах · крило · стабілізація — три ознаки, що визначають тип */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {[
          [L('Взмах', 'Stroke'), technique.strokeUk],
          [L('Крило та привід', 'Wing and drive'), technique.wingUk],
          [L('Стабілізація', 'Stabilization'), technique.stabilizationUk],
        ].map(([title, text]) => (
          <article key={title} className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-sky-900">{title}</h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{text}</p>
          </article>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="text-sm leading-relaxed text-slate-700">{technique.noteUk}</p>
        {links.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500">{L('Схоже рішення', 'Similar solution')}:</span>
            {links.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => onCompare(link.id)}
                className="rounded-full border-2 px-3 py-1 font-medium text-slate-800 hover:bg-slate-50"
                style={{ borderColor: link.color }}
              >
                {link.labelUk}: {shortName(technique.specimens.some((s) => s.id === link.a) ? link.b : link.a)} →
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
