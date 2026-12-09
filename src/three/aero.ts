import * as THREE from 'three';
import { airspeed, getWingPose, type PoseOptions } from '../atlas/kinematics';
import type { FlightModeOption, SpecimenId } from '../atlas/types';
import { poseAnimalRig, type AnimalRig, type WingGroup } from './animalModels';

/**
 * Квазістаціонарна оцінка методом смуг. Крило поділене на смуги «передня кромка —
 * задня кромка», узяті з тієї самої геометрії, що на екрані. На кожній смузі:
 * підйомна сила перпендикулярна обдуванню, опір — вздовж нього.
 * Комахи й колібрі: коефіцієнти Dickinson et al. 1999 (відривна течія з вихором);
 * інші хребетні: присоединений потік з малим профільним опором.
 * Це не CFD: захоплення сліду, взаємодія крил і прогин профілю не враховуються.
 */
export interface Anchor {
  obj: THREE.Object3D;
  local?: THREE.Vector3;
  geo?: THREE.BufferGeometry;
  index?: number;
}

export interface WingStrip {
  side: 1 | -1;
  group: WingGroup;
  weight: number;
  /** [передня кромка A, задня A, передня B, задня B] */
  points: [Anchor, Anchor, Anchor, Anchor];
}

export interface CycleSample {
  /** сила на праві крила кожної пари в системі тварини: +y — підйом, +z — тяга */
  force: Record<WingGroup, THREE.Vector3>;
  tipRight: THREE.Vector3;
  tipLeft: THREE.Vector3;
}

const DEG = 180 / Math.PI;

function coefficients(alpha: number, attached: boolean): [number, number] {
  if (attached) return [1.5 * Math.sin(2 * alpha), 0.05 + 1.6 * Math.sin(alpha) ** 2];
  const a = alpha * DEG;
  return [
    0.225 + 1.58 * Math.sin((2.13 * a - 7.2) / DEG),
    1.92 - 1.55 * Math.cos((2.04 * a - 9.82) / DEG),
  ];
}

function snapshot(rig: AnimalRig): THREE.Vector3[][] {
  rig.root.updateMatrixWorld(true);
  return rig.strips.map((strip) =>
    strip.points.map(({ obj, local, geo, index }) => {
      const v = new THREE.Vector3();
      if (geo) v.fromBufferAttribute(geo.attributes.position as THREE.BufferAttribute, index!);
      else v.copy(local!);
      return v.applyMatrix4(obj.matrixWorld);
    }),
  );
}

const mean = (pts: THREE.Vector3[]) =>
  pts.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(pts.length);

export function sampleCycle(
  rig: AnimalRig,
  specimenId: SpecimenId,
  mode: FlightModeOption,
  options: PoseOptions = {},
  samples = 64,
): CycleSample[] {
  const dp = 0.25 / samples;
  const U = airspeed(specimenId, mode);
  const attached = ['passer', 'columba', 'bat', 'pterosaur'].includes(specimenId);
  const result: CycleSample[] = [];

  for (let k = 0; k < samples; k++) {
    const p = k / samples;
    poseAnimalRig(rig, getWingPose(specimenId, p - dp, mode, options));
    const before = snapshot(rig);
    poseAnimalRig(rig, getWingPose(specimenId, p + dp, mode, options));
    const after = snapshot(rig);
    poseAnimalRig(rig, getWingPose(specimenId, p, mode, options));
    const now = snapshot(rig);

    const force = { fore: new THREE.Vector3(), hind: new THREE.Vector3() };
    rig.strips.forEach((strip, s) => {
      if (strip.side !== 1) return;
      const [leA, teA, leB, teB] = now[s];
      const area =
        new THREE.Vector3().subVectors(teB, leA).cross(new THREE.Vector3().subVectors(leB, teA)).length() / 2;
      if (area < 1e-6) return;
      const chord = leA.clone().sub(teA).add(leB).sub(teB).normalize();
      const span = leB.clone().add(teB).sub(leA).sub(teA).normalize();
      const normal = span.clone().cross(chord).normalize();
      const velocity = mean(after[s]).sub(mean(before[s])).divideScalar(2 * dp);
      velocity.z += U;
      // лише складова обдування поперек розмаху
      velocity.addScaledVector(span, -velocity.dot(span));
      const speed = velocity.length();
      if (speed < 1e-6) return;
      const dir = velocity.clone().divideScalar(speed);
      const across = dir.dot(normal);
      const alpha = Math.asin(Math.min(1, Math.abs(across)));
      const [cl, cd] = coefficients(alpha, attached);
      const lift = normal.multiplyScalar(across > 0 ? -1 : 1);
      lift.addScaledVector(dir, -lift.dot(dir));
      const q = 0.5 * area * speed * speed * strip.weight;
      if (lift.lengthSq() > 1e-10) force[strip.group].addScaledVector(lift.normalize(), q * cl);
      force[strip.group].addScaledVector(dir, -q * cd);
    });

    const tipRight = rig.tipRight.getWorldPosition(new THREE.Vector3());
    const tipLeft = rig.tipLeft.getWorldPosition(new THREE.Vector3());
    if (rig.contact.length) {
      tipRight.x = Math.max(tipRight.x, 0.004);
      tipLeft.x = Math.min(tipLeft.x, -0.004);
    }
    result.push({ force, tipRight, tipLeft });
  }
  return result;
}
