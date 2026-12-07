import test from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT_TECHNIQUES } from './atlasData';
import {
  classifyStrokePhase,
  computeSlowdownFactor,
  formatSlowdownUk,
  getWingPose,
  wrapPhase,
} from './kinematics';

test('computeSlowdownFactor calculates realHz / visualHz ratio accurately', () => {
  assert.equal(computeSlowdownFactor(200, 0.8), 250);
  assert.ok(Math.abs(computeSlowdownFactor(820, 0.82) - 1000) < 1e-9);
  assert.equal(computeSlowdownFactor(1.8, 1.8), 1);
  assert.equal(formatSlowdownUk(250), '250×');
  assert.equal(formatSlowdownUk(1000), '1 000×');
  assert.equal(formatSlowdownUk(1), '1× (реальний час)');
});

test('wrapPhase and classifyStrokePhase cover full cycle cleanly', () => {
  assert.equal(wrapPhase(1.25), 0.25);
  assert.ok(Math.abs(wrapPhase(-0.25) - 0.75) < 1e-9);
  assert.equal(classifyStrokePhase(0.2), 'downstroke');
  assert.equal(classifyStrokePhase(0.5), 'reversal');
  assert.equal(classifyStrokePhase(0.75), 'upstroke');
  assert.equal(classifyStrokePhase(0.95), 'reversal');
});

test('hummingbird keeps elbow/wrist unbent, morphs wing profile, and produces ~75/25 lift split', () => {
  const down = getWingPose('hummingbird', 0.25);
  const up = getWingPose('hummingbird', 0.75);
  assert.equal(down.foreFold, 0);
  assert.equal(up.foreFold, 0);
  assert.ok(Math.abs(down.liftShare - 0.75) < 0.01);
  assert.ok(Math.abs(up.liftShare - 0.25) < 0.01);
  assert.ok(down.camber > up.camber);
  assert.ok(Math.abs(down.wingTwist - up.wingTwist) > 0.2);
  assert.ok(down.bodyPitch < -0.85, 'Hummingbird should hover with steeply upright torso');

  const hawk = getWingPose('hawkmoth', 0.25);
  assert.ok(hawk.camber > 0.3 && Math.abs(hawk.wingTwist) > 0.2 && Math.abs(hawk.spanBend) > 0.15);
});

test('bat flight modes differentiate low-speed supination vs high-speed negative handwing camber and flex joints', () => {
  const lowDown = getWingPose('bat', 0.25, 'default');
  const lowUp = getWingPose('bat', 0.75, 'default');
  const highUp = getWingPose('bat', 0.75, 'alt');
  assert.ok(lowUp.forePitch > highUp.forePitch);
  assert.ok(lowUp.camber > 0);
  assert.ok(highUp.camber < 0);
  assert.ok(lowUp.foreFold > 0.35 && lowUp.foreFold > lowDown.foreFold + 0.2);
  assert.ok(highUp.foreFold > 0.5);
});

test('birds flex wing joints on upstroke while locust keeps forewing forward of hindwing', () => {
  for (const id of ['passer', 'columba'] as const) {
    const down = getWingPose(id, 0.2);
    const up = getWingPose(id, 0.75);
    assert.ok(down.foreFold < 0.1, `${id} should extend on downstroke`);
    assert.ok(up.foreFold > 0.4, `${id} should visibly flex wrist/elbow on upstroke`);
  }

  for (let i = 0; i < 120; i++) {
    const loc = getWingPose('locust', i / 120);
    // Negative foreSweep keeps tegmina swept forward (+Z) ahead of positive hindSweep fan (-Z)
    assert.ok(loc.foreSweep < loc.hindSweep - 0.05, `Locust wing sweep collision risk at i=${i}`);
  }
});

test('dragonfly switches between counter-phase and in-phase acceleration', () => {
  const counter = getWingPose('dragonfly', 0.0, 'default');
  const inPhase = getWingPose('dragonfly', 0.0, 'alt');
  assert.ok(counter.foreFlap > 0 && counter.hindFlap < 0);
  assert.ok(inPhase.foreFlap > 0 && inPhase.hindFlap > 0);
});

test('beetle spreads glider elytra with ~1/5 passive oscillation while cetonia keeps elytra closed', () => {
  const beetle = getWingPose('beetle', 0.0);
  const ratio = Math.abs(beetle.elytraOsc / beetle.hindFlap);
  assert.ok(ratio > 0.15 && ratio < 0.25);
  assert.equal(beetle.elytraSpread, 1);
  assert.ok(beetle.elytraAttack > 0.2);

  const cetonia = getWingPose('cetonia', 0.0);
  assert.equal(cetonia.elytraOsc, 0);
  assert.equal(cetonia.elytraSpread, 0);
  assert.ok(cetonia.elytraLift < 0.05);
});

test('strepsiptera mirrors diptera and halteres trace 3D out-of-plane trajectories', () => {
  const fly = getWingPose('fly', 0.125);
  const strep = getWingPose('strepsiptera', 0.125);
  assert.ok(Math.abs(fly.foreFlap) > 0.05 && fly.hindFlap === 0);
  assert.ok(Math.abs(strep.hindFlap) > 0.05 && strep.foreFlap === 0);
  assert.ok(Math.abs(strep.haltereAngle) > 0);
  assert.ok(Math.abs(fly.haltereSweep) > 0.1 && Math.abs(fly.haltereTwist) > 0.1);
});

test('ptiliidae reaches claps above and below body along figure-8', () => {
  const topClap = getWingPose('ptiliidae', 0.0);
  const bottomClap = getWingPose('ptiliidae', 0.5);
  assert.ok(topClap.hindFlap > 1.0);
  assert.ok(bottomClap.hindFlap < -1.0);
});

test('all specimens and flight modes animate continuously with zero step teleports', () => {
  const keys: Array<keyof ReturnType<typeof getWingPose>> = [
    'foreFlap',
    'foreSweep',
    'forePitch',
    'foreFold',
    'featherGap',
    'camber',
    'wingTwist',
    'spanBend',
    'hindFlap',
    'hindSweep',
    'hindPitch',
    'hindFold',
    'elytraSpread',
    'elytraLift',
    'elytraAttack',
    'elytraOsc',
    'haltereAngle',
    'haltereSweep',
    'haltereTwist',
    'bodyHeave',
    'bodyPitch',
  ];

  const steps = 120;
  for (const tech of FLIGHT_TECHNIQUES) {
    for (const spec of tech.specimens) {
      const modes = spec.modeConfig ? (['default', 'alt'] as const) : (['default'] as const);
      for (const mode of modes) {
        for (let i = 0; i < steps; i++) {
          const p0 = i / steps;
          const p1 = (i + 1) / steps;
          const a = getWingPose(spec.id, p0, mode);
          const b = getWingPose(spec.id, p1, mode);
          for (const k of keys) {
            const diff = Math.abs((a[k] as number) - (b[k] as number));
            assert.ok(
              diff < 0.22,
              `Jump detected in ${spec.id} (${mode}) key=${k} between ${p0.toFixed(3)} and ${p1.toFixed(3)}: diff=${diff}`,
            );
          }
        }
      }
    }
  }
});
