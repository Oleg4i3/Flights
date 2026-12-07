import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getWingPose, wrapPhase } from '../atlas/kinematics';
import type { CameraPreset, FlightModeOption, SpecimenId, StrokePhaseKind } from '../atlas/types';
import { buildAnimalRig, disposeAnimalRig, updateAnimalRig, type AnimalRig } from '../three/animalModels';

interface FlightViewport3DProps {
  specimenId: SpecimenId;
  mode: FlightModeOption;
  isPlaying: boolean;
  visualHz: number;
  manualPhase: number;
  scrubTrigger: number;
  showTrajectory: boolean;
  cameraPreset: CameraPreset;
  cameraPresetTrigger: number;
  onPhaseSync: (phase: number, phaseKind: StrokePhaseKind, liftShare: number) => void;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [2.75, 1.55, 2.95], target: [0, 0.05, 0] },
  front: { pos: [0, 0.28, 3.7], target: [0, 0.05, 0] },
  side: { pos: [3.7, 0.35, 0.05], target: [0, 0.05, 0] },
  top: { pos: [0, 3.85, 0.35], target: [0, 0, 0] },
};

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

export function FlightViewport3D({
  specimenId,
  mode,
  isPlaying,
  visualHz,
  manualPhase,
  scrubTrigger,
  showTrajectory,
  cameraPreset,
  cameraPresetTrigger,
  onPhaseSync,
}: FlightViewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Store reactive props in refs so WebGLRenderer mounts once and never resets on HUD state changes
  const stateRef = useRef({
    specimenId,
    mode,
    isPlaying,
    visualHz,
    manualPhase,
    scrubTrigger,
    showTrajectory,
    cameraPreset,
    cameraPresetTrigger,
    onPhaseSync,
  });

  stateRef.current = {
    specimenId,
    mode,
    isPlaying,
    visualHz,
    manualPhase,
    scrubTrigger,
    showTrajectory,
    cameraPreset,
    cameraPresetTrigger,
    onPhaseSync,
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
    renderer.domElement.setAttribute('aria-label', 'Інтерактивна 3D-сцена польоту');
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

    // Subtle measurement stage / grounded reference ring below flying animal
    const floorGeo = new THREE.CircleGeometry(3.2, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.92,
      metalness: 0.02,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -1.42;
    floorMesh.receiveShadow = !isSoftwareGl;
    scene.add(floorMesh);

    const ringGeo = new THREE.RingGeometry(1.78, 1.82, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = -1.4;
    scene.add(ringMesh);

    const gridHelper = new THREE.GridHelper(4.8, 12, 0xcbd5e1, 0xdbeafe);
    gridHelper.position.y = -1.41;
    scene.add(gridHelper);

    // Soft radial contact shadow directly under flying specimen
    const shadowDiscGeo = new THREE.CircleGeometry(0.85, 32);
    shadowDiscGeo.rotateX(-Math.PI / 2);
    const shadowDiscMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
    shadowDisc.position.y = -1.39;
    scene.add(shadowDisc);

    // Active animal rig
    let activeSpecimen: SpecimenId = stateRef.current.specimenId;
    let activeMode: FlightModeOption = stateRef.current.mode;
    let rig: AnimalRig = buildAnimalRig(activeSpecimen, activeMode);
    scene.add(rig.root);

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

    let phase = stateRef.current.manualPhase;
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
      if (cur.specimenId !== activeSpecimen || cur.mode !== activeMode) {
        scene.remove(rig.root);
        disposeAnimalRig(rig);
        activeSpecimen = cur.specimenId;
        activeMode = cur.mode;
        rig = buildAnimalRig(activeSpecimen, activeMode);
        scene.add(rig.root);
      }

      // Trigger smooth damped camera transition on preset click
      if (cur.cameraPresetTrigger !== lastTrigger) {
        lastTrigger = cur.cameraPresetTrigger;
        isCameraTransitioning = true;
      }

      if (isCameraTransitioning) {
        const targetCfg = CAMERA_PRESETS[cur.cameraPreset];
        _targetPos.set(...targetCfg.pos);
        _targetLook.set(...targetCfg.target);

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
      if (cur.scrubTrigger !== lastScrubTrigger) {
        lastScrubTrigger = cur.scrubTrigger;
        phase = wrapPhase(cur.manualPhase);
      } else if (cur.isPlaying) {
        phase = wrapPhase(phase + dt * cur.visualHz);
      }

      const pose = getWingPose(activeSpecimen, phase, activeMode);
      updateAnimalRig(rig, activeSpecimen, pose, cur.showTrajectory);

      // Modulate subtle contact shadow scale with body heave
      const shadowScale = 1 - pose.bodyHeave * 0.4;
      shadowDisc.scale.set(shadowScale, shadowScale, 1);

      // Sync lightweight phase readout to React HUD at <= 10 Hz
      if (now - lastUiSync > 100 || !cur.isPlaying) {
        lastUiSync = now;
        cur.onPhaseSync(phase, pose.phaseKind, pose.liftShare);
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
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      scene.remove(rig.root);
      disposeAnimalRig(rig);
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      gridHelper.dispose();
      shadowDiscGeo.dispose();
      shadowDiscMat.dispose();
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
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-6 text-center">
          <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-slate-900">
              3D-рендеринг тимчасово призупинено
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Контекст WebGL було втрачено або не підтримується у поточному вікні. Перезавантажте сторінку для відновлення 3D-сцени.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
