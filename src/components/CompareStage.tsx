import { useCallback, useRef, useState } from 'react';
import { Eye, EyeOff, Pause, Play } from 'lucide-react';
import { classifyStrokePhase, wrapPhase } from '../atlas/kinematics';
import type { CameraPreset, ConvergenceLink } from '../atlas/types';
import { L } from '../i18n';
import { shortName, getSpecimens } from './ConvergenceStrip';
import { specimenWiki, WikiLink } from './Taxa';
import { FlightViewport3D } from './FlightViewport3D';

const phaseLabel = (k: 'downstroke' | 'reversal' | 'upstroke') =>
  ({ downstroke: L('Робочий хід', 'Power stroke'), reversal: L('Розворот крила', 'Wing reversal'), upstroke: L('Зворотний хід', 'Return stroke') })[k];
const cameras = (): Array<[CameraPreset, string]> => [['iso', L('Ізо', 'Iso')], ['front', L('Спереду', 'Front')], ['side', L('Збоку', 'Side')], ['top', L('Зверху', 'Top')]];

/** Дві моделі поруч зі спільною фазою циклу */
export function CompareStage({ link, onClose }: { link: ConvergenceLink; onClose: () => void }) {
  const [isPlaying, setIsPlaying] = useState(true);
  const [visualHz, setVisualHz] = useState(0.3);
  const [shownPhase, setShownPhase] = useState(0.15);
  const [camera, setCamera] = useState<CameraPreset>('iso');
  const [cameraTrigger, setCameraTrigger] = useState(0);
  const [showTrajectory, setShowTrajectory] = useState(true);

  const clock = useRef({ phase: 0.15, time: performance.now(), playing: true, hz: 0.3 });
  clock.current.playing = isPlaying;
  clock.current.hz = visualHz;
  const phaseSource = useCallback(() => {
    const c = clock.current;
    const now = performance.now();
    if (c.playing) c.phase = wrapPhase(c.phase + Math.min((now - c.time) / 1000, 0.1) * c.hz);
    c.time = now;
    return c.phase;
  }, []);
  const syncPhase = useCallback((phase: number) => setShownPhase(phase), []);

  return (
    <section aria-label={`${L('Порівняння', 'Comparison')}: ${link.labelUk}`} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <span className="h-3 w-3 rounded-full" style={{ backgroundColor: link.color }} />
          {link.labelUk}: {shortName(link.a)} ↔ {shortName(link.b)}
        </h2>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-100">
          {L('Повернутися до типів', 'Back to the types')}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {([[link.a, link.modeA], [link.b, link.modeB]] as const).map(([id, mode], index) => (
          <figure key={id} className="overflow-hidden rounded-xl border-2 bg-slate-100" style={{ borderColor: link.color }}>
            <div className="h-[320px] lg:h-[460px]">
              <FlightViewport3D
                specimenId={id}
                mode={mode ?? 'default'}
                hindLeadDeg={90}
                disturbance="off"
                isPlaying={isPlaying}
                visualHz={visualHz}
                manualPhase={0.15}
                scrubTrigger={0}
                showTrajectory={showTrajectory}
                cameraPreset={camera}
                cameraPresetTrigger={cameraTrigger}
                onPhaseSync={index === 0 ? syncPhase : noop}
                phaseSource={phaseSource}
              />
            </div>
            <figcaption className="flex flex-wrap justify-between gap-2 bg-white px-3 py-2 text-xs text-slate-700">
              <span className="font-semibold">
                {specimenWiki(id) ? <WikiLink title={specimenWiki(id)!}>{getSpecimens().get(id)!.nameUk}</WikiLink> : getSpecimens().get(id)!.nameUk}
              </span>
              <span className="font-mono-tabular text-slate-500">{getSpecimens().get(id)!.realHzRangeLabel}</span>
            </figcaption>
          </figure>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700">
        <button type="button" onClick={() => setIsPlaying((p) => !p)} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 font-semibold text-white">
          {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          {isPlaying ? L('Пауза', 'Pause') : L('Пуск', 'Play')}
        </button>
        <label className="flex min-w-[220px] flex-1 items-center gap-2">
          <span className="w-28 shrink-0">{phaseLabel(classifyStrokePhase(shownPhase))}</span>
          <input
            type="range"
            className="atlas-range w-full"
            min={0}
            max={0.999}
            step={0.001}
            value={shownPhase}
            aria-label={L('Фаза циклу (спільна)', 'Cycle phase (shared)')}
            onChange={(e) => {
              setIsPlaying(false);
              clock.current.playing = false;
              clock.current.phase = Number(e.target.value);
              setShownPhase(clock.current.phase);
            }}
          />
        </label>
        <label className="flex items-center gap-2">
          {L('Темп', 'Speed')}
          <input type="range" className="atlas-range w-28" min={0.05} max={1.2} step={0.05} value={visualHz} onChange={(e) => setVisualHz(Number(e.target.value))} />
        </label>
        <div className="flex gap-1" role="group" aria-label={L('Ракурс', 'View')}>
          {cameras().map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={camera === id}
              onClick={() => {
                setCamera(id);
                setCameraTrigger((n) => n + 1);
              }}
              className={`rounded-md px-2 py-1 font-medium ${camera === id ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={showTrajectory} onClick={() => setShowTrajectory((v) => !v)} className="inline-flex items-center gap-1.5">
          {showTrajectory ? <Eye size={14} /> : <EyeOff size={14} />} {L('Траєкторія (схема)', 'Path (schematic)')}
        </button>
      </div>
      <p className="text-xs text-slate-500">{L('Фази циклу синхронізовані для зіставлення; справжні частоти різні (вказані під моделями).', 'Cycle phases are synchronized for comparison; the real frequencies differ (shown under the models).')}</p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-5" style={{ borderTop: `4px solid ${link.color}` }}>
          <h3 className="text-sm font-semibold text-sky-900">{L('Що спільного', 'What they share')}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">{link.commonUk}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-sky-900">{L('Що різне — тому це окремі типи', 'What differs, which is why they are separate types')}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-sm leading-relaxed text-slate-700">
            {link.differUk.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </article>
      </div>
    </section>
  );
}

function noop() {}
