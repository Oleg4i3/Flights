import { Eye, EyeOff, Pause, Play, RotateCcw } from 'lucide-react';
import { computeSlowdownFactor, formatSlowdownUk } from '../atlas/kinematics';
import type {
  CameraPreset,
  FlightModeOption,
  SpecimenConfig,
  StrokePhaseKind,
} from '../atlas/types';

interface StageSpeciesPanelProps {
  specimens: SpecimenConfig[];
  activeSpecimen: SpecimenConfig;
  onSelectSpecimen: (specimen: SpecimenConfig) => void;
  mode: FlightModeOption;
  onChangeMode: (mode: FlightModeOption) => void;
}

interface StageControlPanelProps {
  activeSpecimen: SpecimenConfig;
  isPlaying: boolean;
  onTogglePlay: () => void;
  visualHz: number;
  onChangeVisualHz: (hz: number) => void;
  onResetSpeed: () => void;
  livePhase: number;
  livePhaseKind: StrokePhaseKind;
  onScrubPhase: (phase: number) => void;
  cameraPreset: CameraPreset;
  onSelectCamera: (preset: CameraPreset) => void;
  showTrajectory: boolean;
  onToggleTrajectory: () => void;
}

const PHASE_META: Record<
  StrokePhaseKind,
  { labelUk: string; swatchClass: string; textClass: string; badgeClass: string }
> = {
  downstroke: {
    labelUk: '1. Робочий хід',
    swatchClass: 'bg-red-600',
    textClass: 'text-red-700',
    badgeClass: 'border-red-200 bg-red-50/80',
  },
  reversal: {
    labelUk: '2. Розворот / вихори',
    swatchClass: 'bg-amber-600',
    textClass: 'text-amber-700',
    badgeClass: 'border-amber-200 bg-amber-50/80',
  },
  upstroke: {
    labelUk: '3. Зворотний хід',
    swatchClass: 'bg-blue-600',
    textClass: 'text-blue-700',
    badgeClass: 'border-blue-200 bg-blue-50/80',
  },
};

const CAMERA_OPTIONS: Array<{ id: CameraPreset; labelUk: string }> = [
  { id: 'iso', labelUk: 'Ізо' },
  { id: 'front', labelUk: 'Спереду' },
  { id: 'side', labelUk: 'Збоку' },
  { id: 'top', labelUk: 'Зверху' },
];

export function StageSpeciesPanel({
  specimens,
  activeSpecimen,
  onSelectSpecimen,
  mode,
  onChangeMode,
}: StageSpeciesPanelProps) {
  return (
    <aside
      aria-label="Фото та вибір представника"
      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="space-y-3.5">
        <figure className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5">
          <img
            src={activeSpecimen.photoUrl}
            alt={`${activeSpecimen.nameUk} (${activeSpecimen.latinName})`}
            referrerPolicy="no-referrer"
            className="aspect-[4/3] w-full object-contain"
          />
        </figure>

        <div>
          <h3 className="text-base font-bold leading-snug text-slate-900">
            {activeSpecimen.nameUk}
          </h3>
          <div className="mt-0.5 font-serif text-sm italic text-slate-600">
            {activeSpecimen.latinName}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] text-slate-600">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium">
              {activeSpecimen.wingCountLabelUk}
            </span>
            <span className="font-mono-tabular rounded-md bg-slate-100 px-2 py-0.5">
              {activeSpecimen.realHzRangeLabel}
            </span>
          </div>
        </div>
      </div>

      {(specimens.length > 1 || activeSpecimen.modeConfig) && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          {specimens.length > 1 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Представник
              </div>
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Порівняння представників"
              >
                {specimens.map((spec) => {
                  const selected = spec.id === activeSpecimen.id;
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => onSelectSpecimen(spec)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
                        selected
                          ? 'border-sky-700 bg-sky-700 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {spec.nameUk.split(' (')[0]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeSpecimen.modeConfig && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Режим польоту
              </div>
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Режим польоту"
              >
                <button
                  type="button"
                  onClick={() => onChangeMode('default')}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
                    mode === 'default'
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {activeSpecimen.modeConfig.defaultLabel}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('alt')}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
                    mode === 'alt'
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {activeSpecimen.modeConfig.altLabel}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

export function StageControlPanel({
  activeSpecimen,
  isPlaying,
  onTogglePlay,
  visualHz,
  onChangeVisualHz,
  onResetSpeed,
  livePhase,
  livePhaseKind,
  onScrubPhase,
  cameraPreset,
  onSelectCamera,
  showTrajectory,
  onToggleTrajectory,
}: StageControlPanelProps) {
  const slowdown = computeSlowdownFactor(activeSpecimen.realHz, visualHz);
  const slowdownLabel = formatSlowdownUk(slowdown);
  const phaseInfo = PHASE_META[livePhaseKind];
  const phasePct = Math.round(livePhase * 100);

  return (
    <aside
      aria-label="Керування та множник сповільнення"
      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      {/* Slowdown Multiplier + Live Phase */}
      <div className="space-y-3" data-testid="slowdown-readout">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[11px] font-medium text-slate-500">
            Множник сповільнення часу
          </div>
          <div className="font-mono-tabular mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            {slowdownLabel}
          </div>
          <div className="font-mono-tabular mt-1 text-[11px] text-slate-600">
            Реально: {activeSpecimen.realHz.toString().replace('.', ',')} Гц · На екрані:{' '}
            {visualHz.toFixed(2).replace('.', ',')} взм/с
          </div>
        </div>

        <div className={`rounded-lg border px-3 py-2 text-xs font-semibold ${phaseInfo.badgeClass}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span
                className={`inline-block h-2.5 w-2.5 shrink-0 rounded-xs ${phaseInfo.swatchClass}`}
                aria-hidden="true"
              />
              <span className={phaseInfo.textClass}>{phaseInfo.labelUk}</span>
            </span>
            <span className="font-mono-tabular text-slate-500">{phasePct}%</span>
          </div>
        </div>
      </div>

      {/* Unified Playback, Speed & Phase Controls */}
      <div className="space-y-4 border-t border-slate-100 pt-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Пауза анімації' : 'Запустити анімацію'}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Пауза</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Пуск</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onResetSpeed}
            title="Скинути швидкість"
            aria-label="Скинути швидкість анімації"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Скинути</span>
          </button>
        </div>

        <label className="block space-y-1.5 text-xs text-slate-700">
          <div className="flex items-center justify-between">
            <span className="font-medium">Швидкість анімації</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {visualHz.toFixed(2).replace('.', ',')} взм/с
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={activeSpecimen.maxVisualHz}
            step={0.05}
            value={visualHz}
            onChange={(e) => onChangeVisualHz(parseFloat(e.target.value))}
            aria-label="Частота анімації на екрані (взмахів за секунду)"
            className="atlas-range w-full"
          />
        </label>

        <label className="block space-y-1.5 text-xs text-slate-700">
          <div className="flex items-center justify-between">
            <span className="font-medium">Фаза циклу помаху</span>
            <span className="font-mono-tabular font-semibold text-slate-900">{phasePct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={0.99}
            step={0.01}
            value={livePhase}
            onChange={(e) => onScrubPhase(parseFloat(e.target.value))}
            aria-label="Фаза циклу помаху"
            className="atlas-range w-full"
          />
        </label>
      </div>

      {/* Camera Presets & Trajectory */}
      <div className="space-y-2.5 border-t border-slate-100 pt-3">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Ракурс камери
        </div>
        <div
          className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1"
          role="group"
          aria-label="Ракурс камери"
        >
          {CAMERA_OPTIONS.map((cam) => {
            const active = cam.id === cameraPreset;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSelectCamera(cam.id)}
                className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cam.labelUk}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onToggleTrajectory}
          aria-pressed={showTrajectory}
          className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
            showTrajectory
              ? 'border-sky-200 bg-sky-50 text-sky-800'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          {showTrajectory ? (
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>Траєкторія кінчика крила та вихори</span>
        </button>
      </div>
    </aside>
  );
}
