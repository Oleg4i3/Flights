import * as THREE from 'three';
import type { WingPose } from '../atlas/types';

/** Довжини кісток незмінні; складання відбувається лише обертанням у суглобах. */
export const HUMERUS = 0.22;
export const FOREARM = 0.32;

export interface BirdWingHandle {
  side: 1 | -1;
  humerus: THREE.Group;
  elbow: THREE.Group;
  wrist: THREE.Group;
  secondaries: THREE.Mesh[];
  primaries: THREE.Mesh[];
  /** суцільна поверхня покривних пер із передньою складкою (propatagium) */
  covert: THREE.BufferGeometry;
  tip: THREE.Object3D;
}

/** Кути сегментів у площині крила від напрямку «вбік», + назад */
export function birdJointAngles(fold: number) {
  return {
    humerus: 0.55 + fold * 0.6,
    forearm: -0.45 - fold * 0.35,
    hand: 0.14 + fold * 1.15,
  };
}

export function poseBirdWing(w: BirdWingHandle, pose: WingPose): void {
  const s = w.side;
  const a = birdJointAngles(pose.fore.fold);
  w.humerus.rotation.y = s * a.humerus;
  w.elbow.rotation.y = s * (a.forearm - a.humerus);
  w.wrist.rotation.set(-pose.handPitch, s * (a.hand - a.forearm), 0, 'YXZ');

  // пера тримають напрямок «назад», а не повертаються разом із кісткою
  w.secondaries.forEach((f, i) => {
    const splay = 0.04 + (i / (w.secondaries.length - 1)) * 0.16;
    f.rotation.y = -s * (splay + a.forearm);
  });
  const n = w.primaries.length;
  w.primaries.forEach((f, i) => {
    const t = i / (n - 1);
    const spread = THREE.MathUtils.lerp(0.2, Math.PI / 2 - a.hand, Math.pow(t, 1.2));
    f.rotation.y = -s * (spread + a.hand);
    f.rotation.z = s * pose.featherGap * 0.45 * Math.max(0, (i - 2) / (n - 3));
  });

  const elbow = [s * HUMERUS * Math.cos(a.humerus), -HUMERUS * Math.sin(a.humerus)];
  const wrist = [elbow[0] + s * FOREARM * Math.cos(a.forearm), elbow[1] - FOREARM * Math.sin(a.forearm)];
  const end = [wrist[0] + s * 0.22 * Math.cos(a.hand), wrist[1] - 0.22 * Math.sin(a.hand)];
  // передня кромка йде прямо від плеча до зап'ястка, задня — за ліктем
  const stations = [
    { le: [0, 0.05], te: [0, -0.2], camber: pose.fore.camber },
    { le: [wrist[0] * 0.5, wrist[1] * 0.5 + 0.07], te: [elbow[0], elbow[1] - 0.1], camber: pose.fore.camber },
    { le: [wrist[0], wrist[1] + 0.025], te: [wrist[0] * 0.96, wrist[1] - 0.14], camber: pose.handCamber },
    { le: [end[0], end[1] + 0.012], te: [end[0] - s * 0.02, end[1] - 0.07], camber: pose.handCamber * 0.5 },
  ];
  const pos = w.covert.attributes.position as THREE.BufferAttribute;
  stations.forEach(({ le, te, camber }, i) => {
    [0, 0.45, 1].forEach((v, j) => {
      const lift = j === 1 ? camber * 0.06 : 0;
      // закрутка: передня кромка назовні піднімається або опускається
      const twist = pose.fore.twist * (i / 3) * (0.45 - v) * 0.18;
      pos.setXYZ(i * 3 + j, le[0] + (te[0] - le[0]) * v, 0.016 + lift + twist, le[1] + (te[1] - le[1]) * v);
    });
  });
  pos.needsUpdate = true;
  w.covert.computeVertexNormals();
}
