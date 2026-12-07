import type { FlightTechnique, SpecimenConfig, StrokePhaseKind } from '../atlas/types';

interface SpecimenPassportProps {
  technique: FlightTechnique;
  specimen: SpecimenConfig;
  activePhaseKind: StrokePhaseKind;
}

export function SpecimenPassport({
  technique,
  specimen,
  activePhaseKind,
}: SpecimenPassportProps) {
  return (
    <section aria-labelledby="technique-heading" className="space-y-6">
      {/* Technique, Photorealistic Specimen Plate & Taxonomy Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500">
                <span className="font-mono-tabular font-semibold text-sky-700">
                  Техніка {technique.indexLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span>{technique.convergentGroupUk}</span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                <span>{specimen.wingCountLabelUk}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Реальна частота: {specimen.realHzRangeLabel}</span>
              </div>
            </div>

            <h2
              id="technique-heading"
              className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
              style={{ textWrap: 'balance' }}
            >
              {technique.titleUk}
            </h2>
            <p className="mt-1 text-sm text-slate-600">{technique.subtitleUk}</p>

            <div className="mt-4 border-t border-slate-100 pt-3.5 text-xs text-slate-600 sm:text-sm">
              <span className="font-semibold text-slate-800">{specimen.nameUk}</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">/</span>
              <span className="italic text-slate-700">{specimen.latinName}</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
              <span>{specimen.taxonomyUk}</span>
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{specimen.summaryUk}</p>
          </div>

          <figure className="w-full shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 md:w-64 lg:w-72">
            <img
              src={specimen.photoUrl}
              alt={`${specimen.nameUk} — ${specimen.latinName}`}
              referrerPolicy="no-referrer"
              className="aspect-[4/3] w-full object-contain"
            />
            <figcaption className="mt-1.5 text-center font-serif text-xs italic text-slate-700">
              {specimen.latinName}
            </figcaption>
          </figure>
        </div>
      </div>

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
            <span>1. Робочий хід</span>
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
            <span>2. Розворот профілю / вихори</span>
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
            <span>3. Зворотний хід / розвантаження</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            {technique.phaseLabelsUk.upstroke}
          </p>
        </div>
      </div>

      {/* 3-Column Biomechanical Passport */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-sky-900">Конструкція крила та привід</h3>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{technique.constructionUk}</p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-sky-900">Аеродинамічний принцип</h3>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{technique.aerodynamicsUk}</p>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-sky-900">Паралельна еволюція та особливості</h3>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-700">
            {technique.parallelEvolutionUk}
          </p>
        </article>
      </div>
    </section>
  );
}
