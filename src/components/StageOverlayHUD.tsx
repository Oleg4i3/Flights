import { Eye, EyeOff, Pause, Play, RotateCcw } from 'lucide-react';
import { computeSlowdownFactor, formatSlowdownUk } from '../atlas/kinematics';
import { stabilizerText, type Disturbance, organName, organsFor, maneuverOrgans, modeInfoUk } from '../atlas/stability';
import { L, dec } from '../i18n';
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
  hindLeadDeg: number;
  onChangeHindLead: (deg: number) => void;
  disturbance: Disturbance;
  onChangeDisturbance: (value: Disturbance) => void;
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
  showWingPaths: boolean;
  onToggleWingPaths: () => void;
  /** у бабки й сарани передні та задні крила мають окремі траєкторії */
  twoPairs: boolean;
}

const PHASE_META: Record<
  StrokePhaseKind,
  { labelUk: string; swatchClass: string; textClass: string; badgeClass: string }
> = {
  downstroke: {
    get labelUk() { return L('1. Робочий хід', '1. Power stroke'); },
    swatchClass: 'bg-red-600',
    textClass: 'text-red-700',
    badgeClass: 'border-red-200 bg-red-50/80',
  },
  reversal: {
    get labelUk() { return L('2. Розворот крила', '2. Wing reversal'); },
    swatchClass: 'bg-amber-600',
    textClass: 'text-amber-700',
    badgeClass: 'border-amber-200 bg-amber-50/80',
  },
  upstroke: {
    get labelUk() { return L('3. Зворотний хід', '3. Return stroke'); },
    swatchClass: 'bg-blue-600',
    textClass: 'text-blue-700',
    badgeClass: 'border-blue-200 bg-blue-50/80',
  },
};

const CAMERA_OPTIONS: Array<{ id: CameraPreset; labelUk: string }> = [
  { id: 'iso', get labelUk() { return L('Ізо', 'Iso'); } },
  { id: 'front', get labelUk() { return L('Спереду', 'Front'); } },
  { id: 'side', get labelUk() { return L('Збоку', 'Side'); } },
  { id: 'top', get labelUk() { return L('Зверху', 'Top'); } },
];

export function StageSpeciesPanel({
  specimens,
  activeSpecimen,
  onSelectSpecimen,
  mode,
  onChangeMode,
  hindLeadDeg,
  onChangeHindLead,
  disturbance,
  onChangeDisturbance,
}: StageSpeciesPanelProps) {
  return (
    <aside
      aria-label={L('Фото та вибір представника', 'Photo and choice of species')}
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

      <div className="space-y-1.5 border-t border-slate-100 pt-3">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {L('Стабілізація: порив по осі', 'Stabilization: gust on axis')}
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label={L('Вісь збурення', 'Disturbance axis')}>
          {([['off', L('Немає', 'None')], ['roll', L('Крен', 'Roll')], ['pitch', L('Тангаж', 'Pitch')], ['yaw', L('Рискання', 'Yaw')]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={disturbance === id}
              disabled={mode === 'turn' || mode === 'pivot' || mode === 'sideways'}
              onClick={() => onChangeDisturbance(id)}
              className={`rounded-md px-1 py-1.5 text-[11px] font-medium disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-600 ${
                disturbance === id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] leading-relaxed text-slate-600">{stabilizerText(activeSpecimen.id)}</p>
        {(() => {
          const organs = disturbance !== 'off' ? organsFor(activeSpecimen.id, disturbance) : maneuverOrgans(activeSpecimen.id, mode);
          return organs.length ? (
            <p className="flex items-start gap-1.5 text-[11px] font-medium text-slate-800">
              <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-xs" style={{ backgroundColor: '#f0269b' }} />
              <span>
                {L('Рожевим', 'Pink')}: {organs.map((o) => organName(o)).join(', ')}.
                <span className="block font-normal text-slate-500">{L('Наведіть курсор на рожевий орган у 3D — з’явиться пояснення.', 'Point at a pink organ in 3D to see an explanation.')}</span>
              </span>
            </p>
          ) : null;
        })()}
      </div>

      {(specimens.length > 1 || activeSpecimen.modes || activeSpecimen.phaseControl) && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          {specimens.length > 1 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {L('Представник', 'Species')}
              </div>
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label={L('Порівняння представників', 'Compare species')}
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

          {activeSpecimen.phaseControl && (
            <label className="block space-y-1.5 text-xs text-slate-700">
              <div className="flex items-center justify-between">
                <span className="font-medium">{L('Задні крила випереджають передні', 'Hind wings lead the fore wings')}</span>
                <span className="font-mono-tabular font-semibold text-slate-900">{hindLeadDeg}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={180}
                step={15}
                value={hindLeadDeg}
                onChange={(e) => onChangeHindLead(Number(e.target.value))}
                aria-label={L('Зсув фаз між парами крил', 'Phase shift between wing pairs')}
                className="atlas-range w-full"
              />
              <div className="grid grid-cols-3 gap-1">
                {([[0, L('0° разом', '0° together')], [90, L('90° зі зсувом', '90° shifted')], [180, L('180° навперемін', '180° alternating')]] as const).map(([deg, label]) => (
                  <button
                    key={deg}
                    type="button"
                    aria-pressed={hindLeadDeg === deg}
                    onClick={() => onChangeHindLead(deg)}
                    className={`rounded-md px-1 py-1 text-[10px] font-medium ${hindLeadDeg === deg ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </label>
          )}

          {activeSpecimen.modes && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {L('Режим польоту', 'Flight mode')}
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={L('Режим польоту', 'Flight mode')}>
                {activeSpecimen.modes.map(({ id, labelUk }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={mode === id}
                    title={modeInfoUk(activeSpecimen.id, id)}
                    onClick={() => onChangeMode(id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 ${
                      mode === id
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {labelUk}
                  </button>
                ))}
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
  showWingPaths,
  onToggleWingPaths,
  twoPairs,
}: StageControlPanelProps) {
  const slowdown = computeSlowdownFactor(activeSpecimen.realHz, visualHz);
  const slowdownLabel = formatSlowdownUk(slowdown);
  const phaseInfo = PHASE_META[livePhaseKind];
  const phasePct = Math.round(livePhase * 100);

  return (
    <aside
      aria-label={L('Керування та множник сповільнення', 'Controls and slow-motion factor')}
      className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      {/* Slowdown Multiplier + Live Phase */}
      <div className="space-y-3" data-testid="slowdown-readout">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[11px] font-medium text-slate-500">
            {L('Множник сповільнення часу', 'Slow-motion factor')}
          </div>
          <div className="font-mono-tabular mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
            {slowdownLabel}
          </div>
          <div className="font-mono-tabular mt-1 text-[11px] text-slate-600">
            {L('Реально', 'Real')}: {dec(activeSpecimen.realHz.toString())} {L('Гц', 'Hz')} · {L('На екрані', 'On screen')}:{' '}
            {dec(visualHz.toFixed(2))} {L('взм/с', 'beats/s')}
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
            aria-label={isPlaying ? L('Пауза анімації', 'Pause animation') : L('Запустити анімацію', 'Start animation')}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-800 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{L('Пауза', 'Pause')}</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{L('Пуск', 'Play')}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onResetSpeed}
            title={L('Скинути швидкість', 'Reset speed')}
            aria-label={L('Скинути швидкість анімації', 'Reset animation speed')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{L('Скинути', 'Reset')}</span>
          </button>
        </div>

        <label className="block space-y-1.5 text-xs text-slate-700">
          <div className="flex items-center justify-between">
            <span className="font-medium">{L('Швидкість анімації', 'Animation speed')}</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {dec(visualHz.toFixed(2))} {L('взм/с', 'beats/s')}
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={activeSpecimen.maxVisualHz}
            step={0.05}
            value={visualHz}
            onChange={(e) => onChangeVisualHz(parseFloat(e.target.value))}
            aria-label={L('Частота анімації на екрані (взмахів за секунду)', 'On-screen animation frequency (beats per second)')}
            className="atlas-range w-full"
          />
        </label>

        <label className="block space-y-1.5 text-xs text-slate-700">
          <div className="flex items-center justify-between">
            <span className="font-medium">{L('Фаза циклу помаху', 'Wingbeat cycle phase')}</span>
            <span className="font-mono-tabular font-semibold text-slate-900">{phasePct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={0.99}
            step={0.01}
            value={livePhase}
            onChange={(e) => onScrubPhase(parseFloat(e.target.value))}
            aria-label={L('Фаза циклу помаху', 'Wingbeat cycle phase')}
            className="atlas-range w-full"
          />
        </label>
      </div>

      {/* Camera Presets & Trajectory */}
      <div className="space-y-2.5 border-t border-slate-100 pt-3">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {L('Ракурс камери', 'Camera view')}
        </div>
        <div
          className="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1"
          role="group"
          aria-label={L('Ракурс камери', 'Camera view')}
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

        <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={showWingPaths}
            onChange={onToggleWingPaths}
            className="mt-0.5 h-3.5 w-3.5 accent-sky-700"
          />
          <span>
            <span className="font-medium text-slate-900">{L('Траєкторії кінчиків крил', 'Wingtip paths')}</span>
            <span className="block text-[11px] text-slate-500">
              {L('Показують останній цикл і в маневрі, і під час стабілізації; рожева — крило, що працює сильніше.', 'Show the last cycle, also during maneuvers and stabilization; pink marks the wing that works harder.')}
              {twoPairs && (
                <>
                  {' '}
                  <span className="font-medium" style={{ color: '#7c3aed' }}>{L('Фіолетова', 'Violet')}</span> {L('— передні крила,', '= fore wings,')}{' '}
                  <span className="font-medium" style={{ color: '#15803d' }}>{L('зелена', 'green')}</span> {L('— задні.', '= hind wings.')}
                </>
              )}
            </span>
          </span>
        </label>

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
          <span>{L('Вихори та маркери кінчика (схема)', 'Vortices and wingtip markers (schematic)')}</span>
        </button>
      </div>
    </aside>
  );
}
