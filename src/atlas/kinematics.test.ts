import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FLIGHT_TECHNIQUES } from './atlasData';
import { classifyStrokePhase, computeSlowdownFactor, formatSlowdownUk, getWingPose, wrapPhase } from './kinematics';
import { FLIGHT_FACTS, getMotion } from './motion';
import { getControl } from './stability';
import type { FlightModeOption, SpecimenId } from './types';
import { buildAnimalRig, poseAnimalRig, type AnimalRig } from '../three/animalModels';

// моделям потрібен лише canvas для текстур
(globalThis as { document?: unknown }).document = { createElement: () => ({ getContext: () => null }) };

const cache = new Map<string, AnimalRig>();
function rigFor(id: SpecimenId, mode: FlightModeOption = 'default'): AnimalRig {
  const key = `${id}:${mode}`;
  if (!cache.has(key)) cache.set(key, buildAnimalRig(id, mode));
  return cache.get(key)!;
}

/** середня сила на крила за цикл і за напівходами */
function forces(id: SpecimenId, mode: FlightModeOption = 'default') {
  const total = new THREE.Vector3();
  const down = new THREE.Vector3();
  const up = new THREE.Vector3();
  const { cycle } = rigFor(id, mode);
  cycle.forEach((c, i) => {
    const f = c.force.fore.clone().add(c.force.hind).divideScalar(cycle.length);
    total.add(f);
    (i < cycle.length / 2 ? down : up).add(f);
  });
  return { total, down, up };
}

test('slowdown factor and phase classification', () => {
  assert.equal(computeSlowdownFactor(200, 0.8), 250);
  assert.equal(formatSlowdownUk(1000), '1 000×');
  assert.equal(wrapPhase(1.25), 0.25);
  assert.equal(classifyStrokePhase(0.25), 'downstroke');
  assert.equal(classifyStrokePhase(0.02), 'reversal');
  assert.equal(classifyStrokePhase(0.5), 'reversal');
  assert.equal(classifyStrokePhase(0.75), 'upstroke');
});

test('hovering wings push air down on BOTH half-strokes', () => {
  for (const id of ['hummingbird', 'hawkmoth', 'bee', 'fly', 'mosquito', 'strepsiptera'] as const) {
    const f = forces(id);
    assert.ok(f.down.y > 0, `${id} forward stroke lift ${f.down.y}`);
    assert.ok(f.up.y > 0, `${id} back stroke lift ${f.up.y}`);
  }
});

test('hummingbird support is split roughly 75/25 (measured from geometry)', () => {
  const f = forces('hummingbird');
  const share = f.down.y / (f.down.y + f.up.y);
  assert.ok(share > 0.68 && share < 0.82, `share ${share}`);
});

test('forward fliers get both weight support and thrust', () => {
  const cases: Array<[SpecimenId, FlightModeOption]> = [
    ['passer', 'default'],
    ['passer', 'alt'],
    ['columba', 'default'],
    ['columba', 'alt'],
    ['bat', 'default'],
    ['bat', 'alt'],
    ['pterosaur', 'default'],
    ['dragonfly', 'default'],
    ['locust', 'default'],
    ['butterfly', 'default'],
    ['beetle', 'default'],
    ['cetonia', 'default'],
    ['earwig', 'default'],
  ];
  for (const [id, mode] of cases) {
    const f = forces(id, mode);
    assert.ok(f.total.y > 0, `${id}/${mode} lift ${f.total.y.toFixed(2)}`);
    assert.ok(f.total.z > 0, `${id}/${mode} thrust ${f.total.z.toFixed(2)}`);
  }
  assert.ok(forces('thrips').total.y > 0);
  assert.ok(forces('ptiliidae').total.y > 0);
});

/** найменша відстань крила +x до середньої площини тіла та найменший x (від'ємний = пройшло крізь партнера) */
function midplane(id: SpecimenId, phase: number): number {
  const rig = rigFor(id);
  poseAnimalRig(rig, getWingPose(id, phase));
  rig.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let min = Infinity;
  for (const { mesh, side } of rig.contact) {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      // коренева частина крила нас не цікавить
      if (Math.abs(v.y) > 0.5 || Math.abs(v.z) > 0.6) min = Math.min(min, side * v.x);
    }
  }
  return min;
}

test('claps really happen and wings never pass through each other', () => {
  const claps: Array<[SpecimenId, number]> = [
    ['butterfly', 0],
    ['thrips', 0],
    ['ptiliidae', 0],
    ['ptiliidae', 0.5],
  ];
  for (const [id, phase] of claps) assert.ok(midplane(id, phase) < 0.02, `${id} no contact at ${phase}`);
  for (const id of ['butterfly', 'thrips', 'ptiliidae'] as const) {
    for (let i = 0; i < 40; i++) assert.ok(midplane(id, i / 40) > -1e-6, `${id} penetrates at ${i / 40}`);
  }
});

test('trajectory marker sits on the real wing tip', () => {
  for (const id of ['hummingbird', 'passer', 'bat', 'dragonfly', 'beetle'] as const) {
    const rig = rigFor(id);
    poseAnimalRig(rig, getWingPose(id, 16 / 64));
    rig.root.updateMatrixWorld(true);
    const tip = rig.tipRight.getWorldPosition(new THREE.Vector3());
    assert.ok(tip.distanceTo(rig.cycle[16].tipRight) < 1e-6, id);
    assert.ok(tip.length() > 0.5, `${id} tip should be far from the body`);
  }
});

/** розмах: відстань від плеча до кінчика */
function reach(id: SpecimenId, phase: number, mode: FlightModeOption = 'default'): number {
  const rig = rigFor(id, mode);
  poseAnimalRig(rig, getWingPose(id, phase, mode));
  rig.root.updateMatrixWorld(true);
  return rig.tipRight
    .getWorldPosition(new THREE.Vector3())
    .distanceTo(rig.rightForeShoulder.getWorldPosition(new THREE.Vector3()));
}

test('birds fold at two joints without stretching bones', () => {
  for (const id of ['passer', 'columba'] as const) {
    assert.ok(reach(id, 0.75) < reach(id, 0.25) * 0.92, `${id} should shorten on upstroke`);
    const [w] = rigFor(id).birdWings;
    const lengths = [0.25, 0.75].map((p) => {
      poseAnimalRig(rigFor(id), getWingPose(id, p));
      rigFor(id).root.updateMatrixWorld(true);
      return w.elbow.getWorldPosition(new THREE.Vector3()).distanceTo(w.wrist.getWorldPosition(new THREE.Vector3()));
    });
    assert.ok(Math.abs(lengths[0] - lengths[1]) < 1e-6);
  }
});

test('bat wing is drawn in on the upstroke much more than a bird wing and sweeps far forward', () => {
  const batRatio = reach('bat', 0.75) / reach('bat', 0.25);
  assert.ok(batRatio < 0.7, `bat span ratio ${batRatio}`);
  assert.ok(batRatio < reach('columba', 0.75) / reach('columba', 0.25));
  assert.ok(getWingPose('bat', 0.5).fore.sweep > 0.75, 'wings end the downstroke far forward');
  const fast = getWingPose('bat', 0.75, 'alt');
  assert.ok(fast.handCamber < 0 && fast.fore.camber > 0, 'handwing negative, armwing positive');
});

test('halteres beat in two flat planes set at an angle to each other', () => {
  for (const id of ['fly', 'mosquito', 'strepsiptera'] as const) {
    const rig = rigFor(id);
    const normals = [rig.rightHaltere!, rig.leftHaltere!].map((h) => {
      const points = [0, 0.17, 0.33, 0.5].map((p) => {
        poseAnimalRig(rig, getWingPose(id, p));
        rig.root.updateMatrixWorld(true);
        // головка дзижчальця в системі корпусу
        return rig.bodyGroup.worldToLocal(h.children[1].getWorldPosition(new THREE.Vector3()));
      });
      const hinge = rig.bodyGroup.worldToLocal(h.getWorldPosition(new THREE.Vector3()));
      const arms = points.map((q) => q.clone().sub(hinge));
      const normal = arms[0].clone().cross(arms[3]).normalize();
      for (const arm of arms) assert.ok(Math.abs(arm.dot(normal)) < 1e-6, `${id}: haltere leaves its plane`);
      return normal;
    });
    const angle = (Math.acos(Math.abs(normals[0].dot(normals[1]))) * 180) / Math.PI;
    assert.ok(angle > 45 && angle < 80, `${id}: planes at ${angle}°`);
  }
});

test('featherwing beetle elytra swing about 52 degrees', () => {
  const values = Array.from({ length: 40 }, (_, i) => getWingPose('ptiliidae', i / 40).elytraOsc);
  const range = ((Math.max(...values) - Math.min(...values)) * 180) / Math.PI;
  assert.ok(Math.abs(range - 52) < 1);
});

test('dragonfly hindwing lead is continuous and adjustable', () => {
  for (const lead of [0, 90, 180]) {
    const pose = getWingPose('dragonfly', 0, 'default', { hindLeadDeg: lead });
    const expected = getWingPose('dragonfly', lead / 360, 'default', { hindLeadDeg: lead }).fore.flap;
    assert.ok(Math.abs(pose.hind.flap - expected) < 1e-9);
  }
});

test('stabilization corrects against the disturbance; turn is asymmetric', () => {
  const roll = getControl('roll', 1.2);
  assert.ok(roll.roll > 0 && roll.left.amp > roll.right.amp);
  const pitch = getControl('pitch', 1.2);
  assert.ok(pitch.pitch < 0 && pitch.tailPitch < 0 && pitch.abdomenPitch > 0);
  const turn = getControl('turn', 2.0);
  assert.ok(turn.right.foldUp > turn.left.foldUp && turn.roll < 0);
  assert.ok(Math.abs(getControl('roll', 5.99).roll) < 0.01, 'disturbance dies out');
});

test('all specimens move continuously', () => {
  for (const tech of FLIGHT_TECHNIQUES) {
    for (const spec of tech.specimens) {
      const modes: FlightModeOption[] = spec.modes ? spec.modes.map((m) => m.id) : ['default'];
      for (const mode of modes) {
        for (let i = 0; i < 240; i++) {
          const a = getWingPose(spec.id, i / 240, mode);
          const b = getWingPose(spec.id, (i + 1) / 240, mode);
          for (const wing of ['fore', 'hind'] as const) {
            for (const key of Object.keys(a[wing]) as Array<keyof typeof a.fore>) {
              const diff = Math.abs((a[wing][key] ?? 0) - (b[wing][key] ?? 0));
              assert.ok(diff < 0.25, `${spec.id}/${mode} ${wing}.${key} jumps at ${i / 240}: ${diff}`);
            }
          }
        }
      }
    }
  }
});

test('locust forewings are working wings, hindwings give most of the force', () => {
  const { cycle } = rigFor('locust');
  const sum = (group: 'fore' | 'hind') => cycle.reduce((total, c) => total + c.force[group].y, 0);
  const share = sum('fore') / (sum('fore') + sum('hind'));
  // Jensen (1956): задні ~71% підйомної сили
  assert.ok(share > 0.18 && share < 0.4, `forewing share ${share}`);
});

test('forward and hover modes of hoverers and dragonfly push the right way', () => {
  for (const id of ['hummingbird', 'hawkmoth', 'bee', 'fly', 'mosquito', 'strepsiptera'] as const) {
    const f = forces(id, 'alt');
    assert.ok(f.total.y > 0 && f.total.z > 0, `${id} forward: ${f.total.y.toFixed(2)} ${f.total.z.toFixed(2)}`);
  }
  assert.ok(forces('dragonfly', 'alt').total.y > 0);
});

test('dragonfly sharp turn peaks at 4.3 g and reverses heading', () => {
  let peak = 0;
  for (let b = 0; b < 28; b += 0.02) {
    const note = getMotion('dragonfly', 'turn', b, 35).noteUk;
    peak = Math.max(peak, Number(note.match(/([\d,]+) g/)![1].replace(',', '.')));
  }
  assert.ok(Math.abs(peak - 4.3) < 0.15, `peak ${peak}`);
  assert.ok(Math.abs(getMotion('dragonfly', 'turn', 27.9, 35).heading - Math.PI) < 1e-6);
});

test('bat pivot: inner wing works closer to the body, outer stays open, turn is tight', () => {
  const hz = 12;
  const mid = getMotion('bat', 'pivot', 6, hz).control!;
  assert.ok(mid.right.foldUp > 0.2 && mid.right.foldUp < 0.5 && mid.left.foldUp === 0 && mid.right.amp > mid.left.amp);
  assert.ok(mid.tailSpread > 0.3 && mid.tailPitch < -0.4);
  // шлях упоперек під час розвороту — порівняно з розмахом крил
  let x = 0;
  let max = 0;
  for (let b = 0; b < 12; b += 0.01) {
    x += (getMotion('bat', 'pivot', b, hz).vx / hz) * 0.01;
    max = Math.max(max, Math.abs(x));
  }
  assert.ok(max / FLIGHT_FACTS.bat.span < 0.6, `lateral ${max / FLIGHT_FACTS.bat.span} spans`);
});
