import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getWingPose, type PoseOptions } from '../atlas/kinematics';
import type { FlightModeOption, SpecimenId, StrokePhaseKind, WingPose, WingState } from '../atlas/types';
import { neutralControl, type Control, type SideControl, type Organ } from '../atlas/stability';
import { sampleCycle, type Anchor, type CycleSample, type WingStrip } from './aero';
import { FOREARM, HUMERUS, poseBirdWing, type BirdWingHandle } from './birdWing';

export type WingGroup = 'fore' | 'hind';

export interface WingSurface {
  mesh: THREE.Mesh;
  side: 1 | -1;
  group: WingGroup;
}

/** Поверхня, що не може пройти крізь крило-партнера (хлопок) */
export interface ContactSurface {
  mesh: THREE.Mesh;
  side: 1 | -1;
  /** незмінна геометрія; null — геометрія й так перераховується щокадру */
  base: Float32Array | null;
}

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
  /** крило з віяльним полем, що гофрується (сарана) */
  pleat?: { leadFn: (x: number) => number };
  origami?: { leadFn: (x: number) => number; segments: number; span: number };
  /** пружна мембрана без жилкування (птерозавр): прогин найбільший у внутрішній частині, кінчик жорсткіший */
  membrane?: boolean;
  group: WingGroup;
}

export interface BatWingHandle {
  sideSign: 1 | -1;
  memGeo: THREE.BufferGeometry;
  humerusMesh: THREE.Mesh;
  radiusMesh: THREE.Mesh;
  elbowJoint: THREE.Mesh;
  wristJoint: THREE.Mesh;
  thumbMesh: THREE.Mesh;
  fingerMeshes: THREE.Mesh[];
}

export interface AnimalRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftForeShoulder: THREE.Group;
  rightForeShoulder: THREE.Group;
  leftHindPivot?: THREE.Group;
  rightHindPivot?: THREE.Group;
  leftElytra?: THREE.Group;
  rightElytra?: THREE.Group;
  leftElytraPitch?: THREE.Group;
  rightElytraPitch?: THREE.Group;
  leftHaltere?: THREE.Group;
  rightHaltere?: THREE.Group;
  birdWings: BirdWingHandle[];
  antennae: THREE.Group[];
  morphWings: MorphWingHandle[];
  batWings: BatWingHandle[];
  tail?: THREE.Group;
  abdomen?: THREE.Group;
  abdomenRest: number;
  legs: Array<{ group: THREE.Group; side: 1 | -1; rank: number }>;
  halterePlanes: THREE.Mesh[];
  surfaces: WingSurface[];
  strips: WingStrip[];
  contact: ContactSurface[];
  tipRight: THREE.Object3D;
  tipLeft: THREE.Object3D;
  wingtipMarkerLeft: THREE.Mesh;
  wingtipMarkerRight: THREE.Mesh;
  vortices: LineSegments2[];
  clapJet: THREE.ArrowHelper;
  cycle: CycleSample[];
  trajectoryGroup: THREE.Group;
  wingPaths: WingPath[];
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

/** Жива траєкторія кінчика крила: останній пройдений цикл у системі координат тіла */
export interface WingPath {
  obj: THREE.Object3D;
  side: 1 | -1;
  group: WingGroup;
  bins: Float32Array;
  segments: Float32Array;
  geo: LineSegmentsGeometry;
  line: LineSegments2;
  material: LineMaterial;
  baseColor: number;
  lastBin: number;
}

export const PATH_BINS = 96;
export const PATH_COLORS = { single: 0x64748b, fore: 0x7c3aed, hind: 0x15803d, highlight: 0xf0269b };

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
    roundedTip?: boolean;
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
    const uEff = options.roundedTip ? Math.sin(u * Math.PI * 0.5) : u;
    const rawLead = leadFn(uEff);
    const rawTrail = trailFn(uEff);
    const zMid = 0.5 * (rawLead + rawTrail);
    const tipStart = 0.62;
    const tipScale =
      options.roundedTip && uEff > tipStart
        ? Math.sqrt(Math.max(0, 1 - Math.pow((uEff - tipStart) / (1 - tipStart), 2)))
        : 1;
    const zLead = zMid + (rawLead - zMid) * tipScale;
    const zTrail = zMid + (rawTrail - zMid) * tipScale;

    for (let j = 0; j <= chordSegs; j++) {
      const v = j / chordSegs;
      const idx = i * cols + j;
      const x = sideSign * (spanFn ? spanFn(u, v) : uEff * spanLen);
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
    group: 'fore',
  });

  return geo;
}

function createCurvedLeadingVein(
  sideSign: 1 | -1,
  spanLen: number,
  leadFn: (u: number) => number,
  trailFn: (u: number) => number,
  radius: number,
  geos: THREE.BufferGeometry[],
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const tipStart = 0.62;
  const maxU = 0.92;
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * maxU;
    const uEff = Math.sin(u * Math.PI * 0.5);
    const rawLead = leadFn(uEff);
    const rawTrail = trailFn(uEff);
    const zMid = 0.5 * (rawLead + rawTrail);
    const tipScale =
      uEff > tipStart
        ? Math.sqrt(Math.max(0, 1 - Math.pow((uEff - tipStart) / (1 - tipStart), 2)))
        : 1;
    const zLead = zMid + (rawLead - zMid) * tipScale;
    pts.push(new THREE.Vector3(sideSign * uEff * spanLen, 0.007, zLead));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 16, radius, 6, false);
  geos.push(geo);
  return geo;
}

function applyWingMorph(handle: MorphWingHandle, wing: WingState, camber: number): void {
  const posAttr = handle.geo.attributes.position as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  const count = handle.uArr.length;
  const { twist: wingTwist, bend: spanBend } = wing;

  for (let i = 0; i < count; i++) {
    const bx = handle.baseXYZ[i * 3];
    const bz = handle.baseXYZ[i * 3 + 2];
    const u = handle.uArr[i];
    const v = handle.vArr[i];
    const zMid = handle.midZArr[i];

    const chordOffset = bz - zMid;
    const twist = wingTwist * handle.twistAmp * u;
    let camberLift = camber * handle.camberAmp * 4 * v * (1 - v) * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.85);
    let bend = spanBend * handle.bendAmp * u * u;
    let twistTip = 0;
    if (handle.membrane) {
      // мембрана тонка й пружна: найбільше провисає й надувається внутрішня частина (між кісткою
      // і задньою кромкою), а дистальну частину тримають актинофібрили, тому там прогин малий
      const chordShape = Math.sin(Math.PI * Math.pow(v, 0.75)); // максимум ближче до передньої кромки
      const spanShape = Math.pow(1 - u, 0.7) * Math.pow(Math.min(1, u * 3.2), 0.8);
      camberLift = camber * handle.camberAmp * 1.9 * chordShape * spanShape;
      // кістка прогинається вгору під навантаженням, кінчик запізнюється хвилею вздовж крила
      bend = spanBend * handle.bendAmp * u * u + (wing.tipLag ?? 0) * handle.bendAmp * u * u * u;
      // закрутка «вошаут»: кінчик закручується передньою кромкою вниз
      twistTip = (wing.tipLag ?? 0) * 0.35 * u * u;
    }

    const dyTwist = chordOffset * Math.sin(twist + twistTip);
    const dzTwist = chordOffset * (Math.cos(twist + twistTip) - 1);

    // віяльне поле на зворотному ході гофрується й вужчає від задньої кромки
    let dyPleat = 0;
    let dzPleat = 0;
    if (handle.pleat) {
      const chordFromLead = handle.pleat.leadFn(bx * handle.sideSign) - bz;
      dzPleat = chordFromLead * wing.fold * v;
      dyPleat = wing.fold * 0.07 * v * Math.sin(v * Math.PI * 8) * Math.sin(u * Math.PI);
    }

    let x = bx;
    let y = camberLift + bend + dyTwist + dyPleat;
    let z = bz + dzTwist + dzPleat;
    // вуховертка: віяльна складка за хордою + кілька поперечних згинів «гармошкою»;
    // парні відрізки перегортаються назад, непарні лишаються прямими, тому пачка не довша за один відрізок
    if (handle.origami && wing.fold > 0) {
      const f = wing.fold;
      const lead = handle.origami.leadFn(bx * handle.sideSign);
      z = lead - (lead - z) * (1 - 0.86 * f);
      const { segments, span: fullSpan } = handle.origami;
      const segLen = fullSpan / segments;
      const s = Math.abs(x);
      const k = Math.min(segments - 1, Math.floor(s / segLen));
      const a = f * Math.PI;
      let px = 0;
      let py = 0;
      for (let m = 0; m < k; m++) {
        const th = m % 2 === 1 ? a : 0;
        px += segLen * Math.cos(th);
        py += segLen * Math.sin(th) + 0.004 * f;
      }
      const th = k % 2 === 1 ? a : 0;
      const d = s - k * segLen;
      y += py + d * Math.sin(th) + 0.004 * f * k;
      x = handle.sideSign * (px + d * Math.cos(th));
    }

    arr[i * 3] = x;
    arr[i * 3 + 1] = y;
    arr[i * 3 + 2] = z;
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
 * Generates layered covert & remige plumage CanvasTexture for bird wings
 * so inner armwing and outer handwing match seamlessly.
 */
function createBirdWingTexture(
  isPigeon: boolean,
  textures: THREE.Texture[],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    if (isPigeon) {
      grad.addColorStop(0, '#94a3b8');
      grad.addColorStop(0.55, '#64748b');
      grad.addColorStop(1, '#475569');
    } else {
      grad.addColorStop(0, '#8b5e3c');
      grad.addColorStop(0.58, '#6e472b');
      grad.addColorStop(1, '#4b301c');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Overlapping scalloped covert rows
    ctx.fillStyle = isPigeon ? 'rgba(51, 65, 85, 0.35)' : 'rgba(67, 42, 26, 0.35)';
    for (let row = 0; row < 3; row++) {
      const y = 62 + row * 56;
      for (let x = -12; x < 270; x += 32) {
        ctx.beginPath();
        ctx.arc(x + (row % 2) * 16, y, 18, 0, Math.PI);
        ctx.fill();
      }
    }

    // Crisp characteristic wingbar (pale buff on sparrow, slate-black double bar on rock pigeon)
    ctx.fillStyle = isPigeon ? 'rgba(30, 41, 59, 0.72)' : 'rgba(245, 226, 196, 0.65)';
    ctx.fillRect(0, 174, 256, 16);
    if (isPigeon) {
      ctx.fillRect(0, 208, 256, 14);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  textures.push(tex);
  return tex;
}

/**
 * Generates shaded individual remige feather CanvasTexture with central pale rachis
 * and tapered dark tip so all secondaries and primaries blend smoothly with wing coverts.
 */
function createFeatherBladeTexture(
  isPigeon: boolean,
  textures: THREE.Texture[],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    if (isPigeon) {
      grad.addColorStop(0, '#64748b');
      grad.addColorStop(0.65, '#475569');
      grad.addColorStop(1, '#1e293b');
    } else {
      grad.addColorStop(0, '#6e472b');
      grad.addColorStop(0.55, '#52341e');
      grad.addColorStop(1, '#2b1a0e');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);

    // Subtle barb chevron lines
    ctx.strokeStyle = isPigeon ? 'rgba(226, 232, 240, 0.14)' : 'rgba(245, 222, 192, 0.16)';
    ctx.lineWidth = 1.5;
    for (let y = 16; y < 244; y += 16) {
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.lineTo(8, y + 18);
      ctx.moveTo(64, y);
      ctx.lineTo(120, y + 18);
      ctx.stroke();
    }

    // Pale central rachis shaft
    ctx.strokeStyle = isPigeon ? 'rgba(226, 232, 240, 0.55)' : 'rgba(243, 224, 198, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(64, 0);
    ctx.lineTo(64, 236);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  textures.push(tex);
  return tex;
}

/**
 * Generates spotted leathery locust tegmen texture.
 */
function createLocustTegmenTexture(textures: THREE.Texture[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, '#849b3b');
    grad.addColorStop(0.5, '#a3b857');
    grad.addColorStop(1, '#c8cf82');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);

    // Longitudinal veins
    ctx.strokeStyle = 'rgba(54, 83, 20, 0.55)';
    ctx.lineWidth = 2;
    for (let y = 18; y < 115; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y + 4);
      ctx.stroke();
    }

    // Characteristic desert locust tegmen spots
    ctx.fillStyle = 'rgba(71, 62, 32, 0.55)';
    for (const [sx, sy, rw, rh] of [
      [48, 42, 10, 6],
      [78, 72, 12, 7],
      [112, 38, 11, 6],
      [142, 68, 13, 7],
      [176, 46, 10, 6],
      [204, 72, 9, 5],
      [226, 52, 8, 5],
    ]) {
      ctx.beginPath();
      ctx.ellipse(sx, sy, rw, rh, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  textures.push(tex);
  return tex;
}

/**
 * Контур розправленого заднього крила сарани (Wootton et al. 2000): вузьке жорстке
 * переднє поле (ремігіум) і велике віяльне поле (ваннус), задня кромка якого —
 * плавна дуга, схожа на обрізану логарифмічну спіраль.
 */
const LOCUST_HIND_SPAN = 1.16;
function piecewise(u: number, knots: Array<[number, number]>): number {
  // монотонна кубічна інтерполяція (без викидів між вузлами)
  const n = knots.length;
  let i = 0;
  while (i < n - 2 && u > knots[i + 1][0]) i++;
  const slope = (k: number) => (knots[k + 1][1] - knots[k][1]) / (knots[k + 1][0] - knots[k][0]);
  const tangent = (k: number) => {
    if (k === 0) return slope(0);
    if (k === n - 1) return slope(n - 2);
    const a = slope(k - 1);
    const b = slope(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [x0, y0] = knots[i];
  const [x1, y1] = knots[i + 1];
  const h = x1 - x0;
  const t = Math.max(0, Math.min(1, (u - x0) / h));
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * y0 +
    (t3 - 2 * t2 + t) * h * tangent(i) +
    (-2 * t3 + 3 * t2) * y1 +
    (t3 - t2) * h * tangent(i + 1)
  );
}
const locustHindLead = (u: number) =>
  piecewise(u, [[0, 0.03], [0.3, 0.055], [0.65, 0.06], [0.85, 0.035], [0.95, -0.01], [1, -0.07]]);
const locustHindTrail = (u: number) =>
  piecewise(u, [[0, -0.12], [0.15, -0.36], [0.35, -0.48], [0.55, -0.46], [0.75, -0.34], [0.9, -0.2], [1, -0.09]]);

function createLocustHindTexture(textures: THREE.Texture[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c9de93';
    ctx.fillRect(0, 0, 512, 256);
    // точка крила (частка розмаху, z) → піксель текстури
    const px = (u: number, z: number): [number, number] => [
      u * 512,
      Math.max(0, Math.min(1, (locustHindLead(u) - z) / (locustHindLead(u) - locustHindTrail(u)))) * 256,
    ];
    const vein = (u1: number, z1: number, width: number) => {
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(...px(0, 0));
      for (let i = 1; i <= 24; i++) {
        const t = i / 24;
        ctx.lineTo(...px(u1 * t, z1 * t * (0.75 + 0.25 * t)));
      }
      ctx.stroke();
    };
    ctx.strokeStyle = 'rgba(54, 74, 16, 0.95)';
    // жилки ваннуса віялом розходяться від основи до задньої кромки
    for (const u of [0.09, 0.15, 0.23, 0.31, 0.39, 0.47, 0.55, 0.63, 0.71, 0.79, 0.87]) vein(u, locustHindTrail(u), 3.2);
    // жилки переднього поля
    vein(0.99, -0.06, 3.5);
    vein(0.95, -0.12, 2.5);
    vein(0.9, 0.0, 3);
    // поперечні жилки
    ctx.strokeStyle = 'rgba(77, 99, 30, 0.28)';
    ctx.lineWidth = 1;
    for (let x = 14; x < 512; x += 13) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x - 6, 256);
      ctx.stroke();
    }
    // щільний передній край
    ctx.fillStyle = 'rgba(101, 128, 40, 0.75)';
    ctx.fillRect(0, 0, 512, 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  textures.push(tex);
  return tex;
}

/**
 * Заднє крило вуховертки: широке напівовальне віяло. Жилки розходяться не від основи,
 * а від ущільненої ділянки посередині переднього краю.
 */
const EARWIG_SPAN = 1.12;
const EARWIG_FOLD_SHIFT = 0.14;
const EARWIG_FOLD_SHIFT_X = 0.068;
const earwigLead = (u: number) =>
  piecewise(u, [[0, 0.03], [0.3, 0.07], [0.55, 0.085], [0.8, 0.055], [0.93, -0.02], [1, -0.14]]);
const earwigTrail = (u: number) =>
  piecewise(u, [[0, -0.14], [0.12, -0.46], [0.3, -0.69], [0.52, -0.76], [0.72, -0.66], [0.88, -0.45], [1, -0.18]]);

function createEarwigWingTexture(textures: THREE.Texture[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ead9b0';
    ctx.fillRect(0, 0, 512, 384);
    const px = (u: number, z: number): [number, number] => [
      u * 512,
      Math.max(0, Math.min(1, (earwigLead(u) - z) / (earwigLead(u) - earwigTrail(u)))) * 384,
    ];
    const center: [number, number] = [0.46, earwigLead(0.46) - 0.05];
    const ray = (u: number, width: number) => {
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const x = center[0] + (u - center[0]) * t;
        const z = center[1] + (earwigTrail(u) - center[1]) * t;
        if (i === 0) ctx.moveTo(...px(x, z));
        else ctx.lineTo(...px(x, z));
      }
      ctx.stroke();
    };
    ctx.strokeStyle = 'rgba(110, 62, 18, 0.9)';
    for (const u of [0.06, 0.14, 0.23, 0.33, 0.43, 0.53, 0.63, 0.73, 0.83, 0.92, 0.99]) ray(u, 3);
    // кільцевий ряд поперечних жилок
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(110, 62, 18, 0.55)';
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const u = 0.06 + (i / 60) * 0.93;
      const t = 0.68;
      const point = px(center[0] + (u - center[0]) * t, center[1] + (earwigTrail(u) - center[1]) * t);
      if (i === 0) ctx.moveTo(...point);
      else ctx.lineTo(...point);
    }
    ctx.stroke();
    // жорстка основна частина переднього краю
    ctx.fillStyle = 'rgba(120, 72, 24, 0.85)';
    ctx.fillRect(0, 0, 240, 34);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  textures.push(tex);
  return tex;
}

const _batUp = new THREE.Vector3(0, 1, 0);
const _batDir = new THREE.Vector3();

function alignBoneSegment(mesh: THREE.Mesh, p0: THREE.Vector3, p1: THREE.Vector3): void {
  _batDir.subVectors(p1, p0);
  const len = _batDir.length();
  if (len < 0.001) return;
  mesh.position.copy(p0).addScaledVector(_batDir, 0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(_batUp, _batDir.normalize());
}

function updateBatWingGeometry(handle: BatWingHandle, pose: WingPose): void {
  const s = handle.sideSign;
  const fold = pose.fore.fold;
  const camber = pose.fore.camber;
  const handCamber = pose.handCamber;

  // Плече → лікоть → зап'ясток → пальці II–V (кожен із двох ланок, що гнуться)
  const humAngle = 0.44 + fold * 0.72; // лікоть іде назад
  const humLen = 0.35;
  const pSh = new THREE.Vector3(0, 0, 0);
  const pEl = new THREE.Vector3(s * humLen * Math.cos(humAngle), -0.02 - fold * 0.05, -humLen * Math.sin(humAngle));
  const radAngle = -0.34 - fold * 0.68; // зап'ясток лишається попереду: Z-подібне складання
  const radLen = 0.48;
  const pWr = new THREE.Vector3(
    pEl.x + s * radLen * Math.cos(radAngle),
    pEl.y + 0.03 + fold * 0.05,
    pEl.z - radLen * Math.sin(radAngle),
  );

  // тангаж кисті: обертання навколо поперечної осі через зап'ясток (+ передня кромка вгору)
  const pitchHand = (v: THREE.Vector3) => {
    const dy = v.y - pWr.y;
    const dz = v.z - pWr.z;
    const c = Math.cos(pose.handPitch);
    const sn = Math.sin(pose.handPitch);
    v.y = pWr.y + dy * c + dz * sn;
    v.z = pWr.z + dz * c - dy * sn;
    return v;
  };

  const handYaw = fold * 1.15;
  const makeDigit = (len: number, baseAngle: number, yTip: number) => {
    // пальці зводяться віялом при складанні
    const a = 0.18 + (baseAngle - 0.18) * (1 - 0.62 * fold) + handYaw;
    const tip = new THREE.Vector3(pWr.x + s * len * Math.cos(a), pWr.y + yTip, pWr.z - len * Math.sin(a));
    pitchHand(tip);
    const mid = new THREE.Vector3().lerpVectors(pWr, tip, 0.55);
    mid.y -= yTip * 0.2 - camber * 0.025;
    return { mid, tip };
  };

  // під навантаженням кінчики пальців відстають (bend), а V палець опускається й тягне купол
  const load = pose.fore.bend * 0.55;
  const digits = [
    makeDigit(0.76, 0.02, load * 0.5),
    makeDigit(1.12, 0.18, load),
    makeDigit(0.86, 0.58, load * 0.6 - handCamber * 0.08),
    makeDigit(0.68, 1.12, -camber * 0.17),
  ];
  const [pD2, pD3, pD4, pD5] = digits.map((d) => d.tip);
  // ноги рухаються разом із крилом: на махові вниз опускаються
  const legSwing = -0.04 - Math.cos(pose.phase * Math.PI * 2) * 0.09;
  const pAnkle = new THREE.Vector3(s * -0.02, -0.04 + legSwing, -0.56);

  alignBoneSegment(handle.humerusMesh, pSh, pEl);
  alignBoneSegment(handle.radiusMesh, pEl, pWr);
  handle.elbowJoint.position.copy(pEl);
  handle.wristJoint.position.copy(pWr);
  digits.forEach((d, i) => {
    alignBoneSegment(handle.fingerMeshes[i * 2], pWr, d.mid);
    alignBoneSegment(handle.fingerMeshes[i * 2 + 1], d.mid, d.tip);
  });
  handle.thumbMesh.position.set(pWr.x + s * 0.02, pWr.y + 0.04, pWr.z + 0.1);

  // 2. Continuous 1-piece patagium membrane (20 spanwise x 6 chordwise) pinned to the skeleton
  const spanSegs = 20;
  const chordSegs = 6;
  const cols = chordSegs + 1;
  const posAttr = handle.memGeo.attributes.position as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  const leadPt = new THREE.Vector3();
  const trailPt = new THREE.Vector3();

  for (let i = 0; i <= spanSegs; i++) {
    const u = i / spanSegs;
    let scallop = 0;

    if (u <= 0.22) {
      const t = u / 0.22;
      leadPt.lerpVectors(pSh, pEl, t);
      trailPt.lerpVectors(pAnkle, new THREE.Vector3().lerpVectors(pAnkle, pD5, 0.48), t);
      scallop = 0.06 * Math.sin(t * Math.PI);
    } else if (u <= 0.44) {
      const t = (u - 0.22) / 0.22;
      leadPt.lerpVectors(pEl, pWr, t);
      trailPt.lerpVectors(new THREE.Vector3().lerpVectors(pAnkle, pD5, 0.48), pD5, t);
      scallop = 0.05 * Math.sin(t * Math.PI);
    } else if (u <= 0.66) {
      const t = (u - 0.44) / 0.22;
      leadPt.lerpVectors(pWr, pD2, t * 0.55);
      trailPt.lerpVectors(pD5, pD4, t);
      scallop = 0.09 * Math.sin(t * Math.PI);
    } else if (u <= 0.86) {
      const t = (u - 0.66) / 0.2;
      leadPt.lerpVectors(new THREE.Vector3().lerpVectors(pWr, pD2, 0.55), pD2, t);
      trailPt.lerpVectors(pD4, pD3, t);
      scallop = 0.08 * Math.sin(t * Math.PI);
    } else {
      const t = (u - 0.86) / 0.14;
      leadPt.lerpVectors(pD2, pD3, t);
      trailPt.copy(pD3);
      scallop = 0;
    }

    // Subtle concave scallop indent toward leading edge
    trailPt.lerp(leadPt, scallop * 0.35);

    for (let j = 0; j <= chordSegs; j++) {
      const v = j / chordSegs;
      const idx = (i * cols + j) * 3;
      const px = THREE.MathUtils.lerp(leadPt.x, trailPt.x, v);
      const pyBase = THREE.MathUtils.lerp(leadPt.y, trailPt.y, v);
      const pz = THREE.MathUtils.lerp(leadPt.z, trailPt.z, v);

      const local = THREE.MathUtils.lerp(camber, handCamber, THREE.MathUtils.smoothstep(u, 0.36, 0.56));
      const arch = local * 0.22 * 4 * v * (1 - v) * Math.sin(Math.min(1, u * 1.1) * Math.PI * 0.9);
      const twistY = -pose.fore.twist * 0.5 * u * (v - 0.3);

      arr[idx] = px;
      arr[idx + 1] = pyBase + arch + twistY;
      arr[idx + 2] = pz;
    }
  }

  posAttr.needsUpdate = true;
  handle.memGeo.computeVertexNormals();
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

export const HALTERE_SWEEPBACK = 0.55;

export function buildAnimalRig(
  specimenId: SpecimenId,
  mode: FlightModeOption,
  options: PoseOptions = {},
): AnimalRig {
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

  const birdWings: BirdWingHandle[] = [];
  const morphWings: MorphWingHandle[] = [];
  const antennae: THREE.Group[] = [];
  const batWings: BatWingHandle[] = [];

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

  root.add(wingtipMarkerLeft, wingtipMarkerRight);

  let leftHindPivot: THREE.Group | undefined;
  let rightHindPivot: THREE.Group | undefined;
  let leftElytra: THREE.Group | undefined;
  let rightElytra: THREE.Group | undefined;
  let leftElytraPitch: THREE.Group | undefined;
  let rightElytraPitch: THREE.Group | undefined;
  let leftHaltere: THREE.Group | undefined;
  let rightHaltere: THREE.Group | undefined;

  let tail: THREE.Group | undefined;
  let abdomen: THREE.Group | undefined;
  let abdomenRest = 0;
  const legs: AnimalRig['legs'] = [];
  const halterePlanes: THREE.Mesh[] = [];
  /** брюшко, що згинається в місці з'єднання з грудьми */
  const addAbdomen = (mesh: THREE.Mesh, hingeZ: number, rest = 0) => {
    abdomen = new THREE.Group();
    abdomen.position.z = hingeZ;
    mesh.position.z -= hingeZ;
    abdomen.add(mesh);
    abdomenRest = rest;
    bodyGroup.add(abdomen);
  };
  /** одне тіло з перерізів розрізається на груди та брюшко */
  const addSplitBody = (stations: BodyStation[], split: number, segs: number, mat: THREE.Material, rest = 0) => {
    const at = stations.findIndex((st) => st.z >= split);
    bodyGroup.add(new THREE.Mesh(createSculptedBody(stations.slice(at), segs, geos), mat));
    addAbdomen(new THREE.Mesh(createSculptedBody(stations.slice(0, at + 1), segs, geos), mat), stations[at].z, rest);
  };

  const addEyes = (xOff: number, y: number, z: number, radius = 0.045, customMat?: THREE.Material, parent: THREE.Group = bodyGroup) => {
    const g = trackGeo(new THREE.SphereGeometry(radius, 14, 10));
    const m = customMat ?? eyeMat;
    const l = new THREE.Mesh(g, m);
    const r = new THREE.Mesh(g, m);
    l.position.set(-xOff, y, z);
    r.position.set(xOff, y, z);
    parent.add(l, r);
  };

  const addSegmentedInsectLeg = (
    sideSign: -1 | 1,
    anchor: [number, number, number],
    spec: {
      femurVec: [number, number, number];
      tibiaVec: [number, number, number];
      tarsusVec?: [number, number, number];
      femurR1?: number;
      femurR2?: number;
      tibiaR?: number;
    },
    legMat: THREE.Material,
    jointMat?: THREE.Material,
  ) => {
    const jMat = jointMat ?? legMat;
    const up = new THREE.Vector3(0, 1, 0);
    const addSegment = (p0: THREE.Vector3, p1: THREE.Vector3, r0: number, r1: number) => {
      const dir = new THREE.Vector3().subVectors(p1, p0);
      const len = dir.length();
      if (len < 0.002) return;
      const geo = trackGeo(new THREE.CylinderGeometry(r1, r0, len, 6));
      const mesh = new THREE.Mesh(geo, legMat);
      mesh.position.copy(p0).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      legGroup.add(mesh);
    };
    const legGroup = new THREE.Group();

    const pCoxa = new THREE.Vector3(sideSign * anchor[0], anchor[1], anchor[2]);
    const pFemurEnd = new THREE.Vector3(
      pCoxa.x + sideSign * spec.femurVec[0],
      pCoxa.y + spec.femurVec[1],
      pCoxa.z + spec.femurVec[2],
    );
    const pTibiaEnd = new THREE.Vector3(
      pFemurEnd.x + sideSign * spec.tibiaVec[0],
      pFemurEnd.y + spec.tibiaVec[1],
      pFemurEnd.z + spec.tibiaVec[2],
    );

    const fR1 = spec.femurR1 ?? 0.014;
    const fR2 = spec.femurR2 ?? 0.011;
    const tR = spec.tibiaR ?? 0.0065;

    const coxa = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(fR1 * 1.15, 7, 6)), jMat);
    coxa.position.copy(pCoxa);
    const knee = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(fR2 * 1.12, 7, 6)), jMat);
    knee.position.copy(pFemurEnd);
    legGroup.add(coxa, knee);

    addSegment(pCoxa, pFemurEnd, fR1, fR2);
    addSegment(pFemurEnd, pTibiaEnd, fR2 * 0.85, tR);

    if (spec.tarsusVec) {
      const pTarsusEnd = new THREE.Vector3(
        pTibiaEnd.x + sideSign * spec.tarsusVec[0],
        pTibiaEnd.y + spec.tarsusVec[1],
        pTibiaEnd.z + spec.tarsusVec[2],
      );
      const ankle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(tR * 1.15, 6, 5)), jMat);
      ankle.position.copy(pTibiaEnd);
      legGroup.add(ankle);
      addSegment(pTibiaEnd, pTarsusEnd, tR, tR * 0.55);
    }
    // обертання ноги навколо тазика
    for (const child of legGroup.children) child.position.sub(pCoxa);
    legGroup.position.copy(pCoxa);
    bodyGroup.add(legGroup);
    legs.push({ group: legGroup, side: sideSign, rank: legs.filter((l) => l.side === sideSign).length });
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
    const tailMesh = new THREE.Mesh(tailGeo, featherMat);
    tailMesh.rotation.x = 0.1;
    tail = new THREE.Group();
    tail.position.set(0, 0.03, -0.4);
    tail.add(tailMesh);
    bodyGroup.add(tail);

    leftForeShoulder.position.set(-0.16, 0.08, 0.14);
    rightForeShoulder.position.set(0.16, 0.08, 0.14);

    const wingCovertTex = createBirdWingTexture(isPigeon, textures);
    const featherBladeTex = createFeatherBladeTexture(isPigeon, textures);
    const texturedWingMat = trackMat(
      new THREE.MeshStandardMaterial({ map: wingCovertTex, roughness: 0.68, side: THREE.DoubleSide }),
    );
    const remigeMat = trackMat(
      new THREE.MeshStandardMaterial({ map: featherBladeTex, roughness: 0.64, side: THREE.DoubleSide }),
    );

    // Broad sculpted rounded-tip tapered remige blade with normalized UVs
    const fShape = new THREE.Shape();
    fShape.moveTo(0, 0.02);
    fShape.quadraticCurveTo(0.088, -0.04, 0.082, -0.36);
    fShape.quadraticCurveTo(0.048, -0.53, 0.0, -0.55);
    fShape.quadraticCurveTo(-0.048, -0.52, -0.078, -0.35);
    fShape.quadraticCurveTo(-0.084, -0.04, 0, 0.02);
    fShape.closePath();

    const sculptedFeatherGeo = trackGeo(
      new THREE.ExtrudeGeometry(fShape, { depth: 0.008, bevelEnabled: false, curveSegments: 12 }),
    );
    sculptedFeatherGeo.rotateX(Math.PI / 2);
    // Normalize UVs across feather width (u: -0.088..+0.088) and length (v: 0.02..-0.55)
    const fPos = sculptedFeatherGeo.attributes.position as THREE.BufferAttribute;
    const fUv = sculptedFeatherGeo.attributes.uv as THREE.BufferAttribute;
    for (let vi = 0; vi < fPos.count; vi++) {
      const fx = fPos.getX(vi);
      const fz = fPos.getZ(vi);
      fUv.setXY(vi, (fx + 0.088) / 0.176, Math.max(0, Math.min(1, (0.02 - fz) / 0.57)));
    }
    fUv.needsUpdate = true;

    // Три сегменти зі справжніми суглобами: плече → передпліччя → кисть
    const handSpan = isPigeon ? 0.34 : 0.26;
    const boneSeg = (side: 1 | -1, len: number, r: number, parent: THREE.Group) => {
      const g = trackGeo(new THREE.CylinderGeometry(r * 0.75, r, len, 8));
      g.rotateZ(Math.PI / 2);
      const m = new THREE.Mesh(g, headMat);
      m.position.set(side * len * 0.5, -0.004, 0);
      parent.add(m);
      const joint = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(r * 1.15, 8, 6)), headMat);
      joint.position.set(side * len, -0.004, 0);
      parent.add(joint);
    };
    const feather = (parent: THREE.Group, x: number, y: number, width: number, len: number) => {
      const m = new THREE.Mesh(sculptedFeatherGeo, remigeMat);
      m.rotation.order = 'YXZ';
      m.scale.set(width, 1, len);
      m.position.set(x, y, 0);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      const humerus = new THREE.Group();
      const elbow = new THREE.Group();
      const wrist = new THREE.Group();
      elbow.position.x = side * HUMERUS;
      wrist.position.x = side * FOREARM;
      target.add(humerus);
      humerus.add(elbow);
      elbow.add(wrist);

      boneSeg(side, HUMERUS, 0.024, humerus);
      boneSeg(side, FOREARM, 0.019, elbow);
      boneSeg(side, handSpan, 0.013, wrist);
      const secondaries = Array.from({ length: 8 }, (_, i) =>
        feather(elbow, side * (0.01 + (i / 7) * FOREARM * 0.94), -0.002 - i * 0.0008, 1.06, isPigeon ? 0.98 : 0.9),
      );
      const primaries = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        const lenScale = isPigeon ? 0.96 + 0.34 * Math.sin(t * Math.PI * 0.82) : 0.94 - 0.24 * Math.pow(t - 0.32, 2);
        return feather(wrist, side * (0.01 + t * handSpan), -0.009 - i * 0.0008, 1.0 - t * 0.24, lenScale);
      });

      const alula = feather(wrist, side * 0.04, 0.014, 0.4, 0.3);
      alula.rotation.y = -side * 1.1;

      const covert = trackGeo(new THREE.BufferGeometry());
      covert.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 3 * 3), 3));
      const uv = new Float32Array(4 * 3 * 2);
      const index: number[] = [];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) uv.set([i / 3, j * 0.45], (i * 3 + j) * 2);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) {
          const k = i * 3 + j;
          index.push(k, k + 3, k + 1, k + 3, k + 4, k + 1);
        }
      covert.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      covert.setIndex(index);
      const covertMesh = new THREE.Mesh(covert, texturedWingMat);
      covertMesh.castShadow = true;
      covertMesh.frustumCulled = false;
      target.add(covertMesh);

      const tip = new THREE.Object3D();
      const last = primaries[primaries.length - 1];
      tip.position.set(0, 0, -0.55);
      last.add(tip);

      birdWings.push({ side, humerus, elbow, wrist, secondaries, primaries, covert, tip });
    }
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

    // Counter-tilted head & beak so hummingbird keeps its bill horizontal while torso hovers upright (~61 deg)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.07, 0.31);
    headGroup.rotation.x = 0.98;
    bodyGroup.add(headGroup);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115, 14, 12)), headEmeraldMat);
    head.position.set(0, 0.02, 0.04);
    headGroup.add(head);

    const beakGeo = trackGeo(new THREE.ConeGeometry(0.018, 0.5, 10));
    beakGeo.rotateX(Math.PI / 2);
    const beak = new THREE.Mesh(beakGeo, beakMat);
    beak.position.set(0, 0.005, 0.34);
    headGroup.add(beak);
    addEyes(0.082, 0.05, 0.09, 0.026, undefined, headGroup);

    // Tucked tiny hummingbird feet against belly
    const humFootGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.008, 0.12, 6));
    humFootGeo.rotateX(Math.PI / 3);
    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(humFootGeo, beakMat);
      foot.position.set(side * 0.055, -0.14, -0.06);
      bodyGroup.add(foot);
    }

    // Forked hummingbird tail fan (rounded tips)
    const tailGeo = createExtrudedWing([[0, 0], [0.19, -0.42], [0.04, -0.33], [-0.04, -0.33], [-0.19, -0.42]], 0.014, 0.003, geos);
    const tailMesh = new THREE.Mesh(tailGeo, wingMat);
    tailMesh.rotation.x = -0.18;
    tail = new THREE.Group();
    tail.position.set(0, 0.01, -0.31);
    tail.add(tailMesh);
    bodyGroup.add(tail);

    // Counter-tilted horizontal stroke plane pivot inside upright torso
    const strokePlanePivot = new THREE.Group();
    strokePlanePivot.position.set(0, 0.06, 0.14);
    strokePlanePivot.rotation.x = 0.96;
    bodyGroup.add(strokePlanePivot);

    bodyGroup.remove(leftForeShoulder, rightForeShoulder);
    strokePlanePivot.add(leftForeShoulder, rightForeShoulder);
    leftForeShoulder.position.set(-0.125, 0, 0);
    rightForeShoulder.position.set(0.125, 0, 0);

    // Dynamic morphable hummingbird rounded-tip swept blade wing
    const humLeadFn = (u: number) => 0.04 + 0.07 * Math.sin(u * Math.PI * 0.85) - 0.04 * u * u;
    const humTrailFn = (u: number) => -0.18 - 0.11 * Math.sin(u * Math.PI * 0.6) + 0.08 * u * u;
    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      const bladeGeo = createMorphableWing(
        side,
        1.22,
        humLeadFn,
        humTrailFn,
        undefined,
        geos,
        morphWings,
        { spanSegs: 14, chordSegs: 6, camberAmp: 0.24, twistAmp: 1.0, bendAmp: 0.32, roundedTip: true },
      );
      const wing = new THREE.Mesh(bladeGeo, wingMat);
      wing.castShadow = true;
      target.add(wing);

      const sparGeo = createCurvedLeadingVein(side, 0.95, humLeadFn, humTrailFn, 0.011, geos);
      target.add(new THREE.Mesh(sparGeo, boneMat));
    }
  } else if (specimenId === 'hawkmoth') {
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }));
    const headMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.76 }));
    const wingMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.56, side: THREE.DoubleSide }));
    const hindWingMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.52, side: THREE.DoubleSide }));

    // Sculpted fusiform Sphingidae body with tapered abdomen + flush golden side bands
    const hawkStations: BodyStation[] = [
        { z: -0.52, rx: 0.015, ry: 0.015, yOff: -0.02, color: 0x57534e },
        { z: -0.36, rx: 0.08, ry: 0.075, yOff: -0.01, color: 0xfbbf24 },
        { z: -0.22, rx: 0.125, ry: 0.115, yOff: 0, color: 0x57534e },
        { z: -0.08, rx: 0.15, ry: 0.14, yOff: 0.01, color: 0xfbbf24 },
        { z: 0.1, rx: 0.175, ry: 0.165, yOff: 0.01, color: 0x78716c },
        { z: 0.28, rx: 0.145, ry: 0.14, yOff: 0.02, color: 0x57534e },
        { z: 0.39, rx: 0.03, ry: 0.03, yOff: 0.02, color: 0x57534e },
    ];
    addSplitBody(hawkStations, 0.1, 16, bodyMat, -0.05);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.105, 12, 10)), headMat);
    head.position.set(0, 0.025, 0.42);
    bodyGroup.add(head);
    addEyes(0.08, 0.045, 0.45, 0.038);

    const probGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.007, 0.44, 8));
    probGeo.rotateX(Math.PI / 2);
    const prob = new THREE.Mesh(probGeo, eyeMat);
    prob.position.set(0, -0.01, 0.68);
    bodyGroup.add(prob);

    // Довгі, потовщені до кінця вусики з гачком (характерні для бражників)
    const antMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.6 }));
    for (const side of [-1, 1]) {
      const antenna = new THREE.Group();
      antenna.position.set(side * 0.05, 0.1, 0.46);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.07, 0.07, 0.12),
        new THREE.Vector3(side * 0.16, 0.12, 0.25),
        new THREE.Vector3(side * 0.23, 0.13, 0.34),
        new THREE.Vector3(side * 0.27, 0.11, 0.34),
      ]);
      antenna.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 20, 0.011, 6)), antMat));
      const club = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.022, 8, 6)), antMat);
      club.position.copy(curve.getPoint(0.86));
      club.scale.set(1, 1, 2);
      antenna.add(club);
      bodyGroup.add(antenna);
      antennae.push(antenna);
    }

    // Віяло довгих лусок на кінці черевця (язикани Macroglossum)
    tail = new THREE.Group();
    tail.position.set(0, -0.02, -0.46 - abdomen!.position.z);
    abdomen!.add(tail);
    const tuftDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.9 }));
    const tuftPale = trackMat(new THREE.MeshStandardMaterial({ color: 0xa8a29e, roughness: 0.9 }));
    const tuftGeo = trackGeo(new THREE.ConeGeometry(0.028, 0.24, 6));
    tuftGeo.rotateX(-Math.PI / 2);
    tuftGeo.translate(0, 0, -0.1);
    for (let i = -6; i <= 6; i++) {
      const tuft = new THREE.Mesh(tuftGeo, Math.abs(i) % 3 === 2 ? tuftPale : tuftDark);
      tuft.rotation.y = i * 0.12;
      tuft.scale.set(1, 0.45, 1 - Math.abs(i) * 0.035);
      tail.add(tuft);
    }

    // Tucked segmented hawkmoth flight legs
    for (const side of [-1, 1] as const) {
      addSegmentedInsectLeg(side, [0.09, -0.1, 0.2], { femurVec: [0.06, -0.09, 0.06], tibiaVec: [-0.02, -0.07, -0.12], tarsusVec: [-0.01, -0.03, -0.07], femurR1: 0.013, femurR2: 0.01, tibiaR: 0.006 }, headMat);
      addSegmentedInsectLeg(side, [0.1, -0.11, 0.09], { femurVec: [0.07, -0.1, -0.04], tibiaVec: [-0.02, -0.06, -0.15], tarsusVec: [-0.01, -0.02, -0.07], femurR1: 0.013, femurR2: 0.01, tibiaR: 0.006 }, headMat);
      addSegmentedInsectLeg(side, [0.09, -0.1, -0.02], { femurVec: [0.06, -0.09, -0.1], tibiaVec: [-0.02, -0.05, -0.16], tarsusVec: [-0.01, -0.02, -0.07], femurR1: 0.013, femurR2: 0.01, tibiaR: 0.006 }, headMat);
    }

    leftForeShoulder.position.set(-0.14, 0.06, 0.16);
    rightForeShoulder.position.set(0.14, 0.06, 0.16);

    const hawkLeadFn = (u: number) => 0.05 + 0.11 * u - 0.04 * u * u;
    const hawkTrailFn = (u: number) => -0.32 + 0.05 * u;
    const hawkHindLeadFn = (u: number) => -0.18 - 0.04 * u;
    const hawkHindTrailFn = (u: number) => -0.52 + 0.11 * u * u;

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      // Morphable swept rounded-tip forewing
      const foreGeo = createMorphableWing(
        side,
        1.22,
        hawkLeadFn,
        hawkTrailFn,
        undefined,
        geos,
        morphWings,
        { spanSegs: 14, chordSegs: 6, camberAmp: 0.28, twistAmp: 1.0, bendAmp: 0.42, roundedTip: true },
      );
      target.add(new THREE.Mesh(foreGeo, wingMat));

      const hindGeo = createMorphableWing(
        side,
        0.68,
        hawkHindLeadFn,
        hawkHindTrailFn,
        undefined,
        geos,
        morphWings,
        { spanSegs: 10, chordSegs: 5, camberAmp: 0.22, twistAmp: 0.8, bendAmp: 0.3, roundedTip: true },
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

    // Задні ноги + хвостова перетинка (уропатагій) — рухоме кермо
    tail = new THREE.Group();
    tail.position.set(0, -0.01, -0.28);
    bodyGroup.add(tail);
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.014, 0.38, 6));
    legGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, headMat);
      leg.position.set(side * 0.1, 0, -0.17);
      leg.rotation.y = side * 0.22;
      tail.add(leg);
    }
    const tailMemGeo = createExtrudedWing([[0, -0.02], [0.17, -0.33], [0, -0.42], [-0.17, -0.33]], 0.008, 0, geos);
    tail.add(new THREE.Mesh(tailMemGeo, membraneMat));

    // Continuous 2-joint articulated bat wing (Shoulder -> Elbow -> Wrist -> 4 Digits + 1-piece morphing patagium!)
    leftForeShoulder.position.set(-0.14, 0.04, 0.14);
    rightForeShoulder.position.set(0.14, 0.04, 0.14);

    const unitBoneGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.014, 1, 6));
    const unitFingerGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.011, 1, 6));
    const jointSphereGeo = trackGeo(new THREE.SphereGeometry(0.02, 8, 6));
    const thumbGeo = trackGeo(new THREE.ConeGeometry(0.02, 0.16, 8));
    thumbGeo.rotateX(Math.PI / 2.4);

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;

      const spanSegs = 20;
      const chordSegs = 6;
      const cols = chordSegs + 1;
      const rows = spanSegs + 1;
      const memGeo = trackGeo(new THREE.BufferGeometry());
      memGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3));
      const indices: number[] = [];
      for (let i = 0; i < spanSegs; i++) {
        for (let j = 0; j < chordSegs; j++) {
          const a = i * cols + j;
          const b = (i + 1) * cols + j;
          const c = (i + 1) * cols + (j + 1);
          const d = i * cols + (j + 1);
          if (side === 1) {
            indices.push(a, b, d, b, c, d);
          } else {
            indices.push(a, d, b, b, d, c);
          }
        }
      }
      memGeo.setIndex(indices);

      const memMesh = new THREE.Mesh(memGeo, membraneMat);
      memMesh.castShadow = true;
      const humerusMesh = new THREE.Mesh(unitBoneGeo, boneMat);
      const radiusMesh = new THREE.Mesh(unitBoneGeo, boneMat);
      const elbowJoint = new THREE.Mesh(jointSphereGeo, boneMat);
      const wristJoint = new THREE.Mesh(jointSphereGeo, boneMat);
      const thumbMesh = new THREE.Mesh(thumbGeo, thumbMat);
      const fingerMeshes = Array.from({ length: 8 }, () => new THREE.Mesh(unitFingerGeo, boneMat));

      target.add(
        memMesh,
        humerusMesh,
        radiusMesh,
        elbowJoint,
        wristJoint,
        thumbMesh,
        ...fingerMeshes,
      );

      batWings.push({
        sideSign: side,
        memGeo,
        humerusMesh,
        radiusMesh,
        elbowJoint,
        wristJoint,
        thumbMesh,
        fingerMeshes,
      });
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

    // Задні ноги: до щиколотки кріпиться задня кромка мембрани
    const legSeg = (from: THREE.Vector3, to: THREE.Vector3, radius: number) => {
      const dir = new THREE.Vector3().subVectors(to, from);
      const mesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(radius * 0.75, radius, dir.length(), 7)), headMat);
      mesh.position.copy(from).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      return mesh;
    };
    const jointGeo = trackGeo(new THREE.SphereGeometry(0.03, 8, 6));
    for (const side of [-1, 1] as const) {
      const hip = new THREE.Vector3(side * 0.11, -0.04, -0.12);
      const knee = new THREE.Vector3(side * 0.15, -0.2, -0.2);
      const ankle = new THREE.Vector3(side * 0.16, -0.05, -0.34);
      const toe = new THREE.Vector3(side * 0.16, -0.1, -0.44);
      bodyGroup.add(legSeg(hip, knee, 0.04), legSeg(knee, ankle, 0.028), legSeg(ankle, toe, 0.02));
      for (const joint of [knee, ankle]) {
        const ball = new THREE.Mesh(jointGeo, headMat);
        ball.position.copy(joint);
        bodyGroup.add(ball);
      }
    }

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
        { spanSegs: 14, chordSegs: 8, camberAmp: 0.2, twistAmp: 0.55, bendAmp: 0.16 },
      );
      morphWings[morphWings.length - 1].membrane = true;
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
    addAbdomen(new THREE.Mesh(createSculptedBody(abdStations, 12, geos), abdMat), -0.14);

    // Segmented dragonfly legs forming forward predatory basket
    for (const side of [-1, 1] as const) {
      addSegmentedInsectLeg(side, [0.09, -0.09, 0.14], { femurVec: [0.07, -0.08, 0.14], tibiaVec: [-0.03, -0.11, 0.15], tarsusVec: [-0.02, -0.02, 0.08], femurR1: 0.012, femurR2: 0.009, tibiaR: 0.006 }, boneMat, thoraxMat);
      addSegmentedInsectLeg(side, [0.1, -0.1, 0.04], { femurVec: [0.09, -0.1, 0.11], tibiaVec: [-0.03, -0.12, 0.14], tarsusVec: [-0.02, -0.02, 0.08], femurR1: 0.012, femurR2: 0.009, tibiaR: 0.006 }, boneMat, thoraxMat);
      addSegmentedInsectLeg(side, [0.09, -0.1, -0.06], { femurVec: [0.1, -0.12, 0.06], tibiaVec: [-0.03, -0.13, 0.12], tarsusVec: [-0.02, -0.02, 0.08], femurR1: 0.012, femurR2: 0.009, tibiaR: 0.006 }, boneMat, thoraxMat);
    }

    leftForeShoulder.position.set(-0.13, 0.08, 0.08);
    rightForeShoulder.position.set(0.13, 0.08, 0.08);
    leftHindPivot = new THREE.Group();
    rightHindPivot = new THREE.Group();
    leftHindPivot.position.set(-0.13, 0.06, -0.1);
    rightHindPivot.position.set(0.13, 0.06, -0.1);
    bodyGroup.add(leftHindPivot, rightHindPivot);

    const dragForeLead = (u: number) => 0.03 + 0.02 * Math.sin(u * Math.PI * 0.7);
    const dragForeTrail = (u: number) => -0.11 - 0.08 * Math.sin(u * Math.PI * 0.8);
    const dragHindLead = (u: number) => 0.02 + 0.015 * Math.sin(u * Math.PI * 0.7);
    const dragHindTrail = (u: number) => -0.25 + 0.08 * u;

    for (const side of [-1, 1] as const) {
      const fTarget = side === 1 ? rightForeShoulder : leftForeShoulder;
      const foreGeo = createMorphableWing(
        side,
        1.44,
        dragForeLead,
        dragForeTrail,
        undefined,
        geos,
        morphWings,
        { spanSegs: 14, chordSegs: 5, camberAmp: 0.14, twistAmp: 0.65, bendAmp: 0.2, roundedTip: true },
      );
      fTarget.add(new THREE.Mesh(foreGeo, wingMat));
      fTarget.add(new THREE.Mesh(createCurvedLeadingVein(side, 1.44, dragForeLead, dragForeTrail, 0.0085, geos), boneMat));

      const hTarget = side === 1 ? rightHindPivot : leftHindPivot;
      const hindGeo = createMorphableWing(
        side,
        1.38,
        dragHindLead,
        dragHindTrail,
        undefined,
        geos,
        morphWings,
        { spanSegs: 14, chordSegs: 5, camberAmp: 0.14, twistAmp: 0.65, bendAmp: 0.2, roundedTip: true },
      );
      hTarget.add(new THREE.Mesh(hindGeo, wingMat));
      hTarget.add(new THREE.Mesh(createCurvedLeadingVein(side, 1.38, dragHindLead, dragHindTrail, 0.0085, geos), boneMat));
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
    addAbdomen(new THREE.Mesh(createSculptedBody(beeAbdStations, 20, geos), abdMat), -0.04, -0.42);

    // Segmented bee legs (fore, mid, and broader hind legs)
    for (const side of [-1, 1] as const) {
      addSegmentedInsectLeg(side, [0.11, -0.12, 0.22], { femurVec: [0.09, -0.1, 0.05], tibiaVec: [-0.02, -0.11, -0.05], tarsusVec: [-0.01, -0.04, -0.07], femurR1: 0.015, femurR2: 0.012, tibiaR: 0.008 }, thoraxMat, goldMat);
      addSegmentedInsectLeg(side, [0.13, -0.13, 0.11], { femurVec: [0.12, -0.11, -0.05], tibiaVec: [-0.02, -0.12, -0.08], tarsusVec: [0.01, -0.04, -0.08], femurR1: 0.016, femurR2: 0.013, tibiaR: 0.0085 }, thoraxMat, goldMat);
      addSegmentedInsectLeg(side, [0.12, -0.13, -0.01], { femurVec: [0.11, -0.19, -0.1], tibiaVec: [-0.01, -0.24, -0.1], tarsusVec: [0.01, -0.1, -0.05], femurR1: 0.02, femurR2: 0.017, tibiaR: 0.011 }, thoraxMat, goldMat);
    }

    leftForeShoulder.position.set(-0.18, 0.1, 0.12);
    rightForeShoulder.position.set(0.18, 0.1, 0.12);

    const beeForeLead = (u: number) => 0.04 + 0.02 * Math.sin(u * Math.PI * 0.6);
    const beeForeTrail = (u: number) => -0.19 - 0.04 * Math.sin(u * Math.PI);
    const beeHindLead = (u: number) => -0.18;
    const beeHindTrail = (u: number) => -0.35 + 0.04 * u;

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightForeShoulder : leftForeShoulder;
      const foreGeo = createMorphableWing(
        side,
        1.16,
        beeForeLead,
        beeForeTrail,
        undefined,
        geos,
        morphWings,
        { spanSegs: 14, chordSegs: 5, camberAmp: 0.18, twistAmp: 0.85, bendAmp: 0.25, roundedTip: true },
      );
      const hindGeo = createMorphableWing(
        side,
        0.84,
        beeHindLead,
        beeHindTrail,
        undefined,
        geos,
        morphWings,
        { spanSegs: 12, chordSegs: 4, camberAmp: 0.15, twistAmp: 0.7, bendAmp: 0.18, roundedTip: true },
      );
      const lead = new THREE.Mesh(createCurvedLeadingVein(side, 1.16, beeForeLead, beeForeTrail, 0.0085, geos), boneMat);
      const seam = new THREE.Mesh(createCurvedLeadingVein(side, 0.82, beeHindLead, beeHindTrail, 0.0065, geos), goldMat);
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
      addAbdomen(new THREE.Mesh(createSculptedBody(mosqAbd, 12, geos), bodyMat), -0.06, -0.12);

      // 6 long delicate segmented mosquito legs trailing in flight
      for (const side of [-1, 1] as const) {
        addSegmentedInsectLeg(side, [0.06, -0.08, 0.16], { femurVec: [0.16, -0.05, 0.16], tibiaVec: [0.08, -0.24, 0.14], tarsusVec: [0.03, -0.12, 0.05], femurR1: 0.007, femurR2: 0.0055, tibiaR: 0.004 }, headMat);
        addSegmentedInsectLeg(side, [0.07, -0.09, 0.08], { femurVec: [0.22, -0.08, -0.05], tibiaVec: [0.1, -0.28, -0.15], tarsusVec: [0.04, -0.14, -0.09], femurR1: 0.007, femurR2: 0.0055, tibiaR: 0.004 }, headMat);
        addSegmentedInsectLeg(side, [0.06, -0.09, 0.0], { femurVec: [0.18, -0.09, -0.24], tibiaVec: [0.08, -0.24, -0.34], tarsusVec: [0.05, -0.1, -0.2], femurR1: 0.007, femurR2: 0.0055, tibiaR: 0.004 }, headMat);
      }
    } else {
      const flyAbd: BodyStation[] = [
        { z: -0.58, rx: 0.015, ry: 0.015, yOff: -0.03, color: 0x334155 },
        { z: -0.44, rx: 0.12, ry: 0.1, yOff: -0.025, color: isStrep ? 0x1e293b : 0x475569 },
        { z: -0.28, rx: 0.165, ry: 0.145, yOff: -0.02, color: isStrep ? 0x334155 : 0x64748b },
        { z: -0.14, rx: 0.16, ry: 0.14, yOff: -0.015, color: isStrep ? 0x1e293b : 0x475569 },
        { z: -0.04, rx: 0.07, ry: 0.06, yOff: -0.01, color: 0x334155 },
      ];
      addAbdomen(new THREE.Mesh(createSculptedBody(flyAbd, 16, geos), bodyMat), -0.05, -0.1);

      // 6 segmented fly / strepsipteran legs
      for (const side of [-1, 1] as const) {
        addSegmentedInsectLeg(side, [0.09, -0.11, 0.19], { femurVec: [0.09, -0.08, 0.07], tibiaVec: [-0.02, -0.11, -0.04], tarsusVec: [0.02, -0.03, 0.07], femurR1: 0.012, femurR2: 0.009, tibiaR: 0.006 }, headMat);
        addSegmentedInsectLeg(side, [0.1, -0.12, 0.09], { femurVec: [0.11, -0.1, -0.04], tibiaVec: [-0.02, -0.12, -0.08], tarsusVec: [0.02, -0.03, -0.08], femurR1: 0.012, femurR2: 0.009, tibiaR: 0.006 }, headMat);
        addSegmentedInsectLeg(side, [0.09, -0.11, -0.02], { femurVec: [0.11, -0.1, -0.12], tibiaVec: [-0.02, -0.13, -0.15], tarsusVec: [0.02, -0.04, -0.1], femurR1: 0.013, femurR2: 0.01, tibiaR: 0.0065 }, headMat);
      }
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

    // Кожне дзижчальце б'ється у власній вертикальній площині, відхиленій назад від поперечної
    const mountHaltere = (sideSign: 1 | -1, y: number, z: number) => {
      const plane = new THREE.Group();
      plane.position.set(sideSign * (isStrep ? 0.16 : 0.14), y, z);
      plane.rotation.y = sideSign * HALTERE_SWEEPBACK;
      const beat = buildHaltere(sideSign);
      const arc = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(0.05, 0.31, 32, 1, sideSign === 1 ? -1.2 : Math.PI - 1.2, 2.4)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })),
      );
      halterePlanes.push(arc);
      plane.add(arc, beat);
      bodyGroup.add(plane);
      return beat;
    };

    if (isStrep) {
      leftHaltere = mountHaltere(-1, 0.08, 0.16);
      rightHaltere = mountHaltere(1, 0.08, 0.16);

      leftHindPivot = new THREE.Group();
      rightHindPivot = new THREE.Group();
      leftHindPivot.position.set(-0.14, 0.06, -0.08);
      rightHindPivot.position.set(0.14, 0.06, -0.08);
      bodyGroup.add(leftHindPivot, rightHindPivot);

      const strepLead = (u: number) => 0.04 + 0.13 * u;
      const strepTrail = (u: number) => -0.25 - 0.36 * Math.sin(u * Math.PI * 0.8);

      for (const side of [-1, 1] as const) {
        const target = side === 1 ? rightHindPivot : leftHindPivot;
        const fanGeo = createMorphableWing(
          side,
          1.2,
          strepLead,
          strepTrail,
          undefined,
          geos,
          morphWings,
          { spanSegs: 14, chordSegs: 5, camberAmp: 0.22, twistAmp: 0.85, bendAmp: 0.26, roundedTip: true },
        );
        target.add(new THREE.Mesh(fanGeo, wingMat));
        target.add(new THREE.Mesh(createCurvedLeadingVein(side, 1.2, strepLead, strepTrail, 0.008, geos), boneMat));
      }
    } else {
      leftForeShoulder.position.set(-0.15, 0.09, 0.12);
      rightForeShoulder.position.set(0.15, 0.09, 0.12);

      const dipLead = (u: number) => 0.035 + 0.04 * u;
      const dipTrail = isMosq
        ? (u: number) => -0.13 - 0.04 * Math.sin(u * Math.PI)
        : (u: number) => -0.2 - 0.15 * Math.sin(u * Math.PI * 0.8);

      for (const side of [-1, 1] as const) {
        const target = side === 1 ? rightForeShoulder : leftForeShoulder;
        const spanLen = isMosq ? 1.24 : 1.22;
        const wGeo = createMorphableWing(
          side,
          spanLen,
          dipLead,
          dipTrail,
          undefined,
          geos,
          morphWings,
          { spanSegs: 14, chordSegs: 5, camberAmp: 0.18, twistAmp: 0.8, bendAmp: 0.2, roundedTip: true },
        );
        target.add(new THREE.Mesh(wGeo, wingMat));
        target.add(new THREE.Mesh(createCurvedLeadingVein(side, spanLen, dipLead, dipTrail, 0.008, geos), boneMat));
      }

      leftHaltere = mountHaltere(-1, 0.05, -0.08);
      rightHaltere = mountHaltere(1, 0.05, -0.08);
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
    addSplitBody(bflyBody, -0.04, 14, bodyMat, -0.08);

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

    // Tucked segmented butterfly legs
    for (const side of [-1, 1] as const) {
      addSegmentedInsectLeg(side, [0.05, -0.06, 0.18], { femurVec: [0.05, -0.07, 0.04], tibiaVec: [-0.01, -0.06, -0.08], tarsusVec: [0, -0.02, -0.05], femurR1: 0.009, femurR2: 0.007, tibiaR: 0.0045 }, headMat);
      addSegmentedInsectLeg(side, [0.055, -0.07, 0.05], { femurVec: [0.06, -0.07, -0.04], tibiaVec: [-0.01, -0.06, -0.1], tarsusVec: [0, -0.02, -0.06], femurR1: 0.009, femurR2: 0.007, tibiaR: 0.0045 }, headMat);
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
        color: isCetonia ? 0x059669 : 0x7c2d12,
        roughness: isCetonia ? 0.18 : 0.28,
        metalness: isCetonia ? 0.68 : 0.22,
        clearcoat: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: isCetonia ? 0x1c1917 : 0x261a14, roughness: 0.58 }));
    const antlerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6b1d0c,
        roughness: 0.32,
        metalness: 0.18,
      }),
    );
    const wingMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.28,
        transparent: true,
        opacity: 0.74,
        side: THREE.DoubleSide,
      }),
    );

    const pronotum = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.26, 16, 12)), isCetonia ? shellMat : bodyMat);
    pronotum.scale.set(isCetonia ? 1.05 : 1.15, 0.72, 0.85);
    pronotum.position.set(0, 0.02, 0.24);
    bodyGroup.add(pronotum);

    const abd = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.3, 16, 12)), bodyMat);
    abd.scale.set(1.0, 0.68, 1.42);
    abd.position.set(0, -0.04, -0.18);
    bodyGroup.add(abd);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(isCetonia ? 0.14 : 0.17, 14, 12)), bodyMat);
    head.scale.set(isCetonia ? 1.0 : 1.25, 0.72, 0.88);
    head.position.set(0, 0.01, 0.48);
    bodyGroup.add(head);
    addEyes(isCetonia ? 0.1 : 0.16, 0.025, 0.51, 0.036);

    // Antennae
    const antGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.006, 0.22, 6));
    antGeo.rotateZ(Math.PI / 2.6);
    for (const side of [-1, 1]) {
      const ant = new THREE.Mesh(antGeo, bodyMat);
      ant.position.set(side * 0.2, 0.01, 0.56);
      ant.rotation.y = side * 0.42;
      bodyGroup.add(ant);
    }

    // Prominent forked stag-beetle antlers (Lucanus cervus)
    if (!isCetonia) {
      for (const side of [-1, 1] as const) {
        const antlerCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.09, 0.01, 0.56),
          new THREE.Vector3(side * 0.22, 0.035, 0.74),
          new THREE.Vector3(side * 0.23, 0.06, 0.96),
          new THREE.Vector3(side * 0.12, 0.08, 1.13),
          new THREE.Vector3(side * 0.04, 0.085, 1.16),
        ]);
        const antlerMesh = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(antlerCurve, 20, 0.025, 8, false)), antlerMat);
        bodyGroup.add(antlerMesh);

        // Inner median antler tooth
        const innerTooth = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.22, 0.055, 0.89),
          new THREE.Vector3(side * 0.12, 0.065, 0.94),
        ]);
        bodyGroup.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(innerTooth, 6, 0.016, 6, false)), antlerMat));

        // Upper apical fork tine
        const forkTine = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.16, 0.075, 1.07),
          new THREE.Vector3(side * 0.13, 0.115, 1.2),
        ]);
        bodyGroup.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(forkTine, 6, 0.016, 6, false)), antlerMat));
      }
    }

    // 6 segmented beetle legs (spread forelegs + mid + hind legs)
    for (const side of [-1, 1] as const) {
      addSegmentedInsectLeg(side, [0.16, -0.07, 0.28], { femurVec: [0.22, -0.05, 0.16], tibiaVec: [0.06, -0.1, 0.24], tarsusVec: [0.06, -0.03, 0.09], femurR1: 0.024, femurR2: 0.018, tibiaR: 0.012 }, bodyMat);
      addSegmentedInsectLeg(side, [0.18, -0.09, 0.04], { femurVec: [0.24, -0.08, -0.04], tibiaVec: [0.05, -0.14, -0.14], tarsusVec: [0.06, -0.03, -0.08], femurR1: 0.024, femurR2: 0.018, tibiaR: 0.012 }, bodyMat);
      addSegmentedInsectLeg(side, [0.16, -0.1, -0.18], { femurVec: [0.18, -0.1, -0.22], tibiaVec: [0.02, -0.16, -0.28], tarsusVec: [0.04, -0.04, -0.1], femurR1: 0.026, femurR2: 0.019, tibiaR: 0.012 }, bodyMat);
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

    const beetleHindLead = (u: number) => 0.03 + 0.025 * Math.sin(u * Math.PI * 0.7);
    const beetleHindTrail = (u: number) => -0.14 - 0.25 * Math.sin(u * Math.PI * 0.78);

    for (const side of [-1, 1] as const) {
      const target = side === 1 ? rightHindPivot : leftHindPivot;
      const hindGeo = createMorphableWing(
        side,
        1.26,
        beetleHindLead,
        beetleHindTrail,
        undefined,
        geos,
        morphWings,
        { spanSegs: 14, chordSegs: 5, camberAmp: 0.2, twistAmp: 0.9, bendAmp: 0.28, roundedTip: true },
      );
      const bVein = new THREE.Mesh(createCurvedLeadingVein(side, 1.26, beetleHindLead, beetleHindTrail, 0.009, geos), boneMat);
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
      addSplitBody(locBody, -0.05, 14, bodyMat);

      // Arched shield-like pronotum saddle over thorax
      const saddleGeo = trackGeo(new THREE.CylinderGeometry(0.155, 0.165, 0.34, 16, 1, false, Math.PI * 0.45, Math.PI * 1.1));
      saddleGeo.rotateX(Math.PI / 2);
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

      // 6 segmented earwig legs
      for (const side of [-1, 1] as const) {
        addSegmentedInsectLeg(side, [0.06, -0.06, 0.28], { femurVec: [0.07, -0.05, 0.08], tibiaVec: [0.01, -0.09, 0.05], tarsusVec: [0.02, -0.02, 0.05], femurR1: 0.011, femurR2: 0.008, tibiaR: 0.005 }, headMat);
        addSegmentedInsectLeg(side, [0.07, -0.06, 0.14], { femurVec: [0.09, -0.06, -0.02], tibiaVec: [0.01, -0.1, -0.06], tarsusVec: [0.02, -0.02, -0.05], femurR1: 0.011, femurR2: 0.008, tibiaR: 0.005 }, headMat);
        addSegmentedInsectLeg(side, [0.07, -0.06, 0.0], { femurVec: [0.08, -0.07, -0.08], tibiaVec: [0.01, -0.11, -0.1], tarsusVec: [0.02, -0.02, -0.06], femurR1: 0.011, femurR2: 0.008, tibiaR: 0.005 }, headMat);
      }
    } else {
      // Sculpted locust forelegs, midlegs + stout segmented jumping hind legs
      for (const side of [-1, 1] as const) {
        addSegmentedInsectLeg(side, [0.09, -0.09, 0.34], { femurVec: [0.07, -0.07, 0.08], tibiaVec: [-0.02, -0.1, -0.03], tarsusVec: [0.01, -0.02, 0.06], femurR1: 0.014, femurR2: 0.011, tibiaR: 0.007 }, headMat);
        addSegmentedInsectLeg(side, [0.1, -0.1, 0.2], { femurVec: [0.09, -0.08, -0.03], tibiaVec: [-0.02, -0.11, -0.07], tarsusVec: [0.01, -0.02, -0.07], femurR1: 0.014, femurR2: 0.011, tibiaR: 0.007 }, headMat);
        addSegmentedInsectLeg(side, [0.11, -0.06, 0.02], { femurVec: [0.08, 0.15, -0.44], tibiaVec: [0.01, -0.26, -0.42], tarsusVec: [0.01, -0.03, -0.12], femurR1: 0.044, femurR2: 0.02, tibiaR: 0.01 }, headMat, veinMat);
      }
    }

    if (isEarwig) {
      leftElytra = new THREE.Group();
      rightElytra = new THREE.Group();
      leftElytra.position.set(-0.02, 0.09, 0.22);
      rightElytra.position.set(0.02, 0.09, 0.22);
      bodyGroup.add(leftElytra, rightElytra);
      leftElytraPitch = new THREE.Group();
      rightElytraPitch = new THREE.Group();
      leftElytra.add(leftElytraPitch);
      rightElytra.add(rightElytraPitch);
      const earElyR = createElytronShell(1, 0.26, 0.12, 0.06, geos);
      const earElyL = createElytronShell(-1, 0.26, 0.12, 0.06, geos);
      rightElytraPitch.add(new THREE.Mesh(earElyR, tegMat));
      leftElytraPitch.add(new THREE.Mesh(earElyL, tegMat));
    } else {
      // Locust forewings (tegmina): seated higher and further forward so they NEVER intersect hindwing fan
      leftForeShoulder.position.set(-0.11, 0.125, 0.26);
      rightForeShoulder.position.set(0.11, 0.125, 0.26);

      const tegTex = createLocustTegmenTexture(textures);
      const locTegMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          map: tegTex,
          roughness: 0.42,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
        }),
      );

      const tegLead = (u: number) => 0.045 + 0.02 * Math.sin(u * Math.PI * 0.7);
      const tegTrail = (u: number) => -0.13 - 0.045 * Math.sin(u * Math.PI * 0.75);
      for (const side of [-1, 1] as const) {
        const target = side === 1 ? rightForeShoulder : leftForeShoulder;
        const tegGeo = createMorphableWing(
          side,
          1.3,
          tegLead,
          tegTrail,
          undefined,
          geos,
          morphWings,
          { spanSegs: 14, chordSegs: 4, camberAmp: 0.14, twistAmp: 0.6, bendAmp: 0.12, roundedTip: true },
        );
        target.add(new THREE.Mesh(tegGeo, locTegMat));
        target.add(new THREE.Mesh(createCurvedLeadingVein(side, 1.3, tegLead, tegTrail, 0.008, geos), veinMat));
      }
    }

    leftHindPivot = new THREE.Group();
    rightHindPivot = new THREE.Group();
    leftHindPivot.position.set(-0.1, 0.065, 0.05);
    rightHindPivot.position.set(0.1, 0.065, 0.05);
    // вуховертка: складена пачка лягає під надкрила, тому основа крила зсувається вперед
    if (isEarwig) for (const piv of [leftHindPivot, rightHindPivot]) {
      piv.userData.foldShift = EARWIG_FOLD_SHIFT;
      piv.userData.foldShiftX = EARWIG_FOLD_SHIFT_X;
    }
    bodyGroup.add(leftHindPivot, rightHindPivot);

    if (isEarwig) {
      const earMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          map: createEarwigWingTexture(textures),
          roughness: 0.4,
          transparent: true,
          opacity: 0.82,
          side: THREE.DoubleSide,
        }),
      );
      for (const side of [-1, 1] as const) {
        const geo = createMorphableWing(side, EARWIG_SPAN, earwigLead, earwigTrail, undefined, geos, morphWings, {
          spanSegs: 30,
          chordSegs: 20,
          camberAmp: 0.12,
          twistAmp: 0.5,
          bendAmp: 0.1,
        });
        morphWings[morphWings.length - 1].origami = { leadFn: (x) => earwigLead(x / EARWIG_SPAN), segments: 5, span: EARWIG_SPAN };
        (side === 1 ? rightHindPivot : leftHindPivot).add(new THREE.Mesh(geo, earMat));
      }
    } else {
      const hindMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          map: createLocustHindTexture(textures),
          roughness: 0.45,
          transparent: true,
          opacity: 0.86,
          side: THREE.DoubleSide,
        }),
      );
      for (const side of [-1, 1] as const) {
        const geo = createMorphableWing(side, LOCUST_HIND_SPAN, locustHindLead, locustHindTrail, undefined, geos, morphWings, {
          spanSegs: 22,
          chordSegs: 16,
          camberAmp: 0.12,
          twistAmp: 0.6,
          bendAmp: 0.12,
        });
        morphWings[morphWings.length - 1].pleat = { leadFn: (x) => locustHindLead(x / LOCUST_HIND_SPAN) };
        (side === 1 ? rightHindPivot : leftHindPivot).add(new THREE.Mesh(geo, hindMat));
      }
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

      const elyGeoR = createElytronShell(1, 0.34, 0.16, 0.07, geos);
      const elyGeoL = createElytronShell(-1, 0.34, 0.16, 0.07, geos);
      rightElytraPitch.add(new THREE.Mesh(elyGeoR, bodyMat));
      leftElytraPitch.add(new THREE.Mesh(elyGeoL, bodyMat));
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

    // 6 delicate segmented legs for thrips / featherwing beetles
    for (const side of [-1, 1] as const) {
      addSegmentedInsectLeg(side, [0.06, -0.07, 0.2], { femurVec: [0.07, -0.05, 0.06], tibiaVec: [0.01, -0.09, 0.04], tarsusVec: [0.01, -0.02, 0.04], femurR1: 0.01, femurR2: 0.008, tibiaR: 0.005 }, bodyMat);
      addSegmentedInsectLeg(side, [0.07, -0.07, 0.04], { femurVec: [0.08, -0.06, -0.02], tibiaVec: [0.01, -0.1, -0.05], tarsusVec: [0.01, -0.02, -0.05], femurR1: 0.01, femurR2: 0.008, tibiaR: 0.005 }, bodyMat);
      addSegmentedInsectLeg(side, [0.06, -0.07, -0.1], { femurVec: [0.08, -0.06, -0.08], tibiaVec: [0.01, -0.1, -0.1], tarsusVec: [0.01, -0.02, -0.06], femurR1: 0.01, femurR2: 0.008, tibiaR: 0.005 }, bodyMat);
    }

    const buildBristleWing = (sideSign: number, targetGroup: THREE.Group, spanLen: number) => {
      const shaftGeo = new THREE.CylinderGeometry(0.015, 0.01, spanLen, 6, 14);
      shaftGeo.rotateZ(Math.PI / 2);
      shaftGeo.translate(sideSign * (spanLen / 2), 0, 0);
      const parts: THREE.BufferGeometry[] = [shaftGeo];
      for (let i = 0; i < 12; i++) {
        const x = sideSign * (0.2 + (i / 11) * (spanLen - 0.22));
        for (const [z, yaw] of [
          [0.14, sideSign * 0.18],
          [-0.18, -sideSign * 0.24],
        ]) {
          const g = new THREE.CylinderGeometry(0.005, 0.003, 0.36, 4, 4);
          g.rotateX(Math.PI / 2);
          g.rotateY(yaw);
          g.translate(x, 0, z);
          parts.push(g);
        }
      }
      const merged = trackGeo(mergeGeometries(parts));
      for (const g of parts) g.dispose();
      targetGroup.add(new THREE.Mesh(merged, bristleMat));
    };

    if (isPtiliidae) {
      leftHindPivot = new THREE.Group();
      rightHindPivot = new THREE.Group();
      leftHindPivot.position.set(-0.14, 0.06, 0.02);
      rightHindPivot.position.set(0.14, 0.06, 0.02);
      // корпус стоїть майже вертикально, а площина взмаху — горизонтальна
      const strokePlane = new THREE.Group();
      strokePlane.position.set(0, 0.06, 0.02);
      strokePlane.rotation.x = 1.0;
      leftHindPivot.position.set(-0.14, 0, 0);
      rightHindPivot.position.set(0.14, 0, 0);
      strokePlane.add(leftHindPivot, rightHindPivot);
      bodyGroup.add(strokePlane);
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

  // перелік поверхонь крил
  const surfaces: WingSurface[] = [];
  const pivots: Array<[THREE.Group | undefined, 1 | -1, WingGroup]> = [
    [rightForeShoulder, 1, 'fore'],
    [leftForeShoulder, -1, 'fore'],
    [rightHindPivot, 1, 'hind'],
    [leftHindPivot, -1, 'hind'],
  ];
  for (const [pivot, side, group] of pivots) {
    pivot?.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const type = obj.geometry.type;
      // кістки, жилки та суглоби не є несучими поверхнями
      if (type === 'CylinderGeometry' || type === 'TubeGeometry' || type === 'SphereGeometry' || type === 'ConeGeometry') return;
      surfaces.push({ mesh: obj, side, group });
      const morph = morphWings.find((m) => m.geo === obj.geometry);
      if (morph) morph.group = group;
    });
  }

  // смуги крила для оцінки сил: [передня A, задня A, передня B, задня B]
  const strips: WingStrip[] = [];
  const at = (obj: THREE.Object3D, x: number, y: number, z: number): Anchor => ({ obj, local: new THREE.Vector3(x, y, z) });
  for (const { mesh, side, group } of surfaces) {
    const geo = mesh.geometry;
    const morph = morphWings.find((m) => m.geo === geo);
    const bat = batWings.find((w) => w.memGeo === geo);
    if (morph || bat) {
      const cols = bat ? 7 : morph!.vArr.indexOf(1) + 1;
      const rows = geo.attributes.position.count / cols;
      for (let i = 0; i < rows - 1; i++) {
        const v = (index: number): Anchor => ({ obj: mesh, geo, index });
        strips.push({ side, group, weight: 1, points: [v(i * cols), v(i * cols + cols - 1), v((i + 1) * cols), v((i + 1) * cols + cols - 1)] });
      }
    }
  }
  // пташине крило: смуги від кістки (основа пера) до кінчиків сусідніх пер
  for (const w of birdWings) {
    const feathers = [...w.secondaries, ...w.primaries];
    for (let i = 0; i < feathers.length - 1; i++) {
      const [a, b] = [feathers[i], feathers[i + 1]];
      strips.push({ side: w.side, group: 'fore', weight: 1, points: [at(a, 0, 0, 0.03), at(a, 0, 0, -0.55), at(b, 0, 0, 0.03), at(b, 0, 0, -0.55)] });
    }
  }
  if (specimenId === 'thrips' || specimenId === 'ptiliidae') {
    for (const { mesh, side, group } of surfaces) {
      const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position as THREE.BufferAttribute);
      const span = side === 1 ? box.max.x : -box.min.x;
      const step = (span - 0.2) / 6;
      for (let i = 0; i < 6; i++) {
        const x0 = side * (0.2 + i * step);
        const x1 = side * (0.2 + (i + 1) * step);
        // щетинки пропускають частину повітря
        strips.push({ side, group, weight: 0.6, points: [at(mesh, x0, 0, 0.3), at(mesh, x0, 0, -0.34), at(mesh, x1, 0, 0.3), at(mesh, x1, 0, -0.34)] });
      }
    }
  }

  const contact: ContactSurface[] = [];
  if (specimenId === 'butterfly' || specimenId === 'thrips' || specimenId === 'ptiliidae') {
    for (const { mesh, side } of surfaces) {
      const recomputed = morphWings.some((m) => m.geo === mesh.geometry);
      const base = recomputed
        ? null
        : new Float32Array((mesh.geometry.attributes.position as THREE.BufferAttribute).array);
      mesh.frustumCulled = false;
      contact.push({ mesh, side, base });
    }
  }

  // точка кінчика крила на справжній геометрії
  const useHind = ['strepsiptera', 'beetle', 'cetonia', 'ptiliidae', 'earwig'].includes(specimenId);
  const tipFor = (side: 1 | -1, only?: WingGroup): THREE.Object3D => {
    const bird = birdWings.find((w) => w.side === side);
    if (bird) return bird.tip;
    const group: WingGroup = only ?? (useHind ? 'hind' : 'fore');
    const hindPair = group === 'hind';
    const pivot = side === 1 ? (hindPair ? rightHindPivot : rightForeShoulder) : hindPair ? leftHindPivot : leftForeShoulder;
    const anchor = new THREE.Object3D();
    const bat = batWings.find((w) => w.sideSign === side);
    if (bat) {
      anchor.userData.vertex = { geo: bat.memGeo, index: 20 * 7 };
      pivot!.add(anchor);
      return anchor;
    }
    const morph = morphWings
      .filter((m) => m.group === group && m.sideSign === side)
      .sort((x, y) => Math.abs(y.baseXYZ[y.baseXYZ.length - 3]) - Math.abs(x.baseXYZ[x.baseXYZ.length - 3]))[0];
    if (morph) {
      const rows = morph.uArr.length;
      const cols = morph.vArr.lastIndexOf(0) > 0 ? rows - morph.vArr.lastIndexOf(0) : 1;
      anchor.userData.vertex = { geo: morph.geo, index: rows - 1 - Math.floor(cols / 2) };
    } else {
      anchor.position.set(side * (specimenId === 'ptiliidae' ? 1.32 : specimenId === 'thrips' ? 1.24 : 1.16), 0, 0);
    }
    pivot!.add(anchor);
    return anchor;
  };
  const tipRight = tipFor(1);
  const tipLeft = tipFor(-1);
  // у бабки та сарани передні й задні крила мають власні траєкторії
  const twoPairs = specimenId === 'dragonfly' || specimenId === 'locust';
  const pathTips: Array<{ obj: THREE.Object3D; side: 1 | -1; group: WingGroup }> = twoPairs
    ? (['fore', 'hind'] as const).flatMap((g) => ([1, -1] as const).map((s) => ({ obj: tipFor(s, g), side: s, group: g })))
    : [
        { obj: tipRight, side: 1, group: useHind ? 'hind' : 'fore' },
        { obj: tipLeft, side: -1, group: useHind ? 'hind' : 'fore' },
      ];

  // вихор передньої кромки (схематична спіраль)
  const vortices: LineSegments2[] = [];
  const withLev = ['hummingbird', 'hawkmoth', 'bee', 'fly', 'mosquito', 'strepsiptera', 'bat', 'butterfly', 'dragonfly', 'beetle', 'cetonia', 'locust'];
  if (withLev.includes(specimenId)) {
    const leading: Array<{ geo: THREE.BufferGeometry; side: 1 | -1; group: WingGroup; cols: number; rows: number; mesh: THREE.Mesh }> = [];
    for (const surf of surfaces) {
      const bat = batWings.find((w) => w.memGeo === surf.mesh.geometry);
      const morph = morphWings.find((m) => m.geo === surf.mesh.geometry);
      if (!bat && !morph) continue;
      // головне крило пари (у зчеплених — переднє)
      if (leading.some((l) => l.side === surf.side && l.group === surf.group)) continue;
      const total = surf.mesh.geometry.attributes.uv ? morph!.vArr.length : 21 * 7;
      const cols = bat ? 7 : morph!.vArr.indexOf(1) + 1;
      leading.push({ geo: surf.mesh.geometry, side: surf.side, group: surf.group, cols, rows: total / cols, mesh: surf.mesh });
    }
    for (const info of leading) {
      const geo = trackGeo(new LineSegmentsGeometry());
      geo.setPositions(new Float32Array(3 * 60 * 6));
      const line = new LineSegments2(geo, trackMat(new LineMaterial({ color: 0x00b2ff, linewidth: 2.6, transparent: true, depthWrite: false })));
      line.frustumCulled = false;
      line.userData.leading = info;
      root.add(line);
      vortices.push(line);
    }
  }

  const clapJet = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0.8, -0.35), 0.7, 0x0891b2, 0.18, 0.12);
  clapJet.visible = false;
  root.add(clapJet);

  const rig: AnimalRig = {
    root,
    bodyGroup,
    leftForeShoulder,
    rightForeShoulder,
    leftHindPivot,
    rightHindPivot,
    leftElytra,
    rightElytra,
    leftElytraPitch,
    rightElytraPitch,
    leftHaltere,
    rightHaltere,
    birdWings,
    antennae,
    morphWings,
    batWings,
    tail,
    abdomen,
    abdomenRest,
    legs,
    halterePlanes,
    surfaces,
    strips,
    contact,
    tipRight,
    tipLeft,
    wingtipMarkerLeft,
    wingtipMarkerRight,
    vortices,
    clapJet,
    cycle: [],
    trajectoryGroup: new THREE.Group(),
    wingPaths: [],
    disposables: { geometries: geos, materials: mats, textures },
  };
  rig.cycle = sampleCycle(rig, specimenId, mode, options);
  root.add(rig.trajectoryGroup);
  for (const tip of pathTips) {
    const baseColor = twoPairs ? PATH_COLORS[tip.group] : PATH_COLORS.single;
    const segments = new Float32Array(PATH_BINS * 6);
    const geo = trackGeo(new LineSegmentsGeometry());
    geo.setPositions(segments);
    const material = trackMat(new LineMaterial({ color: baseColor, linewidth: 2.4, transparent: true, opacity: 0.8, depthWrite: false }));
    const line = new LineSegments2(geo, material);
    line.frustumCulled = false;
    rig.trajectoryGroup.add(line);
    rig.wingPaths.push({ obj: tip.obj, side: tip.side, group: tip.group, bins: new Float32Array(PATH_BINS * 3), segments, geo, line, material, baseColor, lastBin: -1 });
  }
  // попередньо заповнюємо траєкторії по одному циклу, далі вони оновлюються наживо
  for (let k = 0; k < PATH_BINS; k++) {
    poseAnimalRig(rig, getWingPose(specimenId, k / PATH_BINS, mode, options));
    rig.root.updateMatrixWorld(true);
    recordWingPaths(rig, k);
  }
  poseAnimalRig(rig, getWingPose(specimenId, 0, mode, options));
  return rig;
}

/** Не дає крилу пройти крізь середню площину тіла: гнучке крило притискається до партнера */
function applyContact(rig: AnimalRig): void {
  if (!rig.contact.length) return;
  rig.root.updateMatrixWorld(true);
  const toBody = new THREE.Matrix4();
  const fromBody = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const inverseBody = new THREE.Matrix4().copy(rig.bodyGroup.matrixWorld).invert();
  for (const { mesh, side, base } of rig.contact) {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    toBody.multiplyMatrices(inverseBody, mesh.matrixWorld);
    fromBody.copy(toBody).invert();
    for (let i = 0; i < pos.count; i++) {
      if (base) v.fromArray(base, i * 3);
      else v.fromBufferAttribute(pos, i);
      v.applyMatrix4(toBody);
      if (side * v.x < 0.004) v.x = side * 0.004;
      v.applyMatrix4(fromBody);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
}

/** Поза крила однієї сторони з урахуванням керувальних відхилень */
function sidePose(pose: WingPose, c: SideControl): WingPose {
  const up = Math.max(0, -Math.sin(pose.phase * Math.PI * 2));
  const down = Math.max(0, Math.sin(pose.phase * Math.PI * 2));
  const fold = c.foldUp * up + c.foldDown * Math.max(down, 0.3);
  const adjust = (w: WingState): WingState => ({
    ...w,
    flap: w.flap * c.amp,
    sweep: w.sweep * c.amp,
    pitch: w.pitch + c.pitch,
    camber: w.camber + c.camber,
    fold: Math.min(1, w.fold + fold),
  });
  return { ...pose, fore: adjust(pose.fore), hind: adjust(pose.hind), handCamber: pose.handCamber + c.camber };
}

/** Виставляє геометрію тварини в задану позу (без індикаторів) */
export function poseAnimalRig(rig: AnimalRig, pose: WingPose, control: Control = neutralControl()): void {
  rig.root.rotation.set(control.pitch, control.yaw, control.roll, 'YXZ');
  rig.bodyGroup.position.y = pose.bodyHeave;
  rig.bodyGroup.rotation.x = pose.bodyPitch;

  const right = sidePose(pose, control.right);
  const left = sidePose(pose, control.left);
  const own = (side: 1 | -1) => (side === 1 ? right : left);

  // порядок YZX: спершу тангаж навколо власної осі крила, потім взмах, потім винос
  const setWing = (group: THREE.Group | undefined, side: 1 | -1, w: WingState) => {
    group?.rotation.set(-w.pitch, -side * w.sweep, side * w.flap, 'YZX');
  };
  setWing(rig.rightForeShoulder, 1, right.fore);
  setWing(rig.leftForeShoulder, -1, left.fore);
  setWing(rig.rightHindPivot, 1, right.hind);
  setWing(rig.leftHindPivot, -1, left.hind);
  for (const [piv, w] of [[rig.rightHindPivot, right.hind], [rig.leftHindPivot, left.hind]] as const) {
    if (piv?.userData.foldShift) {
      piv.position.z = 0.05 + piv.userData.foldShift * w.fold;
      piv.position.x = Math.sign(piv.position.x) * (0.1 - piv.userData.foldShiftX * w.fold);
    }
  }

  for (const w of rig.birdWings) poseBirdWing(w, own(w.side));
  for (const w of rig.batWings) updateBatWingGeometry(w, own(w.sideSign));

  for (const m of rig.morphWings) {
    const p = own(m.sideSign);
    const wing = m.group === 'hind' ? p.hind : p.fore;
    applyWingMorph(m, wing, wing.camber);
  }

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

  if (rig.rightHaltere && rig.leftHaltere) {
    rig.rightHaltere.rotation.set(0, 0, pose.haltereAngle);
    rig.leftHaltere.rotation.set(0, 0, -pose.haltereAngle);
  }

  if (rig.tail) {
    rig.tail.rotation.set(control.tailPitch, 0, control.tailRoll, 'YXZ');
    rig.tail.scale.x = 1 + control.tailSpread;
  }
  rig.abdomen?.rotation.set(rig.abdomenRest + control.abdomenPitch, -control.abdomenYaw, 0);
  for (const leg of rig.legs) {
    // найбільше працюють задні ніжки
    const weight = leg.rank >= 2 ? 1 : leg.rank === 1 ? 0.5 : 0.25;
    leg.group.rotation.set(0, 0, -leg.side * weight * (control.legDrop + leg.side * control.legSkew));
  }

  applyContact(rig);

  for (const tip of [rig.tipRight, rig.tipLeft, ...rig.wingPaths.map((w) => w.obj)]) {
    const ref = tip.userData.vertex as { geo: THREE.BufferGeometry; index: number } | undefined;
    if (ref) tip.position.fromBufferAttribute(ref.geo.attributes.position as THREE.BufferAttribute, ref.index);
  }
}

const _tip = new THREE.Vector3();

/** Записує положення кінчиків у комірку фази та перебудовує замкнений контур */
function recordWingPaths(rig: AnimalRig, bin: number): void {
  const point = new THREE.Vector3();
  for (const path of rig.wingPaths) {
    path.obj.getWorldPosition(_tip);
    rig.root.worldToLocal(_tip);
    if (rig.contact.length) _tip.x = path.side === 1 ? Math.max(_tip.x, 0.004) : Math.min(_tip.x, -0.004);
    // якщо кадри пропустили кілька комірок фази, заповнюємо пропуск лінійно — без зубців
    const gap = path.lastBin < 0 ? 0 : (bin - path.lastBin + PATH_BINS) % PATH_BINS;
    if (gap > 1 && gap < PATH_BINS / 3) {
      point.fromArray(path.bins, path.lastBin * 3);
      for (let k = 1; k < gap; k++) {
        const j = (path.lastBin + k) % PATH_BINS;
        point.lerp(_tip, 1 / (gap - k + 1));
        point.toArray(path.bins, j * 3);
      }
    }
    path.lastBin = bin;
    _tip.toArray(path.bins, bin * 3);
    for (let i = 0; i < PATH_BINS; i++) {
      const j = (i + 1) % PATH_BINS;
      path.segments.set(path.bins.subarray(i * 3, i * 3 + 3), i * 6);
      path.segments.set(path.bins.subarray(j * 3, j * 3 + 3), i * 6 + 3);
    }
    (path.geo.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
  }
}

const HIGHLIGHT = new THREE.MeshStandardMaterial({
  color: 0xf0269b,
  emissive: 0xc0126f,
  emissiveIntensity: 0.55,
  roughness: 0.45,
  transparent: true,
  opacity: 0.93,
  side: THREE.DoubleSide,
});

/** Фарбує органи, що зараз гасять порив */
export interface Highlighted {
  /** меш → орган, що зараз виділений рожевим (для підказок) */
  meshes: Map<THREE.Object3D, Organ>;
  /** сторони, крила яких виділені: 1 — праве (+x), -1 — ліве */
  wingSides: Set<1 | -1>;
}

export function highlightOrgans(rig: AnimalRig, organs: Organ[], control: Control): Highlighted {
  const wanted = new Map<THREE.Object3D, Organ>();
  const wingSides = new Set<1 | -1>();
  const add = (organ: Organ, ...groups: Array<THREE.Object3D | undefined>) => {
    for (const group of groups) {
      group?.traverse((child) => {
        if (child instanceof THREE.Mesh && !rig.halterePlanes.includes(child)) wanted.set(child, organ);
      });
    }
  };
  const right = [rig.rightForeShoulder, rig.rightHindPivot];
  const left = [rig.leftForeShoulder, rig.leftHindPivot];
  // корекція не потрібна — нічого не виділяємо
  if (control.correcting > 0.12) {
    for (const organ of organs) {
      if (organ === 'wings') {
        add(organ, ...right, ...left);
        wingSides.add(1).add(-1);
      }
      if (organ === 'wing') {
        const strength = (c: SideControl) => c.amp + Math.abs(c.pitch) * 0.1 + c.pitch * 0.5;
        const rightWins = strength(control.right) >= strength(control.left);
        add(organ, ...(rightWins ? right : left));
        wingSides.add(rightWins ? 1 : -1);
      }
      if (organ === 'tail') add(organ, rig.tail);
      if (organ === 'abdomen') add(organ, rig.abdomen);
      if (organ === 'legs') add(organ, ...rig.legs.map((l) => l.group));
      if (organ === 'halteres') add(organ, rig.rightHaltere, rig.leftHaltere);
      if (organ === 'antennae') add(organ, ...rig.antennae);
      if (organ === 'elytra') add(organ, rig.rightElytra, rig.leftElytra);
    }
  }
  rig.root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child instanceof LineSegments2) return;
    const original = child.userData.originalMaterial as THREE.Material | undefined;
    if (wanted.has(child)) {
      if (!original) {
        child.userData.originalMaterial = child.material;
        child.material = HIGHLIGHT;
      }
    } else if (original) {
      child.material = original;
      delete child.userData.originalMaterial;
    }
  });
  return { meshes: wanted, wingSides };
}

function updateVortices(rig: AnimalRig, pose: WingPose, visible: boolean): void {
  if (!rig.vortices.length) return;
  const n = rig.cycle.length;
  const sample = rig.cycle[Math.round(pose.phase * n) % n];
  const peak = { fore: 1e-9, hind: 1e-9 };
  for (const c of rig.cycle) {
    peak.fore = Math.max(peak.fore, c.force.fore.length());
    peak.hind = Math.max(peak.hind, c.force.hind.length());
  }
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const te = new THREE.Vector3();
  const back = new THREE.Vector3();
  const up = new THREE.Vector3();
  for (const line of rig.vortices) {
    const info = line.userData.leading as { geo: THREE.BufferGeometry; side: 1 | -1; group: WingGroup; cols: number; rows: number; mesh: THREE.Mesh };
    const force = sample.force[info.group];
    const strength = force.length() / peak[info.group];
    line.visible = visible && strength > 0.3;
    if (!line.visible) continue;
    line.material.opacity = Math.min(1, strength);
    // бік розрідження — той, куди дивиться аеродинамічна сила
    up.copy(force).normalize();
    up.x *= info.side;
    const pos = info.geo.attributes.position as THREE.BufferAttribute;
    const buffer = (line.geometry.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
    const out = buffer.array as Float32Array;
    const point = (u: number, strand: number, target: THREE.Vector3) => {
      const row = u * (info.rows - 1);
      const i0 = Math.floor(row);
      const i1 = Math.min(info.rows - 1, i0 + 1);
      const f = row - i0;
      target.fromBufferAttribute(pos, i0 * info.cols).lerp(a.fromBufferAttribute(pos, i1 * info.cols), f);
      te.fromBufferAttribute(pos, i0 * info.cols + info.cols - 1);
      info.mesh.localToWorld(target);
      info.mesh.localToWorld(te);
      back.subVectors(te, target).normalize();
      const r = (0.012 + 0.055 * u) * Math.min(1, strength);
      const angle = u * 34 - pose.phase * 90 + (strand * Math.PI * 2) / 3;
      target.addScaledVector(up, r * (1 + Math.cos(angle))).addScaledVector(back, r * (1 + Math.sin(angle)));
      rig.root.worldToLocal(target);
    };
    let k = 0;
    const p0 = new THREE.Vector3();
    for (let strand = 0; strand < 3; strand++) {
      for (let i = 0; i < 60; i++) {
        point(0.08 + (i / 60) * 0.74, strand, p0);
        point(0.08 + ((i + 1) / 60) * 0.74, strand, b);
        out.set([p0.x, p0.y, p0.z, b.x, b.y, b.z], k);
        k += 6;
      }
    }
    buffer.needsUpdate = true;
  }
}

export function updateAnimalRig(
  rig: AnimalRig,
  specimenId: SpecimenId,
  pose: WingPose,
  showTrajectory: boolean,
  control: Control = neutralControl(),
  controlActive = false,
  organs: Organ[] = [],
  showWingPaths = showTrajectory,
): Highlighted {
  const highlighted = highlightOrgans(rig, organs, control);
  poseAnimalRig(rig, pose, control);
  rig.root.updateMatrixWorld(true);

  // жива траєкторія кінчиків: лишається і в маневрі, і під час стабілізації
  rig.trajectoryGroup.visible = showWingPaths;
  if (showWingPaths) {
    recordWingPaths(rig, Math.floor(pose.phase * PATH_BINS) % PATH_BINS);
    for (const path of rig.wingPaths) {
      path.material.color.setHex(highlighted.wingSides.has(path.side) ? PATH_COLORS.highlight : path.baseColor);
    }
  }
  for (const arc of rig.halterePlanes) {
    (arc.material as THREE.MeshBasicMaterial).opacity = 0.18 + control.gust * 0.5;
    arc.visible = showTrajectory || controlActive;
  }
  const markerMat = rig.wingtipMarkerRight.material as THREE.MeshStandardMaterial;
  markerMat.color.setHex(PHASE_HEX[pose.phaseKind]);
  markerMat.emissive.setHex(PHASE_HEX[pose.phaseKind]);
  rig.tipRight.getWorldPosition(rig.wingtipMarkerRight.position);
  rig.tipLeft.getWorldPosition(rig.wingtipMarkerLeft.position);
  rig.root.worldToLocal(rig.wingtipMarkerRight.position);
  rig.root.worldToLocal(rig.wingtipMarkerLeft.position);
  if (rig.contact.length) {
    rig.wingtipMarkerRight.position.x = Math.max(rig.wingtipMarkerRight.position.x, 0.004);
    rig.wingtipMarkerLeft.position.x = Math.min(rig.wingtipMarkerLeft.position.x, -0.004);
  }
  rig.wingtipMarkerRight.visible = showTrajectory;
  rig.wingtipMarkerLeft.visible = showTrajectory;

  updateVortices(rig, pose, showTrajectory);
  rig.clapJet.visible = showTrajectory && specimenId === 'butterfly' && (pose.phase < 0.1 || pose.phase > 0.94);
  return highlighted;
}

export function disposeAnimalRig(rig: AnimalRig): void {
  for (const g of rig.disposables.geometries) g.dispose();
  for (const m of rig.disposables.materials) m.dispose();
  for (const t of rig.disposables.textures) t.dispose();
}
