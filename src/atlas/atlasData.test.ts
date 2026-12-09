import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FLIGHT_TECHNIQUES } from './atlasData';
import { computeSlowdownFactor, getWingPose } from './kinematics';
import { CONVERGENCE_LINKS } from './links';

test('atlas contains 15 flight types with unique IDs and valid specimens', () => {
  assert.equal(FLIGHT_TECHNIQUES.length, 15);
  const seenTechIds = new Set<string>();
  const seenSpecimenIds = new Set<string>();

  for (const tech of FLIGHT_TECHNIQUES) {
    assert.ok(!seenTechIds.has(tech.id), `Duplicate tech id: ${tech.id}`);
    seenTechIds.add(tech.id);
    assert.ok(tech.specimens.length >= 1);

    for (const spec of tech.specimens) {
      assert.ok(!seenSpecimenIds.has(spec.id), `Duplicate specimen id: ${spec.id}`);
      seenSpecimenIds.add(spec.id);
      assert.ok(spec.realHz > 0);
      assert.ok(spec.defaultVisualHz > 0);
      assert.ok(computeSlowdownFactor(spec.realHz, spec.defaultVisualHz) >= 1);
      assert.ok(spec.photoUrl.startsWith('./assets/species/'), `Missing photoUrl on ${spec.id}`);
      const assetPath = path.join(process.cwd(), 'public', spec.photoUrl.replace(/^\.\//, ''));
      assert.ok(fs.existsSync(assetPath), `Missing image asset file for ${spec.id}: ${assetPath}`);

      for (const phase of [0, 0.25, 0.5, 0.75, 0.99]) {
        const pose = getWingPose(spec.id, phase, 'default');
        assert.ok(Number.isFinite(pose.fore.flap));
        assert.ok(Number.isFinite(pose.hind.flap));
        assert.ok(Number.isFinite(pose.bodyHeave));
      }
    }
  }
});

test('similarity links join specimens of different flight types', () => {
  const typeOf = new Map(FLIGHT_TECHNIQUES.flatMap((t) => t.specimens.map((s) => [s.id, t.id] as const)));
  assert.equal(typeOf.size, 18);
  for (const link of CONVERGENCE_LINKS) {
    assert.ok(typeOf.get(link.a) && typeOf.get(link.b), link.id);
    assert.notEqual(typeOf.get(link.a), typeOf.get(link.b), `${link.id} joins one type with itself`);
  }
});
