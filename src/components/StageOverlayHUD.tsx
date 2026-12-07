import { ChevronDown, ChevronUp, Eye, EyeOff, Pause, Play, RotateCcw } from 'lucide-react';
import { computeSlowdownFactor, formatSlowdownUk } from '../atlas/kinematics';
import type {
  CameraPreset,
  FlightModeOption,
  SpecimenConfig,
  StrokePhaseKind,
} from '../atlas/types';

interface StageOverlayHUDProps {
  specimens: SpecimenConfig[];
  activeSpecimen: SpecimenConfig;
  onSelectSpecimen: (specimen: SpecimenConfig) => void;
  mode: FlightModeOption;
  onChangeMode: (mode: FlightModeOption) => void;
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
  dockCollapsed: boolean;
  onToggleDock: () => void;
}

const PHASE_META: Record<
  StrokePhaseKind,
  { labelUk: string; swatchClass: string; textClass: string }
> = {
  downstroke: {
    labelUk: '1. Робочий хід',
    swatchClass: 'bg-red-600',
    textClass: 'text-red-700',
  },
  reversal: {
    labelUk: '2. Розворот / вихори',
    swatchClass: 'bg-amber-600',
    textClass: 'text-amber-700',
  },
  upstroke: {
    labelUk: '3. Зворотний хід',
    swatchClass: 'bg-blue-600',
    textClass: 'text-blue-700',
  },
};

const CAMERA_OPTIONS: Array<{ id: CameraPreset; labelUk: string }> = [
  { id: 'iso', labelUk: 'Ізо' },
  { id: 'front', labelUk: 'Спереду' },
  { id: 'side', labelUk: 'Збоку' },
  { id: 'top', labelUk: 'Зверху' },
];

export function StageTopHUD({
  specimens,
  activeSpecimen,
  onSelectSpecimen,
  mode,
  onChangeMode,
  visualHz,
  livePhase,
  livePhaseKind,
}: Pick<
  StageOverlayHUDProps,
  | 'specimens'
  | 'activeSpecimen'
  | 'onSelectSpecimen'
  | 'mode'
  | 'onChangeMode'
  | 'visualHz'
  | 'livePhase'
  | 'livePhaseKind'
>) {
  const slowdown = computeSlowdownFactor(activeSpecimen.realHz, visualHz);
  const slowdownLabel = formatSlowdownUk(slowdown);
  const phaseInfo = PHASE_META[livePhaseKind];
  const phasePct = Math.round(livePhase * 100);

  return (
    <div className="flex flex-col gap-2 border-b border-slate-200 bg-white p-3 sm:pointer-events-none sm:absolute sm:top-3 sm:right-3 sm:left-3 sm:z-10 sm:flex-row sm:items-start sm:justify-between sm:border-b-0 sm:bg-transparent sm:p-0">
      <div className="sm:pointer-events-auto sm:max-w-md sm:rounded-xl sm:border sm:border-slate-200 sm:bg-white/95 sm:px-3.5 sm:py-2.5 sm:shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5">
            <img
              src={activeSpecimen.photoUrl}
              alt={`${activeSpecimen.nameUk} (${activeSpecimen.latinName})`}
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-snug text-slate-900">
              {activeSpecimen.nameUk}
            </div>
            <div className="truncate text-xs italic text-slate-600">{activeSpecimen.latinName}</div>
          </div>
        </div>

        {specimens.length > 1 && (
          <div
            className="mt-2 flex flex-wrap items-center gap-1"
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
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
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
        )}

        {activeSpecimen.modeConfig && (
          <div
            className="mt-2 flex flex-wrap items-center gap-1"
            role="group"
            aria-label="Режим польоту"
          >
            <button
              type="button"
              onClick={() => onChangeMode('default')}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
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
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
                mode === 'alt'
                  ? 'border-slate-800 bg-slate-800 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {activeSpecimen.modeConfig.altLabel}
            </button>
          </div>
        )}
      </div>

      {/* Slowdown Multiplier & Stroke Phase Readout */}
      <div
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-100 pt-2 sm:pointer-events-auto sm:block sm:self-start sm:rounded-xl sm:border sm:border-slate-200 sm:bg-white/95 sm:px-3.5 sm:py-2.5 sm:text-right sm:shadow-sm"
        data-testid="slowdown-readout"
      >
        <div>
          <div className="text-[11px] font-medium text-slate-500">
            Множник сповільнення часу
          </div>
          <div className="font-mono-tabular text-base font-bold tracking-tight text-slate-900 sm:mt-0.5 sm:text-xl">
            {slowdownLabel}
          </div>
        </div>
        <div>
          <div className="font-mono-tabular text-[11px] text-slate-600 sm:mt-0.5">
            Реально: {activeSpecimen.realHz.toString().replace('.', ',')} Гц · На екрані:{' '}
            {visualHz.toFixed(2).replace('.', ',')} взм/с
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold sm:justify-end">
            <span
              className={`inline-block h-2.5 w-2.5 shrink-0 rounded-xs ${phaseInfo.swatchClass}`}
              aria-hidden="true"
            />
            <span className={phaseInfo.textClass}>{phaseInfo.labelUk}</span>
            <span className="font-mono-tabular text-slate-400">({phasePct}%)</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StageBottomDock({
  activeSpecimen,
  isPlaying,
  onTogglePlay,
  visualHz,
  onChangeVisualHz,
  onResetSpeed,
  livePhase,
  onScrubPhase,
  cameraPreset,
  onSelectCamera,
  showTrajectory,
  onToggleTrajectory,
  dockCollapsed,
  onToggleDock,
}: Pick<
  StageOverlayHUDProps,
  | 'activeSpecimen'
  | 'isPlaying'
  | 'onTogglePlay'
  | 'visualHz'
  | 'onChangeVisualHz'
  | 'onResetSpeed'
  | 'livePhase'
  | 'onScrubPhase'
  | 'cameraPreset'
  | 'onSelectCamera'
  | 'showTrajectory'
  | 'onToggleTrajectory'
  | 'dockCollapsed'
  | 'onToggleDock'
>) {
  const phasePct = Math.round(livePhase * 100);

  return (
    <div className="border-t border-slate-200 bg-white sm:pointer-events-none sm:absolute sm:bottom-3 sm:left-1/2 sm:z-10 sm:w-[min(940px,calc(100%-24px))] sm:-translate-x-1/2 sm:border-t-0 sm:bg-transparent">
      <div className="hidden justify-center sm:flex">
        <button
          type="button"
          onClick={onToggleDock}
          aria-expanded={!dockCollapsed}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Показати керування</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Згорнути керування</span>
            </>
          )}
        </button>
      </div>

      {(!dockCollapsed || typeof window === 'undefined') && (
        <div className="px-3.5 py-2.5 sm:pointer-events-auto sm:rounded-xl sm:border sm:border-slate-200 sm:bg-white/95 sm:shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
            {/* Play / Pause + Phase Scrubber */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Пауза анімації' : 'Запустити анімацію'}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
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

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <span className="whitespace-nowrap font-medium">Фаза</span>
                <input
                  type="range"
                  min={0}
                  max={0.99}
                  step={0.01}
                  value={livePhase}
                  onChange={(e) => onScrubPhase(parseFloat(e.target.value))}
                  aria-label="Фаза циклу помаху"
                  className="atlas-range w-24 sm:w-28"
                />
                <span className="font-mono-tabular w-9 text-right text-[11px] text-slate-600">
                  {phasePct}%
                </span>
              </label>
            </div>

            {/* Speed / Slowdown Slider */}
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <span className="whitespace-nowrap font-medium">Швидкість</span>
                <input
                  type="range"
                  min={0.15}
                  max={activeSpecimen.maxVisualHz}
                  step={0.05}
                  value={visualHz}
                  onChange={(e) => onChangeVisualHz(parseFloat(e.target.value))}
                  aria-label="Частота анімації на екрані (взмахів за секунду)"
                  className="atlas-range w-24 sm:w-28"
                />
                <span className="font-mono-tabular w-16 text-[11px] text-slate-600 whitespace-nowrap">
                  {visualHz.toFixed(2).replace('.', ',')} взм/с
                </span>
              </label>

              <button
                type="button"
                onClick={onResetSpeed}
                title="Скинути швидкість"
                aria-label="Скинути швидкість анімації"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Camera Presets + Trajectory Toggle */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div
                className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5"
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
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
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
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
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
                <span>Траєкторія</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
