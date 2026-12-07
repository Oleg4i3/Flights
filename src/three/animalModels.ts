import * as THREE from 'three';
import { getWingPose } from '../atlas/kinematics';
import type { FlightModeOption, SpecimenId, StrokePhaseKind, WingPose } from '../atlas/types';

export interface MorphWingHandle {
  geo: THREE.BufferGeometry;
  baseXYZ: Float32Array;
  uArr: Float32Array;
  vArr: Float32Array;
  midZArr: Float32Array;
  sideSign: 1 | -1;
  camberAmp: number;
  twistAmp: number;
  bendAmp: number;
}

export interface AnimalRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftForeShoulder: THREE.Group;
  rightForeShoulder: THREE.Group;
  leftForeElbow?: THREE.Group;
  rightForeElbow?: THREE.Group;
  leftHindPivot?: THREE.Group;
  rightHindPivot?: THREE.Group;
  leftElytra?: THREE.Group;
  rightElytra?: THREE.Group;
  leftElytraPitch?: THREE.Group;
  rightElytraPitch?: THREE.Group;
  leftHaltere?: THREE.Group;
  rightHaltere?: THREE.Group;
  featherLouvresLeft: THREE.Mesh[];
  featherLouvresRight: THREE.Mesh[];
  fanPleatsLeft: THREE.Group[];
  fanPleatsRight: THREE.Group[];
  morphWings: MorphWingHandle[];
  wingtipMarkerLeft: THREE.Mesh;
  wingtipMarkerRight: THREE.Mesh;
  vortexRingLeft: THREE.Mesh;
  vortexRingRight: THREE.Mesh;
  trajectoryGroup: THREE.Group;
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

const PHASE_HEX: Record<StrokePhaseKind, number> = {
  downstroke: 0xdc2626,
  reversal: 0xd97706,
  upstroke: 0x2563eb,
};

interface BodyStation {
  z: number;
  rx: number;
  ry: number;
  yOff?: number;
  color?: number;
}

/**
 * Builds a sleek organic sculpted body along the Z axis from cross-section stations,
 * supporting non-circular cross sections, vertical curvature, and flush vertex-color banding.
 */
function createSculptedBody(
  stations: BodyStation[],
  radialSegs: number,
  geos: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const rings = stations.length;
  const cols = radialSegs + 1;
  const positions = new Float32Array(rings * cols * 3);
  const colors = new Float32Array(rings * cols * 3);
  const uvs = new Float32Array(rings * cols * 2);
  const indices: number[] = [];
  const tmpColor = new THREE.Color();

  for (let i = 0; i < rings; i++) {
    const st = stations[i];
    const vCoord = i / (rings - 1);
    const yOff = st.yOff ?? 0;
    tmpColor.setHex(st.color ?? 0xffffff);

    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * cols + j;
      const uCoord = j / radialSegs;
      const angle = uCoord * Math.PI * 2;
      const x = Math.cos(angle) * st.rx;
      const y = Math.sin(angle) * st.ry + yOff;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = st.z;

      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;

      uvs[idx * 2] = uCoord;
      uvs[idx * 2 + 1] = vCoord;
    }
  }

  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geos.push(geo);
  return geo;
}

function makeWingShape(points: Array<[number, number]>): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  return shape;
}

function createExtrudedWing(
  points: Array<[number, number]>,
  thickness: number,
  bevel: number,
  geos: THREE.BufferGeometry[],
): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(makeWingShape(points), {
    depth: thickness,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Lay wing flat in XZ plane (+X span, -Z trailing edge)
  geo.rotateX(Math.PI / 2);
  geos.push(geo);
  return geo;
}

/**
 * Creates a subdivided parametric wing mesh that can be dynamically morphed in real time
 * (chordwise camber, spanwise washout twist, and elastic spanwise tip bending).
 */
function createMorphableWing(
  sideSign: 1 | -1,
  spanLen: number,
  leadFn: (u: number) => number,
  trailFn: (u: number) => number,
  spanFn: ((u: number, v: number) => number) | undefined,
  geos: THREE.BufferGeometry[],
  morphList: MorphWingHandle[],
  options: {
    spanSegs?: number;
    chordSegs?: number;
    camberAmp?: number;
    twistAmp?: number;
    bendAmp?: number;
  } = {},
): THREE.BufferGeometry {
  const spanSegs = options.spanSegs ?? 12;
  const chordSegs = options.chordSegs ?? 6;
  const cols = chordSegs + 1;
  const rows = spanSegs + 1;
  const count = rows * cols;

  const positions = new Float32Array(count * 3);
  const baseXYZ = new Float32Array(count * 3);
  const uArr = new Float32Array(count);
  const vArr = new Float32Array(count);
  const midZArr = new Float32Array(count);
  const uvs = new Float32Array(count * 2);
  const indices: number[] = [];

  for (let i = 0; i <= spanSegs; i++) {
    const u = i / spanSegs;
    const zLead = leadFn(u);
    const zTrail = trailFn(u);
    const zMid = 0.5 * (zLead + zTrail);

    for (let j = 0; j <= chordSegs; j++) {
      const v = j / chordSegs;
      const idx = i * cols + j;
      const x = sideSign * (spanFn ? spanFn(u, v) : u * spanLen);
      const z = zLead + (zTrail - zLead) * v;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = 0;
      positions[idx * 3 + 2] = z;

      baseXYZ[idx * 3] = x;
      baseXYZ[idx * 3 + 1] = 0;
      baseXYZ[idx * 3 + 2] = z;

      uArr[idx] = u;
      vArr[idx] = v;
      midZArr[idx] = zMid;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < spanSegs; i++) {
    for (let j = 0; j < chordSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      if (sideSign === 1) {
        indices.push(a, b, d);
        indices.push(b, c, d);
      } else {
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geos.push(geo);

  morphList.push({
    geo,
    baseXYZ,
    uArr,
    vArr,
    midZArr,
    sideSign,
    camberAmp: options.camberAmp ?? 0.18,
    twistAmp: options.twistAmp ?? 1.0,
    bendAmp: options.bendAmp ?? 0.25,
  });

  return geo;
}

function applyWingMorph(
  handle: MorphWingHandle,
  camber: number,
  wingTwist: number,
  spanBend: number,
): void {
  const posAttr = handle.geo.attributes.position as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  const count = handle.uArr.length;

  for (let i = 0; i < count; i++) {
    const bx = handle.baseXYZ[i * 3];
    const bz = handle.baseXYZ[i * 3 + 2];
    const u = handle.uArr[i];
    const v = handle.vArr[i];
    const zMid = handle.midZArr[i];

    const chordOffset = bz - zMid;
    const twist = wingTwist * handle.twistAmp * u;
    const camberLift = camber * handle.camberAmp * 4 * v * (1 - v) * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.85);
    const bend = spanBend * handle.bendAmp * u * u;

    const dyTwist = -chordOffset * Math.sin(twist);
    const dzTwist = chordOffset * (Math.cos(twist) - 1);

    arr[i * 3] = bx;
    arr[i * 3 + 1] = camberLift + bend + dyTwist;
    arr[i * 3 + 2] = bz + dzTwist;
  }

  posAttr.needsUpdate = true;
  handle.geo.computeVertexNormals();
}

/**
 * Generates an authentic swallowtail/admiral-inspired wing CanvasTexture with
 * crisp dark venation, velvety outer margins, warm crimson-gold bands, and spots.
 */
function createButterflyTexture(
  isHindwing: boolean,
  textures: THREE.Texture[],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich dark-brown velvety base (u = X: 0 body -> 256 wingtip; v = Y: 0 leading -> 256 trailing)
    ctx.fillStyle = '#181210';
    ctx.fillRect(0, 0, 256, 256);

    if (!isHindwing) {
      // Forewing: warm ochre-gold base transitioning to bright crimson-orange discal band
      const grad = ctx.createLinearGradient(8, 128, 212, 165);
      grad.addColorStop(0, '#f59e0b');
      grad.addColorStop(0.5, '#ea580c');
      grad.addColorStop(1, '#dc2626');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(8, 32);
      ctx.quadraticCurveTo(132, 26, 206, 138);
      ctx.quadraticCurveTo(186, 224, 14, 232);
      ctx.closePath();
      ctx.fill();

      // Velvety dark costal bar along leading edge (v ~ 0) and outer marginal border (u -> 1)
      ctx.fillStyle = '#181210';
      ctx.fillRect(0, 0, 256, 24);
      ctx.beginPath();
      ctx.moveTo(184, 0);
      ctx.lineTo(256, 0);
      ctx.lineTo(256, 256);
      ctx.lineTo(156, 256);
      ctx.quadraticCurveTo(212, 145, 184, 0);
      ctx.fill();

      // Crisp white apical spots near outer apex (u ~ 0.85, v ~ 0.25)
      ctx.fillStyle = '#fefce8';
      for (const [sx, sy, r] of [
        [208, 46, 10],
        [226, 70, 8],
        [202, 78, 7],
        [232, 104, 6.5],
      ]) {
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Hindwing: luminous golden-amber inner field + velvety dark outer border
      const grad = ctx.createRadialGradient(62, 112, 16, 86, 118, 168);
      grad.addColorStop(0, '#fde047');
      grad.addColorStop(0.56, '#f59e0b');
      grad.addColorStop(0.78, '#b45309');
      grad.addColorStop(0.86, '#1c1917');
      grad.addColorStop(1, '#181210');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      // Blue submarginal lunule spots along outer dark border (u ~ 0.78..0.88)
      ctx.fillStyle = '#38bdf8';
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.arc(212 - k * 24, 58 + k * 44, 8, 0, Math.PI * 2);
        ctx.fill();
      }
      // Red anal eyespot near inner trailing tail lobe (u ~ 0.25, v ~ 0.85)
      ctx.fillStyle = '#e11d48';
      ctx.beginPath();
      ctx.arc(58, 214, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp radiating dark butterfly veins fanning from wing root (x=4) to outer border (x=250)
    ctx.strokeStyle = '#171210';
    ctx.lineWidth = 3.2;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.moveTo(4, 34 + i * 16);
      ctx.quadraticCurveTo(118, 36 + i * 25, 250, 22 + i * 37);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  textures.push(tex);
  return tex;
}

/**
 * Builds an explicit convex cambered beetle elytron shell in local rig space:
 * hinge at (0, 0, 0), length extending along -Z (0 .. -length), width along sideSign * X.
 */
function createElytronShell(
  sideSign: 1 | -1,
  length: number,
  width: number,
  domeHeight: number,
  geos: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const segS = 14;
  const segT = 8;
  const cols = segT + 1;
  const rows = segS + 1;
  const positions = new Float32Array(rows * cols * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segS; i++) {
    const s = i / segS;
    const z = -s * length;
    const wProfile =
      width * (0.28 * (1 - s) + 0.9 * Math.sin(Math.pow(s, 0.62) * Math.PI * 0.92));
    const archS = Math.sin(Math.pow(s, 0.72) * Math.PI);

    for (let j = 0; j <= segT; j++) {
      const t = j / segT;
      const idx = (i * cols + j) * 3;
      const x = sideSign * t * wProfile;
      // Highest along dorsal suture/mid-chord, curving downward cleanly at outer margin (t=1)
      const y = domeHeight * archS * (1.0 - 0.88 * Math.pow(t, 1.85)) - 0.03 * t * archS;

      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
    }
  }

  for (let i = 0; i < segS; i++) {
    for (let j = 0; j < segT; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      if (sideSign === 1) {
        indices.push(a, d, b);
        indices.push(b, d, c);
      } else {
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geos.push(geo);
  return geo;
}

function createTrajectoryLoop(
  specimenId: SpecimenId,
  mode: FlightModeOption,
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
): THREE.Group {
  const group = new THREE.Group();
  const samples = 64;
  const ptsRight: THREE.Vector3[] = [];
  const ptsLeft: THREE.Vector3[] = [];

  const span =
    specimenId === 'pterosaur'
      ? 2.15
      : specimenId === 'bat' || specimenId === 'columba'
        ? 1.75
        : specimenId === 'dragonfly' || specimenId === 'butterfly'
          ? 1.55
          : 1.35;

  const useHindTip =
    specimenId === 'strepsiptera' ||
    specimenId === 'beetle' ||
    specimenId === 'cetonia' ||
    specimenId === 'ptiliidae' ||
    specimenId === 'earwig';

  for (let i = 0; i < samples; i++) {
    const p = i / samples;
    const pose = getWingPose(specimenId, p, mode);
    const flap = useHindTip ? pose.hindFlap : pose.foreFlap;
    const sweep = useHindTip ? pose.hindSweep : pose.foreSweep;
    const fold = useHindTip ? pose.hindFold : pose.foreFold;
    const effSpan = span * (1 - fold * 0.36);

    const x = Math.cos(flap) * Math.cos(sweep) * effSpan;
    const y = Math.sin(flap) * effSpan + pose.bodyHeave;
    const z = -Math.sin(sweep) * effSpan * 0.72 + (useHindTip ? -0.18 : 0.08);
    ptsRight.push(new THREE.Vector3(x, y, z));
    ptsLeft.push(new THREE.Vector3(-x, y, z));
  }

  const curveR = new THREE.CatmullRomCurve3(ptsRight, true);
  const curveL = new THREE.CatmullRomCurve3(ptsLeft, true);
  const tubeR = new THREE.TubeGeometry(curveR, 64, 0.012, 6, true);
  const tubeL = new THREE.TubeGeometry(curveL, 64, 0.012, 6, true);
  geos.push(tubeR, tubeL);

  const mat = new THREE.MeshBasicMaterial({
    color: 0x64748b,
    transparent: true,
    opacity: 0.45,
  });
  mats.push(mat);

  group.add(new THREE.Mesh(tubeR, mat), new THREE.Mesh(tubeL, mat));
  return group;
}

export function buildAnimalRig(specimenId: SpecimenId, mode: FlightModeOption): AnimalRig {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const leftForeShoulder = new THREE.Group();
  const rightForeShoulder = new THREE.Group();
  bodyGroup.add(leftForeShoulder, rightForeShoulder);

  const featherLouvresLeft: THREE.Mesh[] = [];
  const featherLouvresRight: THREE.Mesh[] = [];
  const fanPleatsLeft: THREE.Group[] = [];
  const fanPleatsRight: THREE.Group[] = [];
  const morphWings: MorphWingHandle[] = [];

  const eyeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.15 }));
  const boneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.1 }));

  const markerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: PHASE_HEX.downstroke,
      emissive: PHASE_HEX.downstroke,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    }),
  );
  const markerGeo = trackGeo(new THREE.SphereGeometry(0.055, 16, 12));
  const wingtipMarkerLeft = new THREE.Mesh(markerGeo, markerMat);
  const wingtipMarkerRight = new THREE.Mesh(markerGeo, markerMat);

  const vortexMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const vortexGeo = trackGeo(new THREE.TorusGeometry(0.22, 0.018, 10, 28));
  const vortexRingLeft = new THREE.Mesh(vortexGeo, vortexMat);
  const vortexRingRight = new THREE.Mesh(vortexGeo, vortexMat);
  root.add(wingtipMarkerLeft, wingtipMarkerRight, vortexRingLeft, vortexRingRight);

  let leftForeElbow: THREE.Group | undefined;
  let rightForeElbow: THREE.Group | undefined;
  let leftHindPivot: THREE.Group | undefined;
  let rightHindPivot: THREE.Group | undefined;
  let leftElytra: THREE.Group | undefined;
  let rightElytra: THREE.Group | undefined;
  let leftElytraPitch: THREE.Group | undefined;
  let rightElytraPitch: THREE.Group | undefined;
  let leftHaltere: THREE.Group | undefined;
  let rightHaltere: THREE.Group | undefined;

  const addEyes = (xOff: number, y: number, z: number, radius = 0.045, customMat?: THREE.Material) => {
    const g = trackGeo(new THREE.SphereGeometry(radius, 14, 10));
    const m = customMat ?? eyeMat;
    const l = new THREE.Mesh(g, m);
    const r = new THREE.Mesh(g, m);
    l.position.set(-xOff, y, z);
    r.position.set(xOff, y, z);
    bodyGroup.add(l, r);
  };

  if (specimenId === 'passer' || specimenId === 'columba') {
    const isPigeon = specimenId === 'columba';
    const backCol = isPigeon ? 0x94a3b8 : 0x7c5338;
    const breastCol = isPigeon ? 0xcbd5e1 : 0xe5d3bc;
    const wingCol = isPigeon ? 0x64748b : 0x5c3c27;
    const featherCol = isPigeon ? 0x475569 : 0x432a1a;

    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }));
    const wingMat = trackMat(new THREE.MeshStandardMaterial({ color: wingCol, roughness: 0.7, side: THREE.DoubleSide }));
    const featherMat = trackMat(new THREE.MeshStandardMaterial({ color: featherCol, roughness: 0.65 }));
    const beakMat = trackMat(new THREE.MeshStandardMaterial({ color: isPigeon ? 0x475569 : 0xd97706, roughness: 0.35 }));

    // Sculpted bird body (tapered tail -> deep keel breast -> slender neck -> head base)
    const birdGeo = createSculptedBody(
      [
        { z: -0.46, rx: 0.015, ry: 0.015, yOff: 0.03, color: backCol },
        { z: -0.34, rx: 0.11, ry: 0.1, yOff: 0.02, color: backCol },
        { z: -0.15, rx: 0.21, ry: 0.2, yOff: -0.02, color: breastCol },
        { z: 0.08, rx: 0.23, ry: 0.24, yOff: -0.03, color: breastCol },
        { z: 0.25, rx: 0.17, ry: 0.18, yOff: 0.04, color: backCol },
        { z: 0.37, rx: 0.11, ry: 0.12, yOff: 0.12, color: backCol },
        { z: 0.45, rx: 0.02, ry: 0.02, yOff: 0.15, color: backCol },
      ],
      18,
      geos,
    );
    const torso = new THREE.Mesh(birdGeo, bodyMat);
    torso.castShadow = true;
    bodyGroup.add(torso);

    const headMat = trackMat(new THREE.MeshStandardMaterial({ color: backCol, roughness: 0.72 }));
    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(isPigeon ? 0.14 : 0.155, 16, 12)), headMat);
    head.scale.set(0.95, 0.96, 1.12);
    head.position.set(0, 0.17, 0.44);
    head.castShadow = true;
    bodyGroup.add(head);

    const beakGeo = trackGeo(new THREE.ConeGeometry(0.042, 0.17, 12));
    beakGeo.rotateX(Math.PI / 2);
    const beak = new THREE.Mesh(beakGeo, beakMat);
    beak.position.set(0, 0.155, 0.63);
    bodyGroup.add(beak);
    addEyes(0.105, 0.195, 0.5, 0.034);

    // Tucked feet
    const footGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.012, 0.18, 6));
    footGeo.rotateX(Math.PI / 2.3);
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(footGeo, beakMat);
      f.position.set(side * 0.08, -0.2, -0.18);
      bodyGroup.add(f);
    }

    const tailGeo = createExtrudedWing(
      [
        [0, 0],
        [0.24, -0.58],
        [-0.24, -0.58],
      ],
      0.016,
      0.004,
      geos,
    );
    const tail = new THREE.Mesh(tailGeo, featherMat);
    tail.position.set(0, 0.03, -0.4);
    tail.rotation.x = 0.1;
    bodyGroup.add(tail);

    leftForeShoulder.position.set(-0.18, 0.07, 0.14);
    rightForeShoulder.position.set(0.18, 0.07, 0.14);

    leftForeElbow = new THREE.Group();
    rightForeElbow = new THREE.Group();
    leftForeElbow.position.set(-0.68, 0, 0);
    rightForeElbow.position.set(0.68, 0, 0);
    leftForeShoulder.add(leftForeElbow);
    rightForeShoulder.add(rightForeElbow);

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      const innerGeo = createMorphableWing(
        side,
        0.7,
        (u) => 0.08 - u * 0.03,
        (u) => -0.42 - u * 0.04,
        undefined,
        geos,
        morphWings,
        { spanSegs: 8, chordSegs: 5, camberAmp: 0.2, twistAmp: 0.35, bendAmp: 0.08 },
      );
      const innerMesh = new THREE.Mesh(innerGeo, wingMat);
      innerMesh.castShadow = true;
      target.add(innerMesh);
    }

    const numPrimaries = 6;
    const primaryGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.015, isPigeon ? 0.58 : 0.44));
    for (let i = 0; i < numPrimaries; i++) {
      const spanFrac = i / (numPrimaries - 1);
      const lenScale = isPigeon ? 1.15 - spanFrac * 0.25 : 1.0 - spanFrac * 0.2;
      const mR = new THREE.Mesh(primaryGeo, featherMat);
      mR.scale.set(1, 1, lenScale);
      mR.position.set(0.12 + i * 0.135, 0, -0.18);
      mR.rotation.y = -0.14 - spanFrac * 0.22;
      mR.castShadow = true;
      rightForeElbow.add(mR);
      featherLouvresRight.push(mR);

      const mL = new THREE.Mesh(primaryGeo, featherMat);
      mL.scale.set(1, 1, lenScale);
      mL.position.set(-(0.12 + i * 0.135), 0, -0.18);
      mL.rotation.y = 0.14 + spanFrac * 0.22;
      mL.castShadow = true;
      leftForeElbow.add(mL);
      featherLouvresLeft.push(mL);
    }

    const sparGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.014, 0.92, 8));
    sparGeo.rotateZ(Math.PI / 2);
    const sparR = new THREE.Mesh(sparGeo, boneMat);
    sparR.position.set(0.46, 0.01, 0.04);
    const sparL = new THREE.Mesh(sparGeo, boneMat);
    sparL.position.set(-0.46, 0.01, 0.04);
    rightForeElbow.add(sparR);
    leftForeElbow.add(sparL);
  } else if (specimenId === 'hummingbird') {
    const emeraldMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.42 }));
    const headEmeraldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.26, metalness: 0.48 }));
    const throatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.2, metalness: 0.58 }));
    const wingMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.15, side: THREE.DoubleSide }));
    const beakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25 }));

    // Sculpted hovering hummingbird body (sleek teardrop with deep breast keel)
    const humGeo = createSculptedBody(
      [
        { z: -0.34, rx: 0.012, ry: 0.012, yOff: 0.02, color: 0x047857 },
        { z: -0.22, rx: 0.085, ry: 0.08, yOff: 0.01, color: 0x059669 },
        { z: -0.02, rx: 0.155, ry: 0.16, yOff: -0.01, color: 0x10b981 },
        { z: 0.16, rx: 0.145, ry: 0.155, yOff: 0.01, color: 0x34d399 },
        { z: 0.28, rx: 0.095, ry: 0.1, yOff: 0.06, color: 0x059669 },
        { z: 0.35, rx: 0.02, ry: 0.02, yOff: 0.08, color: 0x059669 },
      ],
      18,
      geos,
    );
    const torso = new THREE.Mesh(humGeo, emeraldMat);
    torso.castShadow = true;
    bodyGroup.add(torso);

    const gorgetGeo = trackGeo(new THREE.SphereGeometry(0.115, 14, 10));
    gorgetGeo.scale(1, 0.72, 1.05);
    const gorget = new THREE.Mesh(gorgetGeo, throatMat);
    gorget.position.set(0, 0.01, 0.27);
    bodyGroup.add(gorget);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115, 14, 12)), headEmeraldMat);
    head.position.set(0, 0.1, 0.35);
    bodyGroup.add(head);

    const beakGeo = trackGeo(new THREE.ConeGeometry(0.018, 0.5, 10));
    beakGeo.rotateX(Math.PI / 2);
    const beak = new THREE.Mesh(beakGeo, beakMat);
    beak.position.set(0, 0.08, 0.66);
    bodyGroup.add(beak);
    addEyes(0.082, 0.13, 0.4, 0.026);

    // Forked hummingbird tail fan
    const tailGeo = createExtrudedWing([[0, 0], [0.19, -0.42], [0.04, -0.33], [-0.04, -0.33], [-0.19, -0.42]], 0.014, 0.003, geos);
    const tail = new THREE.Mesh(tailGeo, wingMat);
    tail.position.set(0, 0.01, -0.31);
    tail.rotation.x = -0.18;
    bodyGroup.add(tail);

    leftForeShoulder.position.set(-0.125, 0.05, 0.12);
    rightForeShoulder.position.set(0.125, 0.05, 0.12);

    // Dynamic morphable hummingbird swept blade wing (camber, washout twist, elastic tip bend!)
    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      const bladeGeo = createMorphableWing(
        side,
        1.22,
        (u) => 0.04 + 0.07 * Math.sin(u * Math.PI * 0.85) - 0.05 * u * u,
        (u) => -0.18 - 0.11 * Math.sin(u * Math.PI * 0.6) + 0.1 * u * u,
        undefined,
        geos,
        morphWings,
        { spanSegs: 12, chordSegs: 6, camberAmp: 0.24, twistAmp: 1.0, bendAmp: 0.32 },
      );
      const wing = new THREE.Mesh(bladeGeo, wingMat);
      wing.castShadow = true;
      target.add(wing);

      const sparGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.006, 0.72, 6));
      sparGeo.rotateZ(Math.PI / 2);
      const spar = new THREE.Mesh(sparGeo, boneMat);
      spar.position.set(side * 0.36, 0.008, 0.06);
      target.add(spar);
    }
  } else if (specimenId === 'hawkmoth') {
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }));
    const headMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.76 }));
    const wingMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.56, side: THREE.DoubleSide }));
    const hindWingMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.52, side: THREE.DoubleSide }));

    // Sculpted fusiform Sphingidae body with tapered abdomen + flush golden side bands
    const hawkGeo = createSculptedBody(
      [
        { z: -0.52, rx: 0.015, ry: 0.015, yOff: -0.02, color: 0x57534e },
        { z: -0.36, rx: 0.08, ry: 0.075, yOff: -0.01, color: 0xfbbf24 },
        { z: -0.22, rx: 0.125, ry: 0.115, yOff: 0, color: 0x57534e },
        { z: -0.08, rx: 0.15, ry: 0.14, yOff: 0.01, color: 0xfbbf24 },
        { z: 0.1, rx: 0.175, ry: 0.165, yOff: 0.01, color: 0x78716c },
        { z: 0.28, rx: 0.145, ry: 0.14, yOff: 0.02, color: 0x57534e },
        { z: 0.39, rx: 0.03, ry: 0.03, yOff: 0.02, color: 0x57534e },
      ],
      16,
      geos,
    );
    bodyGroup.add(new THREE.Mesh(hawkGeo, bodyMat));

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.105, 12, 10)), headMat);
    head.position.set(0, 0.025, 0.42);
    bodyGroup.add(head);
    addEyes(0.08, 0.045, 0.45, 0.038);

    const probGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.007, 0.44, 8));
    probGeo.rotateX(Math.PI / 2);
    const prob = new THREE.Mesh(probGeo, eyeMat);
    prob.position.set(0, -0.01, 0.68);
    bodyGroup.add(prob);

    // Feathered antennae
    const antGeo = trackGeo(new THREE.CylinderGeometry(0.009, 0.005, 0.26, 6));
    antGeo.rotateX(Math.PI / 3);
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(antGeo, headMat);
      ant.position.set(side * 0.065, 0.11, 0.53);
      ant.rotation.z = -side * 0.32;
      bodyGroup.add(ant);
    }

    leftForeShoulder.position.set(-0.14, 0.06, 0.16);
    rightForeShoulder.position.set(0.14, 0.06, 0.16);

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      // Morphable swept forewing (pronounced spanwise bend, washout twist, camber!)
      const foreGeo = createMorphableWing(
        side,
        1.22,
        (u) => 0.05 + 0.11 * u - 0.04 * u * u,
        (u) => -0.32 + 0.06 * u,
        undefined,
        geos,
        morphWings,
        { spanSegs: 12, chordSegs: 6, camberAmp: 0.28, twistAmp: 1.0, bendAmp: 0.42 },
      );
      target.add(new THREE.Mesh(foreGeo, wingMat));

      const hindGeo = createMorphableWing(
        side,
        0.68,
        (u) => -0.18 - 0.04 * u,
        (u) => -0.52 + 0.12 * u * u,
        undefined,
        geos,
        morphWings,
        { spanSegs: 8, chordSegs: 4, camberAmp: 0.22, twistAmp: 0.8, bendAmp: 0.3 },
      );
      target.add(new THREE.Mesh(hindGeo, hindWingMat));
    }
  } else if (specimenId === 'bat') {
    const furMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    const headMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.82 }));
    const membraneMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x57534e,
        roughness: 0.45,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      }),
    );
    const thumbMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.35 }));

    // Sculpted pear-shaped bat torso (narrow pelvis -> full pectoral chest -> neck)
    const batTorsoGeo = createSculptedBody(
      [
        { z: -0.34, rx: 0.06, ry: 0.055, yOff: 0, color: 0x44403c },
        { z: -0.2, rx: 0.12, ry: 0.11, yOff: 0, color: 0x44403c },
        { z: 0.02, rx: 0.18, ry: 0.16, yOff: 0.01, color: 0x57534e },
        { z: 0.18, rx: 0.16, ry: 0.15, yOff: 0.03, color: 0x57534e },
        { z: 0.28, rx: 0.1, ry: 0.1, yOff: 0.06, color: 0x44403c },
        { z: 0.35, rx: 0.02, ry: 0.02, yOff: 0.07, color: 0x44403c },
      ],
      16,
      geos,
    );
    bodyGroup.add(new THREE.Mesh(batTorsoGeo, furMat));

    // Bat head + snout muzzle + cupped pinna ears
    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.125, 14, 12)), headMat);
    head.position.set(0, 0.085, 0.34);
    bodyGroup.add(head);

    const snoutGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.12, 10));
    snoutGeo.rotateX(Math.PI / 2);
    const snout = new THREE.Mesh(snoutGeo, headMat);
    snout.position.set(0, 0.065, 0.46);
    bodyGroup.add(snout);
    addEyes(0.068, 0.105, 0.42, 0.024);

    // Sculpted cupped ears
    const earShape = new THREE.Shape();
    earShape.moveTo(-0.04, 0);
    earShape.quadraticCurveTo(-0.06, 0.18, 0.01, 0.26);
    earShape.quadraticCurveTo(0.06, 0.16, 0.04, 0);
    earShape.closePath();
    const earGeo = trackGeo(new THREE.ExtrudeGeometry(earShape, { depth: 0.015, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004 }));
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, membraneMat);
      ear.position.set(side * 0.075, 0.17, 0.32);
      ear.rotation.z = -side * 0.25;
      ear.rotation.y = side * 0.3;
      bodyGroup.add(ear);
    }

    // Hind legs + ankles + uropatagium tail membrane between legs!
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.014, 0.38, 6));
    legGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, headMat);
      leg.position.set(side * 0.1, -0.02, -0.45);
      leg.rotation.y = side * 0.22;
      bodyGroup.add(leg);
    }
    const tailMemGeo = createExtrudedWing([[0, -0.3], [0.16, -0.58], [0, -0.66], [-0.16, -0.58]], 0.008, 0, geos);
    const tailMem = new THREE.Mesh(tailMemGeo, membraneMat);
    tailMem.position.set(0, -0.01, 0);
    bodyGroup.add(tailMem);

    // Realistic Armwing (humerus -> elbow -> forearm -> wrist + free thumb) + Handwing (4 splayed digits + scalloped margins)
    leftForeShoulder.position.set(-0.15, 0.04, 0.14);
    rightForeShoulder.position.set(0.15, 0.04, 0.14);

    leftForeElbow = new THREE.Group();
    rightForeElbow = new THREE.Group();
    leftForeElbow.position.set(-0.66, 0, 0.1);
    rightForeElbow.position.set(0.66, 0, 0.1);
    leftForeShoulder.add(leftForeElbow);
    rightForeShoulder.add(rightForeElbow);

    // Armwing patagium (stretching back toward body ankle with realistic concave trailing edge)
    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      const armMemGeo = createMorphableWing(
        side,
        0.66,
        (u) => 0.02 + 0.09 * u,
        (u) => -0.66 + 0.1 * Math.sin(u * Math.PI) + 0.06 * u,
        undefined,
        geos,
        morphWings,
        { spanSegs: 8, chordSegs: 6, camberAmp: 0.24, twistAmp: 0.4, bendAmp: 0.08 },
      );
      target.add(new THREE.Mesh(armMemGeo, membraneMat));

      // Humerus + Forearm struts (bent elbow curve!)
      const humerusGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.016, 0.34, 6));
      humerusGeo.rotateZ(Math.PI / 2);
      const hum = new THREE.Mesh(humerusGeo, boneMat);
      hum.position.set(side * 0.15, 0.006, -0.05);
      hum.rotation.y = side * 0.45;
      const radiusGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.014, 0.42, 6));
      radiusGeo.rotateZ(Math.PI / 2);
      const rad = new THREE.Mesh(radiusGeo, boneMat);
      rad.position.set(side * 0.47, 0.008, 0.01);
      rad.rotation.y = -side * 0.38;
      target.add(hum, rad);
    }

    // Handwing chiropatagium with characteristic scalloped concave membrane between 4 digits (II-V)!
    const handShapeR = new THREE.Shape();
    handShapeR.moveTo(0, 0.01); // wrist
    handShapeR.lineTo(0.82, 0.07); // digit II leading edge
    handShapeR.lineTo(1.18, -0.03); // digit III longest wingtip
    handShapeR.quadraticCurveTo(0.92, -0.18, 0.85, -0.44); // scallop III -> IV
    handShapeR.quadraticCurveTo(0.56, -0.42, 0.35, -0.68); // scallop IV -> V
    handShapeR.quadraticCurveTo(0.18, -0.58, 0, -0.6); // scallop V -> inner plagiopatagium
    handShapeR.closePath();

    const handGeoR = trackGeo(new THREE.ExtrudeGeometry(handShapeR, { depth: 0.01, bevelEnabled: false, curveSegments: 12 }));
    handGeoR.rotateX(Math.PI / 2);
    const handGeoL = handGeoR.clone();
    handGeoL.scale(-1, 1, 1);
    geos.push(handGeoL);
    rightForeElbow.add(new THREE.Mesh(handGeoR, membraneMat));
    leftForeElbow.add(new THREE.Mesh(handGeoL, membraneMat));

    // 4 elongated fingers (Digits II, III, IV, V) radiating from wrist
    const fingerEndpoints: Array<[number, number]> = [
      [0.82, 0.06],
      [1.18, -0.03],
      [0.85, -0.44],
      [0.35, -0.68],
    ];
    for (const [fx, fz] of fingerEndpoints) {
      const len = Math.hypot(fx, fz);
      const fGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.007, len, 6));
      fGeo.rotateZ(Math.PI / 2);

      const fR = new THREE.Mesh(fGeo, boneMat);
      fR.position.set(fx / 2, 0.005, fz / 2);
      fR.rotation.y = Math.atan2(-fz, fx);
      rightForeElbow.add(fR);

      const fL = new THREE.Mesh(fGeo, boneMat);
      fL.position.set(-fx / 2, 0.005, fz / 2);
      fL.rotation.y = -Math.atan2(-fz, fx);
      leftForeElbow.add(fL);
    }

    // Hooked FREE THUMB (1st digit, protruding forward/up off the wrist!)
    const thumbGeo = trackGeo(new THREE.ConeGeometry(0.022, 0.17, 8));
    thumbGeo.rotateX(Math.PI / 2.4);
    for (const side of [-1, 1]) {
      const thumb = new THREE.Mesh(thumbGeo, thumbMat);
      thumb.position.set(side * 0.02, 0.04, 0.11);
      (side === 1 ? rightForeElbow : leftForeElbow).add(thumb);
    }
  } else if (specimenId === 'pterosaur') {
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 }));
    const headMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.65 }));
    const crestMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.55 }));
    const membraneMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    const sparMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.42 }));

    const pteroGeo = createSculptedBody(
      [
        { z: -0.34, rx: 0.04, ry: 0.035, yOff: 0, color: 0x92400e },
        { z: -0.12, rx: 0.14, ry: 0.12, yOff: 0, color: 0xb45309 },
        { z: 0.12, rx: 0.16, ry: 0.15, yOff: 0.02, color: 0xd97706 },
        { z: 0.28, rx: 0.08, ry: 0.08, yOff: 0.07, color: 0xb45309 },
      ],
      14,
      geos,
    );
    bodyGroup.add(new THREE.Mesh(pteroGeo, bodyMat));

    const neckGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.085, 0.36, 10));
    neckGeo.rotateX(Math.PI / 3);
    const neck = new THREE.Mesh(neckGeo, headMat);
    neck.position.set(0, 0.12, 0.38);
    bodyGroup.add(neck);

    const beakGeo = trackGeo(new THREE.ConeGeometry(0.065, 0.68, 10));
    beakGeo.rotateX(Math.PI / 2);
    const beak = new THREE.Mesh(beakGeo, headMat);
    beak.position.set(0, 0.24, 0.78);
    bodyGroup.add(beak);

    const crestGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.56, 8));
    crestGeo.rotateX(-Math.PI / 2.2);
    const crest = new THREE.Mesh(crestGeo, crestMat);
    crest.position.set(0, 0.32, 0.26);
    bodyGroup.add(crest);
    addEyes(0.06, 0.26, 0.54, 0.024);

    leftForeShoulder.position.set(-0.14, 0.05, 0.14);
    rightForeShoulder.position.set(0.14, 0.05, 0.14);

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      const wingGeo = createMorphableWing(
        side,
        2.08,
        (u) => 0.06 + 0.08 * Math.sin(u * Math.PI * 0.55) - 0.12 * u * u,
        (u) => -0.48 + 0.42 * Math.pow(u, 0.9),
        undefined,
        geos,
        morphWings,
        { spanSegs: 12, chordSegs: 5, camberAmp: 0.2, twistAmp: 0.55, bendAmp: 0.16 },
      );
      target.add(new THREE.Mesh(wingGeo, membraneMat));

      const sparGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.009, 2.08, 8));
      sparGeo.rotateZ(Math.PI / 2);
      const spar = new THREE.Mesh(sparGeo, sparMat);
      spar.position.set(side * 1.04, 0.012, 0.02);
      target.add(spar);

      const pteroidGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.008, 0.28, 6));
      pteroidGeo.rotateX(Math.PI / 2);
      const pte = new THREE.Mesh(pteroidGeo, sparMat);
      pte.position.set(side * 0.55, 0.012, 0.16);
      pte.rotation.y = -side * 0.35;
      target.add(pte);
    }
  } else if (specimenId === 'dragonfly') {
    const thoraxMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.38 }));
    const abdMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.32 }));
    const wingMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        roughness: 0.22,
        transparent: true,
        opacity: 0.56,
        side: THREE.DoubleSide,
      }),
    );

    const thorax = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 14, 12)), thoraxMat);
    thorax.scale.set(0.95, 1.05, 1.35);
    bodyGroup.add(thorax);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.13, 14, 12)), thoraxMat);
    head.position.set(0, 0.04, 0.28);
    bodyGroup.add(head);
    addEyes(0.085, 0.06, 0.31, 0.068);

    // Segmented tapered dragonfly abdomen
    const abdStations: BodyStation[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      abdStations.push({
        z: -0.14 - t * 1.12,
        rx: 0.055 - t * 0.022 + (i % 2 === 0 ? 0.006 : -0.003),
        ry: 0.055 - t * 0.022,
        color: i % 2 === 0 ? 0x0ea5e9 : 0x0369a1,
      });
    }
    bodyGroup.add(new THREE.Mesh(createSculptedBody(abdStations, 12, geos), abdMat));

    leftForeShoulder.position.set(-0.13, 0.08, 0.08);
    rightForeShoulder.position.set(0.13, 0.08, 0.08);
    leftHindPivot = new THREE.Group();
    rightHindPivot = new THREE.Group();
    leftHindPivot.position.set(-0.13, 0.06, -0.1);
    rightHindPivot.position.set(0.13, 0.06, -0.1);
    bodyGroup.add(leftHindPivot, rightHindPivot);

    for (const side of [-1, 1] as const) {
      const fTarget = side === 1 ? rightForeShoulder : leftForeShoulder;
      const foreGeo = createMorphableWing(
        side,
        1.44,
        (u) => 0.03 + 0.01 * u,
        (u) => -0.1 - 0.07 * Math.sin(u * Math.PI * 0.8),
        undefined,
        geos,
        morphWings,
        { spanSegs: 10, chordSegs: 4, camberAmp: 0.14, twistAmp: 0.65, bendAmp: 0.2 },
      );
      fTarget.add(new THREE.Mesh(foreGeo, wingMat));
      const fVeinGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.006, 1.43, 6));
      fVeinGeo.rotateZ(Math.PI / 2);
      const fVein = new THREE.Mesh(fVeinGeo, boneMat);
      fVein.position.set(side * 0.71, 0.008, 0.03);
      fTarget.add(fVein);

      const hTarget = side === 1 ? rightHindPivot : leftHindPivot;
      const hindGeo = createMorphableWing(
        side,
        1.38,
        (u) => 0.02,
        (u) => -0.26 + 0.11 * u,
        undefined,
        geos,
        morphWings,
        { spanSegs: 10, chordSegs: 4, camberAmp: 0.14, twistAmp: 0.65, bendAmp: 0.2 },
      );
      hTarget.add(new THREE.Mesh(hindGeo, wingMat));
      const hVeinGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.006, 1.37, 6));
      hVeinGeo.rotateZ(Math.PI / 2);
      const hVein = new THREE.Mesh(hVeinGeo, boneMat);
      hVein.position.set(side * 0.68, 0.008, 0.015);
      hTarget.add(hVein);
    }
  } else if (specimenId === 'bee') {
    const thoraxMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.85 }));
    const goldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 }));
    const abdMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46 }));
    const wingMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x94a3b8,
        roughness: 0.22,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
      }),
    );

    const thorax = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.21, 14, 12)), thoraxMat);
    thorax.scale.set(0.95, 0.92, 1.05);
    thorax.position.set(0, 0, 0.14);
    bodyGroup.add(thorax);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.135, 12, 10)), thoraxMat);
    head.position.set(0, 0.01, 0.37);
    bodyGroup.add(head);
    addEyes(0.095, 0.03, 0.41, 0.045);

    // Bent bee antennae
    const antGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.006, 0.18, 6));
    antGeo.rotateX(Math.PI / 3);
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(antGeo, thoraxMat);
      ant.position.set(side * 0.055, 0.09, 0.49);
      ant.rotation.z = -side * 0.28;
      bodyGroup.add(ant);
    }

    // Smooth sculpted bee abdomen with FLAT, FLUSH alternating amber & black vertex-colored stripes!
    const beeAbdStations: BodyStation[] = [
      { z: -0.72, rx: 0.01, ry: 0.01, yOff: -0.05, color: 0x1c1917 },
      { z: -0.64, rx: 0.1, ry: 0.09, yOff: -0.045, color: 0x1c1917 },
      { z: -0.56, rx: 0.175, ry: 0.16, yOff: -0.04, color: 0x1c1917 },
      { z: -0.5, rx: 0.21, ry: 0.195, yOff: -0.035, color: 0xf59e0b },
      { z: -0.43, rx: 0.23, ry: 0.21, yOff: -0.03, color: 0xf59e0b },
      { z: -0.39, rx: 0.235, ry: 0.215, yOff: -0.025, color: 0x1c1917 },
      { z: -0.32, rx: 0.235, ry: 0.215, yOff: -0.02, color: 0x1c1917 },
      { z: -0.28, rx: 0.225, ry: 0.205, yOff: -0.018, color: 0xf59e0b },
      { z: -0.2, rx: 0.2, ry: 0.185, yOff: -0.015, color: 0xf59e0b },
      { z: -0.16, rx: 0.175, ry: 0.16, yOff: -0.012, color: 0x1c1917 },
      { z: -0.09, rx: 0.11, ry: 0.1, yOff: -0.008, color: 0xf59e0b },
      { z: -0.03, rx: 0.04, ry: 0.04, yOff: -0.004, color: 0x1c1917 },
    ];
    bodyGroup.add(new THREE.Mesh(createSculptedBody(beeAbdStations, 20, geos), abdMat));

    // Tucked bee legs
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.01, 0.22, 6));
    legGeo.rotateX(Math.PI / 4);
    for (const side of [-1, 1]) {
      for (const lz of [0.18, 0.05, -0.08]) {
        const l = new THREE.Mesh(legGeo, thoraxMat);
        l.position.set(side * 0.15, -0.16, lz);
        l.rotation.z = side * 0.28;
        bodyGroup.add(l);
      }
    }

    leftForeShoulder.position.set(-0.18, 0.1, 0.12);
    rightForeShoulder.position.set(0.18, 0.1, 0.12);

    const beeLeadGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.006, 1.16, 6));
    beeLeadGeo.rotateZ(Math.PI / 2);
    const beeSeamGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.005, 0.84, 6));
    beeSeamGeo.rotateZ(Math.PI / 2);

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      const foreGeo = createMorphableWing(
        side,
        1.16,
        (u) => 0.04 + 0.01 * u,
        (u) => -0.18 - 0.03 * Math.sin(u * Math.PI),
        undefined,
        geos,
        morphWings,
        { spanSegs: 10, chordSegs: 4, camberAmp: 0.18, twistAmp: 0.85, bendAmp: 0.25 },
      );
      const hindGeo = createMorphableWing(
        side,
        0.84,
        (u) => -0.18,
        (u) => -0.34 + 0.05 * u,
        undefined,
        geos,
        morphWings,
        { spanSegs: 8, chordSegs: 4, camberAmp: 0.15, twistAmp: 0.7, bendAmp: 0.18 },
      );
      const lead = new THREE.Mesh(beeLeadGeo, boneMat);
      lead.position.set(side * 0.58, 0.008, 0.04);
      const seam = new THREE.Mesh(beeSeamGeo, goldMat);
      seam.position.set(side * 0.42, 0.008, -0.185);
      target.add(new THREE.Mesh(foreGeo, wingMat), new THREE.Mesh(hindGeo, wingMat), lead, seam);
    }
  } else if (specimenId === 'fly' || specimenId === 'mosquito' || specimenId === 'strepsiptera') {
    const isMosq = specimenId === 'mosquito';
    const isStrep = specimenId === 'strepsiptera';

    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: isStrep ? 0.36 : 0.46,
        metalness: isStrep ? 0.32 : 0.22,
      }),
    );
    const headMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMosq ? 0x57534e : isStrep ? 0x1e293b : 0x334155,
        roughness: 0.45,
      }),
    );
    const flyEyeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMosq ? 0x0f172a : isStrep ? 0x0f172a : 0xb91c1c,
        roughness: 0.2,
      }),
    );
    const wingMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: isStrep ? 0x64748b : isMosq ? 0x7dd3fc : 0x64748b,
        roughness: 0.24,
        transparent: true,
        opacity: isStrep ? 0.72 : 0.66,
        side: THREE.DoubleSide,
      }),
    );
    const haltereMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 }));

    const thorax = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(isMosq ? 0.13 : 0.19, 14, 12)),
      headMat,
    );
    thorax.scale.set(0.95, 0.95, 1.15);
    thorax.position.set(0, 0.02, 0.11);
    bodyGroup.add(thorax);

    const head = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(isMosq ? 0.085 : 0.13, 12, 10)),
      headMat,
    );
    head.position.set(0, 0.04, 0.31);
    bodyGroup.add(head);
    addEyes(isMosq ? 0.055 : 0.085, 0.05, 0.35, isMosq ? 0.042 : 0.072, flyEyeMat);

    if (isMosq) {
      const probGeo = trackGeo(new THREE.CylinderGeometry(0.009, 0.005, 0.42, 6));
      probGeo.rotateX(Math.PI / 2);
      const prob = new THREE.Mesh(probGeo, eyeMat);
      prob.position.set(0, 0.01, 0.56);
      bodyGroup.add(prob);

      const mosqAbd: BodyStation[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        mosqAbd.push({
          z: -0.06 - t * 0.72,
          rx: 0.055 - t * 0.025,
          ry: 0.055 - t * 0.025,
          yOff: -0.02 - t * 0.04,
          color: i % 2 === 0 ? 0x57534e : 0xa8a29e,
        });
      }
      bodyGroup.add(new THREE.Mesh(createSculptedBody(mosqAbd, 12, geos), bodyMat));

      // Long trailing mosquito legs
      const legGeo = trackGeo(new THREE.CylinderGeometry(0.006, 0.004, 0.72, 5));
      legGeo.rotateX(Math.PI / 3);
      for (const side of [-1, 1]) {
        const l = new THREE.Mesh(legGeo, headMat);
        l.position.set(side * 0.16, -0.22, -0.3);
        l.rotation.z = side * 0.24;
        bodyGroup.add(l);
      }
    } else {
      const flyAbd: BodyStation[] = [
        { z: -0.58, rx: 0.015, ry: 0.015, yOff: -0.03, color: 0x334155 },
        { z: -0.44, rx: 0.12, ry: 0.1, yOff: -0.025, color: isStrep ? 0x1e293b : 0x475569 },
        { z: -0.28, rx: 0.165, ry: 0.145, yOff: -0.02, color: isStrep ? 0x334155 : 0x64748b },
        { z: -0.14, rx: 0.16, ry: 0.14, yOff: -0.015, color: isStrep ? 0x1e293b : 0x475569 },
        { z: -0.04, rx: 0.07, ry: 0.06, yOff: -0.01, color: 0x334155 },
      ];
      bodyGroup.add(new THREE.Mesh(createSculptedBody(flyAbd, 16, geos), bodyMat));
    }

    const buildHaltere = (sideSign: number) => {
      const hGroup = new THREE.Group();
      const stemGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.01, 0.25, 6));
      stemGeo.rotateZ(Math.PI / 2);
      const stem = new THREE.Mesh(stemGeo, haltereMat);
      stem.position.set(sideSign * 0.125, 0, 0);
      const knob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.048, 10, 8)), haltereMat);
      knob.position.set(sideSign * 0.26, 0, 0);
      hGroup.add(stem, knob);
      return hGroup;
    };

    if (isStrep) {
      leftHaltere = buildHaltere(-1);
      rightHaltere = buildHaltere(1);
      leftHaltere.position.set(-0.16, 0.08, 0.16);
      rightHaltere.position.set(0.16, 0.08, 0.16);
      bodyGroup.add(leftHaltere, rightHaltere);

      leftHindPivot = new THREE.Group();
      rightHindPivot = new THREE.Group();
      leftHindPivot.position.set(-0.14, 0.06, -0.08);
      rightHindPivot.position.set(0.14, 0.06, -0.08);
      bodyGroup.add(leftHindPivot, rightHindPivot);

      for (const side of [-1, 1] as const) {
        const target = side === 1 ? rightHindPivot : leftHindPivot;
        const fanGeo = createMorphableWing(
          side,
          1.2,
          (u) => 0.04 + 0.14 * u,
          (u) => -0.25 - 0.36 * Math.sin(u * Math.PI * 0.8),
          undefined,
          geos,
          morphWings,
          { spanSegs: 10, chordSegs: 5, camberAmp: 0.22, twistAmp: 0.85, bendAmp: 0.26 },
        );
        target.add(new THREE.Mesh(fanGeo, wingMat));

        const strepLeadGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.006, 1.18, 6));
        strepLeadGeo.rotateZ(Math.PI / 2);
        const strepRadialGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.004, 1.1, 6));
        strepRadialGeo.rotateZ(Math.PI / 2);
        const lead = new THREE.Mesh(strepLeadGeo, boneMat);
        lead.position.set(side * 0.59, 0.008, 0.11);
        lead.rotation.y = side * 0.11;
        const rad = new THREE.Mesh(strepRadialGeo, boneMat);
        rad.position.set(side * 0.54, 0.008, -0.15);
        rad.rotation.y = -side * 0.22;
        target.add(lead, rad);
      }
    } else {
      leftForeShoulder.position.set(-0.15, 0.09, 0.12);
      rightForeShoulder.position.set(0.15, 0.09, 0.12);

      for (const side of [-1, 1] as const) {
        const target = side === 1 ? rightForeShoulder : leftForeShoulder;
        const wGeo = createMorphableWing(
          side,
          isMosq ? 1.24 : 1.22,
          (u) => 0.035 + 0.04 * u,
          isMosq
            ? (u) => -0.12 - 0.03 * Math.sin(u * Math.PI)
            : (u) => -0.2 - 0.14 * Math.sin(u * Math.PI * 0.8),
          undefined,
          geos,
          morphWings,
          { spanSegs: 10, chordSegs: 5, camberAmp: 0.18, twistAmp: 0.8, bendAmp: 0.2 },
        );
        target.add(new THREE.Mesh(wGeo, wingMat));

        const dipLeadGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.006, 1.2, 6));
        dipLeadGeo.rotateZ(Math.PI / 2);
        const dipSubGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.004, 1.05, 6));
        dipSubGeo.rotateZ(Math.PI / 2);
        const lead = new THREE.Mesh(dipLeadGeo, boneMat);
        lead.position.set(side * 0.6, 0.008, 0.05);
        const sub = new THREE.Mesh(dipSubGeo, boneMat);
        sub.position.set(side * 0.52, 0.008, -0.07);
        sub.rotation.y = -side * 0.11;
        target.add(lead, sub);
      }

      leftHaltere = buildHaltere(-1);
      rightHaltere = buildHaltere(1);
      leftHaltere.position.set(-0.14, 0.05, -0.08);
      rightHaltere.position.set(0.14, 0.05, -0.08);
      bodyGroup.add(leftHaltere, rightHaltere);
    }
  } else if (specimenId === 'butterfly') {
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }));
    const headMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 }));
    const foreTex = createButterflyTexture(false, textures);
    const hindTex = createButterflyTexture(true, textures);
    const foreMat = trackMat(new THREE.MeshStandardMaterial({ map: foreTex, roughness: 0.58, side: THREE.DoubleSide }));
    const hindMat = trackMat(new THREE.MeshStandardMaterial({ map: hindTex, roughness: 0.58, side: THREE.DoubleSide }));

    // Sculpted fuzzy butterfly thorax + slender tapered curved segmented abdomen!
    const bflyBody: BodyStation[] = [
      { z: -0.62, rx: 0.012, ry: 0.012, yOff: -0.04, color: 0x1e293b },
      { z: -0.45, rx: 0.042, ry: 0.04, yOff: -0.03, color: 0x334155 },
      { z: -0.24, rx: 0.056, ry: 0.055, yOff: -0.015, color: 0x1e293b },
      { z: -0.04, rx: 0.075, ry: 0.072, yOff: 0, color: 0x334155 },
      { z: 0.14, rx: 0.1, ry: 0.095, yOff: 0.01, color: 0x0f172a },
      { z: 0.29, rx: 0.08, ry: 0.08, yOff: 0.015, color: 0x1e293b },
      { z: 0.38, rx: 0.02, ry: 0.02, yOff: 0.02, color: 0x1e293b },
    ];
    bodyGroup.add(new THREE.Mesh(createSculptedBody(bflyBody, 14, geos), bodyMat));

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 12, 10)), headMat);
    head.position.set(0, 0.03, 0.42);
    bodyGroup.add(head);
    addEyes(0.06, 0.04, 0.44, 0.038);

    // Coiled proboscis spiral under head
    const coilGeo = trackGeo(new THREE.TorusGeometry(0.04, 0.008, 6, 14, Math.PI * 1.6));
    coilGeo.rotateY(Math.PI / 2);
    const coil = new THREE.Mesh(coilGeo, headMat);
    coil.position.set(0, -0.03, 0.48);
    bodyGroup.add(coil);

    // Clubbed butterfly antennae
    const antGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.005, 0.42, 6));
    antGeo.rotateX(Math.PI / 3.2);
    const clubGeo = trackGeo(new THREE.SphereGeometry(0.018, 8, 6));
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(antGeo, headMat);
      ant.position.set(side * 0.1, 0.18, 0.58);
      ant.rotation.z = -side * 0.32;
      const club = new THREE.Mesh(clubGeo, headMat);
      club.position.set(side * 0.16, 0.29, 0.76);
      bodyGroup.add(ant, club);
    }

    leftForeShoulder.position.set(-0.075, 0.055, 0.14);
    rightForeShoulder.position.set(0.075, 0.055, 0.14);
    leftHindPivot = new THREE.Group();
    rightHindPivot = new THREE.Group();
    leftHindPivot.position.set(-0.075, 0.03, -0.05);
    rightHindPivot.position.set(0.075, 0.03, -0.05);
    bodyGroup.add(leftHindPivot, rightHindPivot);

    // Rounded-apical morphable forewing + broad scalloped morphable hindwing
    for (const side of [-1, 1] as const) {
      const fTarget = side === 1 ? rightForeShoulder : leftForeShoulder;
      const foreGeo = createMorphableWing(
        side,
        1.48,
        // Swept convex costal curve that rounds nicely at the wingtip (u -> 1)
        (u) => 0.04 + 0.48 * Math.sin(u * Math.PI * 0.62) - 0.28 * Math.pow(u, 3),
        (u) => -0.26 - 0.14 * Math.sin(u * Math.PI * 0.85) + 0.18 * Math.pow(u, 3),
        (u, v) => (0.1 + 1.38 * Math.sin(u * Math.PI * 0.5)) * (1 - 0.12 * v * Math.pow(u, 2)),
        geos,
        morphWings,
        { spanSegs: 12, chordSegs: 7, camberAmp: 0.22, twistAmp: 0.85, bendAmp: 0.36 },
      );
      fTarget.add(new THREE.Mesh(foreGeo, foreMat));

      const hTarget = side === 1 ? rightHindPivot : leftHindPivot;
      const hindGeo = createMorphableWing(
        side,
        1.06,
        (u) => 0.02 - 0.18 * Math.pow(u, 1.5),
        // Scalloped rounded hindwing margin with subtle swallowtail projection around u=0.58!
        (u) => -0.58 - 0.16 * Math.sin(u * Math.PI) + 0.15 * Math.pow(u, 2) - 0.12 * Math.exp(-Math.pow((u - 0.6) / 0.12, 2)),
        (u, v) => (0.08 + 0.96 * Math.sin(u * Math.PI * 0.5)) * (1 - 0.22 * v * Math.pow(u, 1.5)),
        geos,
        morphWings,
        { spanSegs: 12, chordSegs: 6, camberAmp: 0.2, twistAmp: 0.75, bendAmp: 0.28 },
      );
      hTarget.add(new THREE.Mesh(hindGeo, hindMat));
    }
  } else if (specimenId === 'beetle' || specimenId === 'cetonia') {
    const isCetonia = specimenId === 'cetonia';
    const shellMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: isCetonia ? 0x059669 : 0x92400e,
        roughness: isCetonia ? 0.18 : 0.32,
        metalness: isCetonia ? 0.68 : 0.18,
        clearcoat: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.65 }));
    const wingMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.28,
        transparent: true,
        opacity: 0.74,
        side: THREE.DoubleSide,
      }),
    );

    const pronotum = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.26, 16, 12)), shellMat);
    pronotum.scale.set(1.05, 0.72, 0.85);
    pronotum.position.set(0, 0.02, 0.24);
    bodyGroup.add(pronotum);

    const abd = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.3, 16, 12)), bodyMat);
    abd.scale.set(1.0, 0.68, 1.42);
    abd.position.set(0, -0.04, -0.18);
    bodyGroup.add(abd);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.14, 12, 10)), bodyMat);
    head.position.set(0, 0.0, 0.48);
    bodyGroup.add(head);
    addEyes(0.1, 0.02, 0.52, 0.035);

    // Lamellate scarab antennae + tucked legs
    const antGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.006, 0.18, 6));
    antGeo.rotateZ(Math.PI / 3);
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(antGeo, bodyMat);
      ant.position.set(side * 0.14, 0.02, 0.56);
      ant.rotation.y = side * 0.3;
      bodyGroup.add(ant);
    }

    // Two-stage nested glider elytra hinges (Yaw outward -> Dihedral lift & Glider angle-of-attack!)
    leftElytra = new THREE.Group();
    rightElytra = new THREE.Group();
    leftElytra.position.set(-0.02, 0.14, 0.12);
    rightElytra.position.set(0.02, 0.14, 0.12);
    bodyGroup.add(leftElytra, rightElytra);

    leftElytraPitch = new THREE.Group();
    rightElytraPitch = new THREE.Group();
    leftElytra.add(leftElytraPitch);
    rightElytra.add(rightElytraPitch);

    // Convex cambered glider elytron shells (hinged at pronotum rear x=±0.02, extending along -Z)
    const elyGeoR = createElytronShell(1, 0.74, 0.3, 0.14, geos);
    const elyGeoL = createElytronShell(-1, 0.74, 0.3, 0.14, geos);

    rightElytraPitch.add(new THREE.Mesh(elyGeoR, shellMat));
    leftElytraPitch.add(new THREE.Mesh(elyGeoL, shellMat));

    leftHindPivot = new THREE.Group();
    rightHindPivot = new THREE.Group();
    leftHindPivot.position.set(-0.2, 0.03, 0.04);
    rightHindPivot.position.set(0.2, 0.03, 0.04);
    bodyGroup.add(leftHindPivot, rightHindPivot);

    const bLeadGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.007, 1.24, 6));
    bLeadGeo.rotateZ(Math.PI / 2);

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightHindPivot : leftHindPivot;
      const hindGeo = createMorphableWing(
        side,
        1.26,
        (u) => 0.03 + 0.02 * u,
        (u) => -0.14 - 0.24 * Math.sin(u * Math.PI * 0.78),
        undefined,
        geos,
        morphWings,
        { spanSegs: 10, chordSegs: 5, camberAmp: 0.2, twistAmp: 0.9, bendAmp: 0.28 },
      );
      const bVein = new THREE.Mesh(bLeadGeo, boneMat);
      bVein.position.set(side * 0.62, 0.008, 0.035);
      target.add(new THREE.Mesh(hindGeo, wingMat), bVein);
    }
  } else if (specimenId === 'locust' || specimenId === 'earwig') {
    const isEarwig = specimenId === 'earwig';
    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: isEarwig ? 0.35 : 0.58,
      }),
    );
    const headMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isEarwig ? 0x78350f : 0x4d7c0f,
        roughness: isEarwig ? 0.35 : 0.58,
      }),
    );
    const tegMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isEarwig ? 0x451a03 : 0x84cc16,
        roughness: 0.55,
      }),
    );
    const fanMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: isEarwig ? 0xf59e0b : 0x65a30d,
        roughness: 0.28,
        transparent: true,
        opacity: 0.84,
        side: THREE.DoubleSide,
      }),
    );
    const veinMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isEarwig ? 0x451a03 : 0x365314,
        roughness: 0.5,
      }),
    );

    if (isEarwig) {
      const earBody: BodyStation[] = [
        { z: -0.46, rx: 0.07, ry: 0.05, yOff: 0, color: 0x78350f },
        { z: -0.2, rx: 0.105, ry: 0.075, yOff: 0, color: 0x92400e },
        { z: 0.14, rx: 0.095, ry: 0.075, yOff: 0.01, color: 0x78350f },
        { z: 0.42, rx: 0.08, ry: 0.07, yOff: 0.01, color: 0x92400e },
      ];
      bodyGroup.add(new THREE.Mesh(createSculptedBody(earBody, 14, geos), bodyMat));
    } else {
      // Sculpted segmented locust abdomen + arched pronotum saddle!
      const locBody: BodyStation[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const z = -0.62 + t * 1.12;
        const rx = i < 7 ? 0.045 + t * 0.15 : 0.145 - (t - 0.7) * 0.12;
        const ry = rx * 0.95;
        locBody.push({
          z,
          rx,
          ry,
          yOff: -0.02 + Math.sin(t * Math.PI) * 0.03,
          color: i % 2 === 0 ? 0x4d7c0f : 0x65a30d,
        });
      }
      bodyGroup.add(new THREE.Mesh(createSculptedBody(locBody, 14, geos), bodyMat));

      // Arched shield-like pronotum saddle over thorax
      const saddleGeo = trackGeo(new THREE.CylinderGeometry(0.155, 0.165, 0.34, 12, 1, false, -Math.PI * 0.55, Math.PI * 1.1));
      saddleGeo.rotateX(Math.PI / 2);
      saddleGeo.rotateZ(Math.PI / 2);
      const saddle = new THREE.Mesh(saddleGeo, tegMat);
      saddle.position.set(0, 0.035, 0.32);
      bodyGroup.add(saddle);
    }

    // Orthopteran vertical sculpted head
    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(isEarwig ? 0.095 : 0.13, 12, 10)), headMat);
    head.scale.set(0.85, isEarwig ? 0.85 : 1.18, 0.92);
    head.position.set(0, isEarwig ? 0.02 : -0.01, 0.56);
    bodyGroup.add(head);
    addEyes(isEarwig ? 0.065 : 0.085, 0.04, 0.59, 0.035);

    const antGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.005, isEarwig ? 0.32 : 0.28, 6));
    antGeo.rotateX(Math.PI / 3);
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(antGeo, veinMat);
      ant.position.set(side * 0.055, 0.09, 0.72);
      ant.rotation.z = -side * 0.24;
      bodyGroup.add(ant);
    }

    if (isEarwig) {
      const cercusGeo = trackGeo(new THREE.TorusGeometry(0.14, 0.02, 6, 16, Math.PI * 0.75));
      const cL = new THREE.Mesh(cercusGeo, tegMat);
      cL.rotation.x = Math.PI / 2;
      cL.rotation.z = Math.PI * 0.65;
      cL.position.set(-0.02, 0, -0.55);
      const cR = new THREE.Mesh(cercusGeo, tegMat);
      cR.rotation.x = Math.PI / 2;
      cR.rotation.z = -Math.PI * 0.4;
      cR.position.set(0.02, 0, -0.55);
      bodyGroup.add(cL, cR);
    } else {
      // Sculpted locust jumping hind legs (stout tapered femur angled up-back + slender tibia angled down-back)
      const femurGeo = trackGeo(new THREE.ConeGeometry(0.058, 0.56, 8));
      femurGeo.rotateX(-Math.PI / 2.6);
      const tibiaGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.009, 0.56, 6));
      tibiaGeo.rotateX(Math.PI / 3.2);
      for (const side of [-1, 1]) {
        const femur = new THREE.Mesh(femurGeo, headMat);
        femur.position.set(side * 0.175, 0.01, -0.24);
        const tibia = new THREE.Mesh(tibiaGeo, veinMat);
        tibia.position.set(side * 0.185, -0.14, -0.48);
        bodyGroup.add(femur, tibia);
      }
    }

    if (isEarwig) {
      leftElytra = new THREE.Group();
      rightElytra = new THREE.Group();
      leftElytra.position.set(-0.04, 0.11, 0.22);
      rightElytra.position.set(0.04, 0.11, 0.22);
      bodyGroup.add(leftElytra, rightElytra);
      leftElytraPitch = new THREE.Group();
      rightElytraPitch = new THREE.Group();
      leftElytra.add(leftElytraPitch);
      rightElytra.add(rightElytraPitch);
      const tGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.025, 0.24));
      const tR = new THREE.Mesh(tGeo, tegMat);
      tR.position.set(0.04, 0, -0.1);
      const tL = new THREE.Mesh(tGeo, tegMat);
      tL.position.set(-0.04, 0, -0.1);
      rightElytraPitch.add(tR);
      leftElytraPitch.add(tL);
    } else {
      leftForeShoulder.position.set(-0.12, 0.1, 0.24);
      rightForeShoulder.position.set(0.12, 0.1, 0.24);
      const tegGeoR = createExtrudedWing([[0, 0.04], [1.34, 0.03], [1.3, -0.14], [0, -0.14]], 0.014, 0, geos);
      const tegGeoL = tegGeoR.clone();
      tegGeoL.scale(-1, 1, 1);
      geos.push(tegGeoL);
      rightForeShoulder.add(new THREE.Mesh(tegGeoR, tegMat));
      leftForeShoulder.add(new THREE.Mesh(tegGeoL, tegMat));

      const tegVeinGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.008, 1.32, 6));
      tegVeinGeo.rotateZ(Math.PI / 2);
      const tvR = new THREE.Mesh(tegVeinGeo, veinMat);
      tvR.position.set(0.66, 0.008, 0.03);
      const tvL = new THREE.Mesh(tegVeinGeo, veinMat);
      tvL.position.set(-0.66, 0.008, 0.03);
      rightForeShoulder.add(tvR);
      leftForeShoulder.add(tvL);
    }

    leftHindPivot = new THREE.Group();
    rightHindPivot = new THREE.Group();
    leftHindPivot.position.set(-0.11, 0.08, 0.06);
    rightHindPivot.position.set(0.11, 0.08, 0.06);
    bodyGroup.add(leftHindPivot, rightHindPivot);

    const numPleats = 5;
    const pleatGeoR = createExtrudedWing([[0, 0.01], [1.24, 0.04], [1.14, -0.28], [0, -0.09]], 0.008, 0, geos);
    const pleatGeoL = pleatGeoR.clone();
    pleatGeoL.scale(-1, 1, 1);
    geos.push(pleatGeoL);

    const pleatVeinGeo = trackGeo(new THREE.CylinderGeometry(0.009, 0.004, 1.2, 6));
    pleatVeinGeo.rotateZ(Math.PI / 2);

    for (let i = 0; i < numPleats; i++) {
      const pR = new THREE.Group();
      const mR = new THREE.Mesh(pleatGeoR, fanMat);
      const vR = new THREE.Mesh(pleatVeinGeo, veinMat);
      vR.position.set(0.6, 0.006, 0.01);
      pR.add(mR, vR);
      pR.userData.baseSweep = -i * 0.21;
      rightHindPivot.add(pR);
      fanPleatsRight.push(pR);

      const pL = new THREE.Group();
      const mL = new THREE.Mesh(pleatGeoL, fanMat);
      const vL = new THREE.Mesh(pleatVeinGeo, veinMat);
      vL.position.set(-0.6, 0.006, 0.01);
      pL.add(mL, vL);
      pL.userData.baseSweep = i * 0.21;
      leftHindPivot.add(pL);
      fanPleatsLeft.push(pL);
    }
  } else {
    // thrips or ptiliidae (ptilopterygy: narrow shaft + bristled comb)
    const isPtiliidae = specimenId === 'ptiliidae';
    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isPtiliidae ? 0x451a03 : 0x1e293b,
        roughness: 0.42,
      }),
    );
    const bristleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.55 }));

    if (isPtiliidae) {
      const carapace = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 14, 12)), bodyMat);
      carapace.scale.set(0.95, 0.72, 1.3);
      bodyGroup.add(carapace);

      leftElytra = new THREE.Group();
      rightElytra = new THREE.Group();
      leftElytra.position.set(-0.04, 0.12, 0.1);
      rightElytra.position.set(0.04, 0.12, 0.1);
      bodyGroup.add(leftElytra, rightElytra);
      leftElytraPitch = new THREE.Group();
      rightElytraPitch = new THREE.Group();
      leftElytra.add(leftElytraPitch);
      rightElytra.add(rightElytraPitch);

      const elyGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.03, 0.34));
      const eR = new THREE.Mesh(elyGeo, bodyMat);
      eR.position.set(0.08, 0, -0.14);
      const eL = new THREE.Mesh(elyGeo, bodyMat);
      eL.position.set(-0.08, 0, -0.14);
      rightElytraPitch.add(eR);
      leftElytraPitch.add(eL);
    } else {
      const thripsGeo = createSculptedBody(
        [
          { z: -0.5, rx: 0.015, ry: 0.015, color: 0x0f172a },
          { z: -0.25, rx: 0.085, ry: 0.075, color: 0x1e293b },
          { z: 0.05, rx: 0.095, ry: 0.085, color: 0x334155 },
          { z: 0.35, rx: 0.085, ry: 0.075, color: 0x1e293b },
        ],
        12,
        geos,
      );
      bodyGroup.add(new THREE.Mesh(thripsGeo, bodyMat));
    }

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 12, 10)), bodyMat);
    head.position.set(0, 0.02, isPtiliidae ? 0.32 : 0.45);
    bodyGroup.add(head);
    addEyes(0.06, 0.04, isPtiliidae ? 0.36 : 0.49, 0.03);

    const buildBristleWing = (sideSign: number, targetGroup: THREE.Group, spanLen: number) => {
      const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.01, spanLen, 6));
      shaftGeo.rotateZ(Math.PI / 2);
      const shaft = new THREE.Mesh(shaftGeo, bodyMat);
      shaft.position.set(sideSign * (spanLen / 2), 0, 0);
      targetGroup.add(shaft);

      const bristleGeo = trackGeo(new THREE.CylinderGeometry(0.005, 0.003, 0.36, 4));
      bristleGeo.rotateX(Math.PI / 2);
      for (let i = 0; i < 12; i++) {
        const x = sideSign * (0.2 + (i / 11) * (spanLen - 0.22));
        const bFront = new THREE.Mesh(bristleGeo, bristleMat);
        bFront.position.set(x, 0, 0.14);
        bFront.rotation.y = sideSign * 0.18;
        const bBack = new THREE.Mesh(bristleGeo, bristleMat);
        bBack.position.set(x, 0, -0.18);
        bBack.rotation.y = -sideSign * 0.24;
        targetGroup.add(bFront, bBack);
      }
    };

    if (isPtiliidae) {
      leftHindPivot = new THREE.Group();
      rightHindPivot = new THREE.Group();
      leftHindPivot.position.set(-0.14, 0.06, 0.02);
      rightHindPivot.position.set(0.14, 0.06, 0.02);
      bodyGroup.add(leftHindPivot, rightHindPivot);
      buildBristleWing(-1, leftHindPivot, 1.32);
      buildBristleWing(1, rightHindPivot, 1.32);
    } else {
      leftForeShoulder.position.set(-0.08, 0.06, 0.14);
      rightForeShoulder.position.set(0.08, 0.06, 0.14);
      buildBristleWing(-1, leftForeShoulder, 1.24);
      buildBristleWing(1, rightForeShoulder, 1.24);

      leftHindPivot = new THREE.Group();
      rightHindPivot = new THREE.Group();
      leftHindPivot.position.set(-0.08, 0.04, -0.02);
      rightHindPivot.position.set(0.08, 0.04, -0.02);
      bodyGroup.add(leftHindPivot, rightHindPivot);
      buildBristleWing(-1, leftHindPivot, 1.12);
      buildBristleWing(1, rightHindPivot, 1.12);
    }
  }

  const trajectoryGroup = createTrajectoryLoop(specimenId, mode, geos, mats);
  root.add(trajectoryGroup);

  return {
    root,
    bodyGroup,
    leftForeShoulder,
    rightForeShoulder,
    leftForeElbow,
    rightForeElbow,
    leftHindPivot,
    rightHindPivot,
    leftElytra,
    rightElytra,
    leftElytraPitch,
    rightElytraPitch,
    leftHaltere,
    rightHaltere,
    featherLouvresLeft,
    featherLouvresRight,
    fanPleatsLeft,
    fanPleatsRight,
    morphWings,
    wingtipMarkerLeft,
    wingtipMarkerRight,
    vortexRingLeft,
    vortexRingRight,
    trajectoryGroup,
    disposables: { geometries: geos, materials: mats, textures },
  };
}

export function updateAnimalRig(
  rig: AnimalRig,
  specimenId: SpecimenId,
  pose: WingPose,
  showTrajectory: boolean,
): void {
  rig.bodyGroup.position.y = pose.bodyHeave;
  rig.bodyGroup.rotation.x = pose.bodyPitch;

  // Forewings
  rig.rightForeShoulder.rotation.set(pose.forePitch, pose.foreSweep, pose.foreFlap, 'YXZ');
  rig.leftForeShoulder.rotation.set(pose.forePitch, -pose.foreSweep, -pose.foreFlap, 'YXZ');

  // Elbow / wrist articulation (smooth continuous transitions, zero snaps!)
  if (rig.rightForeElbow && rig.leftForeElbow) {
    if (specimenId === 'bat') {
      rig.rightForeElbow.rotation.y = -pose.foreFold * 0.65;
      rig.leftForeElbow.rotation.y = pose.foreFold * 0.65;
      // Smooth camber-driven wrist flex instead of binary step!
      const wristPitch = -0.12 + pose.camber * 0.36;
      rig.rightForeElbow.rotation.x = wristPitch;
      rig.leftForeElbow.rotation.x = wristPitch;
    } else {
      rig.rightForeElbow.rotation.y = -pose.foreFold * 1.15;
      rig.leftForeElbow.rotation.y = pose.foreFold * 1.15;
      rig.rightForeElbow.rotation.z = -pose.foreFold * 0.45;
      rig.leftForeElbow.rotation.z = pose.foreFold * 0.45;
    }
  }

  // Real-time wing camber, washout twist, and spanwise bending
  for (let i = 0; i < rig.morphWings.length; i++) {
    applyWingMorph(rig.morphWings[i], pose.camber, pose.wingTwist, pose.spanBend);
  }

  // Feather louvres (Passer / Columba)
  for (let i = 0; i < rig.featherLouvresRight.length; i++) {
    rig.featherLouvresRight[i].rotation.z = pose.featherGap * 0.55;
    rig.featherLouvresLeft[i].rotation.z = -pose.featherGap * 0.55;
  }

  // Hindwings
  if (rig.rightHindPivot && rig.leftHindPivot) {
    rig.rightHindPivot.rotation.set(pose.hindPitch, pose.hindSweep, pose.hindFlap, 'YXZ');
    rig.leftHindPivot.rotation.set(pose.hindPitch, -pose.hindSweep, -pose.hindFlap, 'YXZ');
  }

  // Locust umbrella camber & Earwig origami folding pleats
  if (rig.fanPleatsRight.length > 0) {
    for (let i = 0; i < rig.fanPleatsRight.length; i++) {
      const pR = rig.fanPleatsRight[i];
      const pL = rig.fanPleatsLeft[i];
      const baseSweepR = pR.userData.baseSweep as number;
      const baseSweepL = pL.userData.baseSweep as number;
      const collapse = 1 - pose.hindFold * 0.92;
      const umbrellaDrop = (i / rig.fanPleatsRight.length) * pose.camber * 0.28;
      pR.rotation.y = baseSweepR * collapse;
      pL.rotation.y = baseSweepL * collapse;
      pR.rotation.x = -umbrellaDrop;
      pL.rotation.x = -umbrellaDrop;
      pR.rotation.z = -umbrellaDrop * 0.55;
      pL.rotation.z = umbrellaDrop * 0.55;
    }
  }

  // Two-stage Glider Elytra / Tegmina (spread outward yaw -> dihedral lift + nose-up glider attack!)
  if (rig.rightElytra && rig.leftElytra) {
    const yawOut = pose.elytraSpread * 1.24;
    rig.rightElytra.rotation.set(0, -yawOut, 0);
    rig.leftElytra.rotation.set(0, yawOut, 0);

    if (rig.rightElytraPitch && rig.leftElytraPitch) {
      const dihedral = pose.elytraLift + pose.elytraOsc;
      rig.rightElytraPitch.rotation.set(dihedral, 0, pose.elytraAttack, 'YXZ');
      rig.leftElytraPitch.rotation.set(dihedral, 0, -pose.elytraAttack, 'YXZ');
    }
  }

  // 3D Elliptical / Curved Gyroscopic Halteres & Pseudohalteres
  if (rig.rightHaltere && rig.leftHaltere) {
    rig.rightHaltere.rotation.set(pose.haltereTwist, pose.haltereSweep, pose.haltereAngle, 'YXZ');
    rig.leftHaltere.rotation.set(pose.haltereTwist, -pose.haltereSweep, -pose.haltereAngle, 'YXZ');
  }

  // Trajectory visibility & phase-colored wingtip markers + vortex rings
  rig.trajectoryGroup.visible = showTrajectory;

  const phaseColor = PHASE_HEX[pose.phaseKind];
  const markerMat = rig.wingtipMarkerRight.material as THREE.MeshStandardMaterial;
  markerMat.color.setHex(phaseColor);
  markerMat.emissive.setHex(phaseColor);

  const useHindTip =
    specimenId === 'strepsiptera' ||
    specimenId === 'beetle' ||
    specimenId === 'cetonia' ||
    specimenId === 'ptiliidae' ||
    specimenId === 'earwig';
  const span =
    specimenId === 'pterosaur'
      ? 2.15
      : specimenId === 'bat' || specimenId === 'columba'
        ? 1.75
        : specimenId === 'dragonfly' || specimenId === 'butterfly'
          ? 1.55
          : 1.35;
  const flap = useHindTip ? pose.hindFlap : pose.foreFlap;
  const sweep = useHindTip ? pose.hindSweep : pose.foreSweep;
  const fold = useHindTip ? pose.hindFold : pose.foreFold;
  const effSpan = span * (1 - fold * 0.36);

  const tipX = Math.cos(flap) * Math.cos(sweep) * effSpan;
  const tipY = Math.sin(flap) * effSpan + pose.bodyHeave;
  const tipZ = -Math.sin(sweep) * effSpan * 0.72 + (useHindTip ? -0.18 : 0.08);

  rig.wingtipMarkerRight.position.set(tipX, tipY, tipZ);
  rig.wingtipMarkerLeft.position.set(-tipX, tipY, tipZ);
  rig.wingtipMarkerRight.visible = showTrajectory;
  rig.wingtipMarkerLeft.visible = showTrajectory;

  const vortexActive = pose.phaseKind === 'reversal' && showTrajectory;
  const vMat = rig.vortexRingRight.material as THREE.MeshBasicMaterial;
  vMat.opacity = vortexActive ? 0.65 : 0.0;
  rig.vortexRingRight.visible = vortexActive;
  rig.vortexRingLeft.visible = vortexActive;
  if (vortexActive) {
    rig.vortexRingRight.position.set(tipX * 0.85, tipY, tipZ);
    rig.vortexRingLeft.position.set(-tipX * 0.85, tipY, tipZ);
    rig.vortexRingRight.rotation.y = pose.phase * Math.PI * 8;
    rig.vortexRingLeft.rotation.y = -pose.phase * Math.PI * 8;
  }
}

export function disposeAnimalRig(rig: AnimalRig): void {
  for (const g of rig.disposables.geometries) g.dispose();
  for (const m of rig.disposables.materials) m.dispose();
  for (const t of rig.disposables.textures) t.dispose();
}
