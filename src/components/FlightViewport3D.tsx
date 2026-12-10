import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FLIGHT_TECHNIQUES } from '../atlas/atlasData';
import { L, dec } from '../i18n';
import { getWingPose, wrapPhase } from '../atlas/kinematics';
import { FLIGHT_FACTS, formatLengthUk, getMotion, MANEUVER_BEATS, niceLength } from '../atlas/motion';
import { createGround, GROUND_Y } from '../three/ground';
import { getControl, maneuverOrgans, organName, organRoleUk, organsFor, type ControlKind, type Disturbance, type Organ } from '../atlas/stability';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import type { Highlighted } from '../three/animalModels';
import type { CameraPreset, FlightModeOption, SpecimenId, StrokePhaseKind } from '../atlas/types';
import { buildAnimalRig, disposeAnimalRig, updateAnimalRig, type AnimalRig } from '../three/animalModels';

interface FlightViewport3DProps {
  specimenId: SpecimenId;
  mode: FlightModeOption;
  hindLeadDeg: number;
  disturbance: Disturbance;
  isPlaying: boolean;
  visualHz: number;
  manualPhase: number;
  scrubTrigger: number;
  showTrajectory: boolean;
  /** траєкторії кінчиків крил (окремо від вихорів і маркерів) */
  showWingPaths?: boolean;
  cameraPreset: CameraPreset;
  cameraPresetTrigger: number;
  onPhaseSync: (phase: number, phaseKind: StrokePhaseKind) => void;
  /** спільний годинник фази для порівняння двох моделей */
  phaseSource?: () => number;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [2.75, 1.55, 2.95], target: [0, 0.05, 0] },
  front: { pos: [0, 0.28, 3.7], target: [0, 0.05, 0] },
  side: { pos: [3.7, 0.35, 0.05], target: [0, 0.05, 0] },
  top: { pos: [0, 3.85, 0.35], target: [0, 0, 0] },
};

const REAL_HZ = new Map(FLIGHT_TECHNIQUES.flatMap((t) => t.specimens.map((s) => [s.id, s.realHz] as const)));

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

export function FlightViewport3D({
  specimenId,
  mode,
  hindLeadDeg,
  disturbance,
  isPlaying,
  visualHz,
  manualPhase,
  scrubTrigger,
  showTrajectory,
  showWingPaths,
  cameraPreset,
  cameraPresetTrigger,
  onPhaseSync,
  phaseSource,
}: FlightViewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const scaleBarRef = useRef<HTMLDivElement | null>(null);
  const scaleLabelRef = useRef<HTMLSpanElement | null>(null);
  const motionLabelRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  // Store reactive props in refs so WebGLRenderer mounts once and never resets on HUD state changes
  const stateRef = useRef({
    specimenId,
    mode,
    hindLeadDeg,
    disturbance,
    isPlaying,
    visualHz,
    manualPhase,
    scrubTrigger,
    showTrajectory,
    showWingPaths,
    cameraPreset,
    cameraPresetTrigger,
    onPhaseSync,
    phaseSource,
  });

  stateRef.current = {
    specimenId,
    mode,
    hindLeadDeg,
    disturbance,
    isPlaying,
    visualHz,
    manualPhase,
    scrubTrigger,
    showTrajectory,
    showWingPaths,
    cameraPreset,
    cameraPresetTrigger,
    onPhaseSync,
    phaseSource,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setContextLost(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 520;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-label', L('Інтерактивна 3D-сцена польоту', 'Interactive 3D flight scene'));
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f5f9);
    scene.fog = new THREE.Fog(0xf1f5f9, 8.5, 20);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
    const initialPreset = CAMERA_PRESETS[stateRef.current.cameraPreset];
    camera.position.set(...initialPreset.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.6;
    controls.maxDistance = 8.5;
    controls.target.set(...initialPreset.target);

    // 3-point museum biomechanics lighting (warm key + cool hemi + rim)
    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
    keyLight.position.set(3.8, 5.2, 3.6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -2.6;
    keyLight.shadow.camera.right = 2.6;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -2.6;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.65);
    rimLight.position.set(-3.5, 2.2, -3.5);
    scene.add(rimLight);

    const ground = createGround();
    scene.add(ground.mesh);
    // слід на землі під час маневрів
    const trailGeo = new THREE.BufferGeometry();
    const trailPositions = new Float32Array(600 * 3);
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trailMat = new THREE.LineBasicMaterial({ color: 0xea580c });
    const trail = new THREE.Line(trailGeo, trailMat);
    trail.frustumCulled = false;
    scene.add(trail);
    let history: Array<{ x: number; z: number; beats: number }> = [];

    // Active animal rig
    let activeSpecimen: SpecimenId = stateRef.current.specimenId;
    let activeMode: FlightModeOption = stateRef.current.mode;
    let activeLead = stateRef.current.hindLeadDeg;
    let rig: AnimalRig = buildAnimalRig(activeSpecimen, activeMode, { hindLeadDeg: activeLead });
    scene.add(rig.root);
    // великим крилам потрібен ширший кадр
    const frameFor = (id: SpecimenId) => {
      camera.zoom = id === 'bat' || id === 'pterosaur' ? 0.76 : 1;
      camera.updateProjectionMatrix();
    };
    frameFor(activeSpecimen);

    // масштаб: скільки метрів в одиниці сцени
    let metersPerUnit = 1;
    let cell = 1;
    let beats = 1;
    let travel = { x: 0, z: 0 };
    let lastPhase: number | null = null;
    const rescale = () => {
      const modelSpan = 2 * Math.max(...rig.cycle.map((c) => Math.abs(c.tipRight.x)));
      metersPerUnit = FLIGHT_FACTS[activeSpecimen].span / modelSpan;
      cell = niceLength(0.9 * metersPerUnit) / metersPerUnit;
      beats = 1;
      history = [];
      lastPhase = null;
    };
    rescale();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Camera transition state (smooth damping, canceled on user OrbitControls start)
    let isCameraTransitioning = false;
    let lastTrigger = stateRef.current.cameraPresetTrigger;
    const onControlStart = () => {
      isCameraTransitioning = false;
    };
    controls.addEventListener('start', onControlStart);

    // дуга-індикатор пориву навколо відповідної осі
    const gustGeo = new THREE.TorusGeometry(1.15, 0.022, 8, 48, Math.PI * 0.7);
    const gustMat = new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true });
    const gustArc = new THREE.Mesh(gustGeo, gustMat);
    const gustHeadGeo = new THREE.ConeGeometry(0.07, 0.18, 12);
    const gustHead = new THREE.Mesh(gustHeadGeo, gustMat);
    gustHead.position.set(1.15 * Math.cos(Math.PI * 0.7), 1.15 * Math.sin(Math.PI * 0.7), 0);
    gustHead.rotation.z = Math.PI * 0.7;
    gustArc.add(gustHead);
    gustArc.visible = false;
    scene.add(gustArc);
    let controlTime = 0;
    let highlighted: Highlighted | null = null;

    // підказка при наведенні на рожевий орган
    const box = new THREE.Box3();
    const corner = new THREE.Vector3();
    let pointerPx: { x: number; y: number } | null = null;
    // Рухомі й дрібні органи важко влучити точно, тому шукаємо найближчий рожевий орган
    // у екранному прямокутнику з запасом і повторюємо пошук, поки тварина рухається.
    const updateTooltip = () => {
      const tip = tooltipRef.current;
      if (!tip) return;
      let organ: Organ | undefined;
      if (pointerPx && highlighted?.meshes.size) {
        const rect = renderer.domElement.getBoundingClientRect();
        const margin = 26;
        let best = Infinity;
        for (const [mesh, name] of highlighted.meshes) {
          if (!(mesh instanceof THREE.Mesh) || !mesh.visible) continue;
          box.setFromObject(mesh, true);
          if (box.isEmpty()) continue;
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (let i = 0; i < 8; i++) {
            corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
            const px = ((corner.x + 1) / 2) * rect.width;
            const py = ((1 - corner.y) / 2) * rect.height;
            x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
          }
          if (pointerPx.x < x0 - margin || pointerPx.x > x1 + margin || pointerPx.y < y0 - margin || pointerPx.y > y1 + margin) continue;
          const d = Math.hypot(pointerPx.x - (x0 + x1) / 2, pointerPx.y - (y0 + y1) / 2);
          if (d < best) {
            best = d;
            organ = name;
          }
        }
      }
      if (!organ) {
        tip.style.display = 'none';
        return;
      }
      const label = organName(organ);
      const title = label.charAt(0).toUpperCase() + label.slice(1);
      const text = organRoleUk(activeSpecimen, organ, activeMode);
      if (tip.dataset.key !== `${organ}|${text}`) {
        tip.dataset.key = `${organ}|${text}`;
        tip.replaceChildren();
        const strong = document.createElement('div');
        strong.className = 'font-semibold text-pink-700';
        strong.textContent = `${title} — ${L('стабілізує', 'stabilizes')}`;
        const body = document.createElement('div');
        body.textContent = text;
        tip.append(strong, body);
      }
      tip.style.display = 'block';
      const rect = renderer.domElement.getBoundingClientRect();
      tip.style.left = `${Math.max(4, Math.min(pointerPx!.x + 14, rect.width - 270))}px`;
      tip.style.top = `${Math.max(4, Math.min(pointerPx!.y + 14, rect.height - 100))}px`;
    };
    const onPointerMove = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerPx = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      updateTooltip();
    };
    const onPointerLeave = () => {
      pointerPx = null;
      if (tooltipRef.current) tooltipRef.current.style.display = 'none';
    };
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    let activeControl: ControlKind = 'off';

    let phase = stateRef.current.manualPhase;

    let followY = 0; // камера слідує за тілом, коли воно опускається на землю (складання крила вуховертки)
    let lastScrubTrigger = stateRef.current.scrubTrigger;
    let lastTimestamp = performance.now();
    let lastUiSync = 0;
    let disposed = false;
    let frameId = 0;

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      controls.update();
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 24);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTimestamp) / 1000, 0.1);
      lastTimestamp = now;

      const cur = stateRef.current;

      // Rebuild 3D rig if specimen or flight mode changed
      if (cur.specimenId !== activeSpecimen || cur.mode !== activeMode || cur.hindLeadDeg !== activeLead) {
        activeLead = cur.hindLeadDeg;
        scene.remove(rig.root);
        disposeAnimalRig(rig);
        activeSpecimen = cur.specimenId;
        activeMode = cur.mode;
        rig = buildAnimalRig(activeSpecimen, activeMode, { hindLeadDeg: activeLead });
        scene.add(rig.root);
        frameFor(activeSpecimen);
        rescale();
      }

      // Trigger smooth damped camera transition on preset click
      if (cur.cameraPresetTrigger !== lastTrigger) {
        lastTrigger = cur.cameraPresetTrigger;
        isCameraTransitioning = true;
      }

      if (isCameraTransitioning) {
        const targetCfg = CAMERA_PRESETS[cur.cameraPreset];
        _targetPos.set(targetCfg.pos[0], targetCfg.pos[1] + followY, targetCfg.pos[2]);
        _targetLook.set(targetCfg.target[0], targetCfg.target[1] + followY, targetCfg.target[2]);

        const dampFactor = 1 - Math.exp(-7 * Math.max(dt, 0.016));
        camera.position.lerp(_targetPos, dampFactor);
        controls.target.lerp(_targetLook, dampFactor);

        if (camera.position.distanceTo(_targetPos) < 0.02 && controls.target.distanceTo(_targetLook) < 0.02) {
          camera.position.copy(_targetPos);
          controls.target.copy(_targetLook);
          isCameraTransitioning = false;
        }
      }

      // Advance phase if playing, or accept manual scrubbing
      if (cur.phaseSource) {
        phase = cur.phaseSource();
      } else if (cur.scrubTrigger !== lastScrubTrigger) {
        lastScrubTrigger = cur.scrubTrigger;
        phase = wrapPhase(cur.manualPhase);
      } else if (cur.isPlaying) {
        phase = wrapPhase(phase + dt * cur.visualHz);
      }

      const pose = getWingPose(activeSpecimen, phase, activeMode, { hindLeadDeg: activeLead });
      const wantFollow = Math.abs(pose.bodyHeave) > 0.5 ? pose.bodyHeave * 0.55 : 0;
      const nextFollow = followY + (wantFollow - followY) * (1 - Math.exp(-6 * Math.max(dt, 0.016)));
      camera.position.y += nextFollow - followY;
      controls.target.y += nextFollow - followY;
      followY = nextFollow;
      const kind: ControlKind =
        activeSpecimen === 'bat' && activeMode === 'turn' ? 'turn' : MANEUVER_BEATS[activeMode] ? 'off' : cur.disturbance;
      if (kind !== activeControl) {
        activeControl = kind;
        controlTime = 0;
      } else if (cur.isPlaying) {
        controlTime += dt;
      }
      // рух відносно землі рахується в помахах, тому пауза й повзунок фази зупиняють і землю
      let dBeats = lastPhase === null ? 0 : phase - lastPhase;
      dBeats -= Math.round(dBeats);
      lastPhase = phase;
      beats = Math.max(0, beats + dBeats);
      const hz = REAL_HZ.get(activeSpecimen)!;
      const motion = getMotion(activeSpecimen, activeMode, beats, hz);
      travel.x += (motion.vx / hz) * dBeats / metersPerUnit;
      travel.z += (motion.vz / hz) * dBeats / metersPerUnit;
      ground.update(cell, travel.x, travel.z);

      const control = motion.control ?? getControl(kind, controlTime);
      if (activeMode === 'turn' && !motion.control) control.yaw = motion.heading;
      const maneuver = MANEUVER_BEATS[activeMode];
      const gusting = kind === 'roll' || kind === 'pitch' || kind === 'yaw';
      const organs = gusting ? organsFor(activeSpecimen, kind) : maneuverOrgans(activeSpecimen, activeMode);
      highlighted = updateAnimalRig(rig, activeSpecimen, pose, cur.showTrajectory, control, kind !== 'off' || !!maneuver, [...organs], cur.showWingPaths ?? cur.showTrajectory);
      if (pointerPx) updateTooltip();

      if (maneuver) {
        if (dBeats > 0) history.push({ x: travel.x, z: travel.z, beats });
        history = history.filter((p) => beats - p.beats < maneuver && p.beats <= beats).slice(-600);
      }
      trail.visible = !!maneuver && history.length > 1;
      history.forEach((p, i) => trailPositions.set([p.x - travel.x, GROUND_Y + 0.02, p.z - travel.z], i * 3));
      trailGeo.setDrawRange(0, history.length);
      trailGeo.attributes.position.needsUpdate = true;

      if (scaleBarRef.current && scaleLabelRef.current && motionLabelRef.current) {
        const pxPerUnit =
          ((container!.clientHeight / 2) * camera.zoom) /
          (Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(controls.target));
        scaleBarRef.current.style.width = `${Math.round(cell * pxPerUnit)}px`;
        scaleLabelRef.current.textContent = formatLengthUk(cell * metersPerUnit);
        const speed = Math.hypot(motion.vx, motion.vz);
        const perBeat = speed > 0 ? ` · ≈ ${dec(String(Number(speed.toPrecision(2))))} ${L('м/с', 'm/s')}, ${L('за помах', 'per beat')} ${formatLengthUk(speed / hz)}` : '';
        motionLabelRef.current.textContent = motion.noteUk + perBeat;
      }

      gustArc.visible = gusting && control.gust > 0.02;
      gustMat.opacity = control.gust;
      // крен — навколо поздовжньої осі, тангаж — поперечної, рискання — вертикальної
      if (kind === 'roll') gustArc.rotation.set(0, 0, 0);
      else if (kind === 'pitch') gustArc.rotation.set(0, -Math.PI / 2, 0);
      else gustArc.rotation.set(-Math.PI / 2, 0, 0);

      // Sync lightweight phase readout to React HUD at <= 10 Hz
      if (now - lastUiSync > 100 || !cur.isPlaying) {
        lastUiSync = now;
        cur.onPhaseSync(phase, pose.phaseKind);
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      scene.remove(rig.root);
      disposeAnimalRig(rig);
      gustGeo.dispose();
      gustHeadGeo.dispose();
      gustMat.dispose();
      ground.dispose();
      trailGeo.dispose();
      trailMat.dispose();
      envTex.dispose();

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        data-testid="flight-3d-canvas"
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />
      {/* лінійка масштабу: довжина дорівнює стороні клітинки землі */}
      <div className="pointer-events-none absolute bottom-2 left-2 max-w-[92%] rounded-lg bg-white/85 px-2.5 py-1.5 text-[11px] text-slate-700">
        <div className="flex items-center gap-2">
          <div ref={scaleBarRef} className="h-2 border-x-2 border-b-2 border-slate-900" />
          <span ref={scaleLabelRef} className="font-mono-tabular font-semibold text-slate-900" />
          <span className="text-slate-500">{L('= масштаб', '= scale')}</span>
        </div>
        <div ref={motionLabelRef} className="mt-0.5" />
      </div>
      <div
        ref={tooltipRef}
        role="tooltip"
        style={{ display: 'none' }}
        className="pointer-events-none absolute z-10 w-64 rounded-lg border border-pink-200 bg-white/95 px-2.5 py-2 text-[11px] leading-snug text-slate-700 shadow-md"
      />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-6 text-center">
          <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">
              {L('3D-рендеринг тимчасово призупинено', '3D rendering temporarily paused')}
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              {L('Контекст WebGL було втрачено або не підтримується у поточному вікні. Перезавантажте сторінку для відновлення 3D-сцени.', 'The WebGL context was lost or is not supported in this window. Reload the page to restore the 3D scene.')}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
