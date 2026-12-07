import { useCallback, useMemo, useState } from 'react';
import { FLIGHT_TECHNIQUES } from './atlas/atlasData';
import type {
  CameraPreset,
  FlightModeOption,
  SpecimenConfig,
  StrokePhaseKind,
} from './atlas/types';
import { FlightViewport3D } from './components/FlightViewport3D';
import { SpecimenPassport } from './components/SpecimenPassport';
import { StageBottomDock, StageTopHUD } from './components/StageOverlayHUD';
import { TechniqueTabs } from './components/TechniqueTabs';

export default function App() {
  const [activeTechId, setActiveTechId] = useState<string>(FLIGHT_TECHNIQUES[0].id);
  const activeTechnique = useMemo(
    () => FLIGHT_TECHNIQUES.find((t) => t.id === activeTechId) ?? FLIGHT_TECHNIQUES[0],
    [activeTechId],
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

  const [isPlaying, setIsPlaying] = useState(true);
  const [visualHz, setVisualHz] = useState<number>(activeSpecimen.defaultVisualHz);
  const [manualPhase, setManualPhase] = useState(0.15);
  const [scrubTrigger, setScrubTrigger] = useState(0);

  const [livePhase, setLivePhase] = useState(0.15);
  const [livePhaseKind, setLivePhaseKind] = useState<StrokePhaseKind>('downstroke');

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [cameraPresetTrigger, setCameraPresetTrigger] = useState(0);
  const [showTrajectory, setShowTrajectory] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const handleSelectTechnique = (techId: string) => {
    const nextTech = FLIGHT_TECHNIQUES.find((t) => t.id === techId) ?? FLIGHT_TECHNIQUES[0];
    const savedSpecId = specimenByTech[nextTech.id];
    const nextSpec =
      nextTech.specimens.find((s) => s.id === savedSpecId) ?? nextTech.specimens[0];
    setActiveTechId(techId);
    setVisualHz(nextSpec.defaultVisualHz);
  };

  const handleSelectSpecimen = (spec: SpecimenConfig) => {
    setSpecimenByTech((prev) => ({ ...prev, [activeTechnique.id]: spec.id }));
    setVisualHz(spec.defaultVisualHz);
  };

  const handleChangeMode = (mode: FlightModeOption) => {
    setModeBySpecimen((prev) => ({ ...prev, [activeSpecimen.id]: mode }));
  };

  const handleScrubPhase = (phase: number) => {
    setIsPlaying(false);
    setManualPhase(phase);
    setLivePhase(phase);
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
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-baseline gap-3">
            <h1 className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 sm:text-lg">
              Атлас біомеханіки польоту
            </h1>
            <span className="hidden text-xs text-slate-400 md:inline">
              Еволюційні техніки активного машучого польоту · Хребетні та комахи
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-block h-2 w-2 rounded-xs bg-red-500" aria-hidden="true" />
              <span>Робочий хід</span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-block h-2 w-2 rounded-xs bg-amber-500" aria-hidden="true" />
              <span>Розворот / вихори</span>
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="inline-block h-2 w-2 rounded-xs bg-blue-500" aria-hidden="true" />
              <span>Зворотний хід</span>
            </span>
          </div>
        </div>
      </header>

      {/* 10 Evolutionary Technique Tabs */}
      <TechniqueTabs
        techniques={FLIGHT_TECHNIQUES}
        activeId={activeTechnique.id}
        onSelect={handleSelectTechnique}
      />

      {/* Main Interactive 3D Stage + Biomechanical Passport */}
      <main className="mx-auto max-w-[1360px] space-y-6 px-4 py-5 sm:px-6 sm:py-6">
        <section
          aria-label="Інтерактивна 3D-анімація польоту"
          className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-xs"
        >
          <StageTopHUD
            specimens={activeTechnique.specimens}
            activeSpecimen={activeSpecimen}
            onSelectSpecimen={handleSelectSpecimen}
            mode={activeMode}
            onChangeMode={handleChangeMode}
            visualHz={visualHz}
            livePhase={livePhase}
            livePhaseKind={livePhaseKind}
          />

          <div className="h-[320px] w-full sm:h-[520px] lg:h-[560px]">
            <FlightViewport3D
              specimenId={activeSpecimen.id}
              mode={activeMode}
              isPlaying={isPlaying}
              visualHz={visualHz}
              manualPhase={manualPhase}
              scrubTrigger={scrubTrigger}
              showTrajectory={showTrajectory}
              cameraPreset={cameraPreset}
              cameraPresetTrigger={cameraPresetTrigger}
              onPhaseSync={handlePhaseSync}
            />
          </div>

          <StageBottomDock
            activeSpecimen={activeSpecimen}
            isPlaying={isPlaying}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            visualHz={visualHz}
            onChangeVisualHz={setVisualHz}
            onResetSpeed={() => setVisualHz(activeSpecimen.defaultVisualHz)}
            livePhase={livePhase}
            onScrubPhase={handleScrubPhase}
            cameraPreset={cameraPreset}
            onSelectCamera={handleSelectCamera}
            showTrajectory={showTrajectory}
            onToggleTrajectory={() => setShowTrajectory((v) => !v)}
            dockCollapsed={dockCollapsed}
            onToggleDock={() => setDockCollapsed((c) => !c)}
          />
        </section>

        <SpecimenPassport
          technique={activeTechnique}
          specimen={activeSpecimen}
          activePhaseKind={livePhaseKind}
        />

        <footer className="border-t border-slate-200 pt-4 pb-6 text-xs text-slate-500">
          Повороти камери — перетягуванням мишею; масштаб — коліщатком. Повний перелік охоплює усі 3 гілки машучих хребетних та ключові конвергентні типи крила комах.
        </footer>
      </main>
    </div>
  );
}
