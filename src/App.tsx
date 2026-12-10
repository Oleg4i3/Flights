import { useCallback, useEffect, useMemo, useState } from 'react';
import { getLinks, getTechniques } from './atlas/localized';
import { getLang, L, setLang, type Lang } from './i18n';
import { CompareStage } from './components/CompareStage';
import { ConvergenceStrip } from './components/ConvergenceStrip';
import { classifyStrokePhase, DEFAULT_HIND_LEAD_DEG } from './atlas/kinematics';
import type {
  CameraPreset,
  FlightModeOption,
  SpecimenConfig,
  StrokePhaseKind,
} from './atlas/types';
import { FlightViewport3D } from './components/FlightViewport3D';
import { SpecimenPassport } from './components/SpecimenPassport';
import { SoundButton } from './components/SoundButton';
import { StageControlPanel, StageSpeciesPanel } from './components/StageOverlayHUD';
import type { Disturbance } from './atlas/stability';
import { MANEUVER_BEATS } from './atlas/motion';
import { TechniqueTabs } from './components/TechniqueTabs';

export default function App() {
  const [lang, setLangState] = useState<Lang>(getLang());
  // тексти беруться під час рендеру, тому мову ставимо до дочірніх компонентів
  setLang(lang);
  const techniques = useMemo(() => getTechniques(), [lang]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = lang === 'en' ? 'Flight biomechanics atlas' : 'Атлас біомеханіки польоту';
  }, [lang]);
  const [activeTechId, setActiveTechId] = useState<string>(techniques[0].id);
  const activeTechnique = useMemo(
    () => techniques.find((t) => t.id === activeTechId) ?? techniques[0],
    [techniques, activeTechId],
  );

  const [specimenByTech, setSpecimenByTech] = useState<Record<string, string>>({});
  const activeSpecimen = useMemo(() => {
    const savedId = specimenByTech[activeTechnique.id];
    return (
      activeTechnique.specimens.find((s) => s.id === savedId) ?? activeTechnique.specimens[0]
    );
  }, [activeTechnique, specimenByTech]);

  const [modeBySpecimen, setModeBySpecimen] = useState<Record<string, FlightModeOption>>({});
  const activeMode: FlightModeOption = modeBySpecimen[activeSpecimen.id] ?? 'default';

  const [linkId, setLinkId] = useState<string | null>(null);
  const activeLink = getLinks().find((l) => l.id === linkId) ?? null;

  const [hindLeadDeg, setHindLeadDeg] = useState(DEFAULT_HIND_LEAD_DEG);

  const [disturbance, setDisturbance] = useState<Disturbance>('off');

  const [isPlaying, setIsPlaying] = useState(true);
  const [visualHz, setVisualHz] = useState<number>(activeSpecimen.defaultVisualHz);
  const [manualPhase, setManualPhase] = useState(0.15);
  const [scrubTrigger, setScrubTrigger] = useState(0);

  const [livePhase, setLivePhase] = useState(0.15);
  const [livePhaseKind, setLivePhaseKind] = useState<StrokePhaseKind>('downstroke');

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [cameraPresetTrigger, setCameraPresetTrigger] = useState(0);
  const [showTrajectory, setShowTrajectory] = useState(true);
  const [showWingPaths, setShowWingPaths] = useState(true);

  /** новий вид чи режим починається без пориву, з видимою траєкторією */
  const resetView = () => {
    setDisturbance('off');
    setShowTrajectory(true);
    setShowWingPaths(true);
  };

  const handleSelectTechnique = (techId: string) => {
    const nextTech = techniques.find((t) => t.id === techId) ?? techniques[0];
    const savedSpecId = specimenByTech[nextTech.id];
    const nextSpec =
      nextTech.specimens.find((s) => s.id === savedSpecId) ?? nextTech.specimens[0];
    setActiveTechId(techId);
    setLinkId(null);
    setVisualHz(nextSpec.defaultVisualHz);
    resetView();
  };

  const handleSelectSpecimen = (spec: SpecimenConfig) => {
    setSpecimenByTech((prev) => ({ ...prev, [activeTechnique.id]: spec.id }));
    setVisualHz(spec.defaultVisualHz);
    resetView();
  };


  const handleChangeMode = (mode: FlightModeOption) => {
    setModeBySpecimen((prev) => ({ ...prev, [activeSpecimen.id]: mode }));
    resetView();
    if (activeSpecimen.id === 'dragonfly') setHindLeadDeg(mode === 'alt' || mode === 'sideways' ? 180 : DEFAULT_HIND_LEAD_DEG);
    if (MANEUVER_BEATS[mode]) setIsPlaying(true);
  };

  const handleCompare = (id: string | null) => {
    setLinkId(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleScrubPhase = (phase: number) => {
    setIsPlaying(false);
    setManualPhase(phase);
    setLivePhase(phase);
    setLivePhaseKind(classifyStrokePhase(phase));
    setScrubTrigger((n) => n + 1);
  };

  const handleSelectCamera = (preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraPresetTrigger((n) => n + 1);
  };

  const handlePhaseSync = useCallback(
    (phase: number, phaseKind: StrokePhaseKind) => {
      setLivePhase(phase);
      setLivePhaseKind(phaseKind);
    },
    [],
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Compact Museum-Atlas Header */}
      <header className="bg-slate-950 text-white">
        <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-baseline gap-3">
            <h1 className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 sm:text-lg">
              {L('Атлас біомеханіки польоту', 'Flight biomechanics atlas')}
            </h1>
            <span className="hidden text-xs text-slate-400 md:inline">
              {L('Типи машучого польоту: взмах, крило, стабілізація', 'Types of flapping flight: stroke, wing, stabilization')}
            </span>
          </div>
          <div role="group" aria-label={L('Мова інтерфейсу', 'Interface language')} className="flex rounded-lg bg-slate-800 p-0.5 text-xs font-semibold">
            {(['uk', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => setLangState(code)}
                className={`rounded-md px-2.5 py-1 uppercase transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 ${
                  lang === code ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'
                }`}
              >
                {code === 'uk' ? 'UA' : 'EN'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* 15 типів польоту */}
      <TechniqueTabs
        techniques={techniques}
        activeId={activeLink ? null : activeTechnique.id}
        activeLink={activeLink}
        onSelect={handleSelectTechnique}
      />

      {/* Widescreen 3-Column Interactive Stage + Biomechanical Passport */}
      <main className="mx-auto max-w-[1640px] space-y-6 px-4 py-5 sm:px-6 sm:py-6">
        {activeLink ? (
          <CompareStage key={activeLink.id} link={activeLink} onClose={() => setLinkId(null)} />
        ) : (
          <>
            <section
              aria-label={L('Інтерактивна 3D-анімація польоту', 'Interactive 3D flight animation')}
              className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[290px_minmax(0,1fr)_310px] xl:grid-cols-[320px_minmax(0,1fr)_340px]"
            >
              <StageSpeciesPanel
                specimens={activeTechnique.specimens}
                activeSpecimen={activeSpecimen}
                onSelectSpecimen={handleSelectSpecimen}
                mode={activeMode}
                onChangeMode={handleChangeMode}
                hindLeadDeg={hindLeadDeg}
                onChangeHindLead={setHindLeadDeg}
                disturbance={disturbance}
                onChangeDisturbance={setDisturbance}
              />

              <div className="relative h-[340px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs sm:h-[460px] lg:h-[560px] xl:h-[600px]">
                <FlightViewport3D
                  specimenId={activeSpecimen.id}
                  mode={activeMode}
                  hindLeadDeg={hindLeadDeg}
                  disturbance={disturbance}
                  isPlaying={isPlaying}
                  visualHz={visualHz}
                  manualPhase={manualPhase}
                  scrubTrigger={scrubTrigger}
                  showTrajectory={showTrajectory}
                  showWingPaths={showWingPaths}
                  cameraPreset={cameraPreset}
                  cameraPresetTrigger={cameraPresetTrigger}
                  onPhaseSync={handlePhaseSync}
                />
                <SoundButton specimenId={activeSpecimen.id} />
              </div>

              <StageControlPanel
                activeSpecimen={activeSpecimen}
                isPlaying={isPlaying}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                visualHz={visualHz}
                onChangeVisualHz={setVisualHz}
                onResetSpeed={() => setVisualHz(activeSpecimen.defaultVisualHz)}
                livePhase={livePhase}
                livePhaseKind={livePhaseKind}
                onScrubPhase={handleScrubPhase}
                cameraPreset={cameraPreset}
                onSelectCamera={handleSelectCamera}
                showTrajectory={showTrajectory}
                onToggleTrajectory={() => setShowTrajectory((v) => !v)}
                showWingPaths={showWingPaths}
                onToggleWingPaths={() => setShowWingPaths((v) => !v)}
                twoPairs={activeSpecimen.id === 'dragonfly' || activeSpecimen.id === 'locust'}
              />
            </section>

            <SpecimenPassport
              technique={activeTechnique}
              specimen={activeSpecimen}
              activePhaseKind={livePhaseKind}
              onCompare={handleCompare}
            />
          </>
        )}

        <ConvergenceStrip activeLinkId={linkId} onSelect={handleCompare} />

        <footer className="border-t border-slate-200 pt-4 pb-6 text-xs text-slate-500">
          {L('Повороти камери — перетягуванням мишею; масштаб — коліщатком. Кольорові крапки в меню та рамки позначають далекі види зі схожим рішенням.', 'Rotate the camera by dragging; zoom with the wheel. Coloured dots in the menu and frames mark distant species with a similar solution.')}
          {' '}
          {L('Назви таксонів і видів — посилання на англійську Вікіпедію.', 'Names of taxa and species link to English Wikipedia.')}
        </footer>
      </main>
    </div>
  );
}
