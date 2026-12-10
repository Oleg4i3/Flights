import type { Organ } from './stability';

export const ORGAN_EN: Record<Organ, string> = {
  wing: 'the wing of one side',
  wings: 'both wings',
  tail: 'the tail',
  abdomen: 'the abdomen',
  legs: 'the legs',
  halteres: 'the halteres',
  antennae: 'the antennae',
  elytra: 'the elytra',
};

export const STABILIZERS_EN: Record<string, string> = {
  passer: 'The tail spreads like a fan, tilts and twists; the left and right wings fold differently.',
  columba: 'Fan tail (pitch and roll rudder), asymmetry of wing amplitude and folding.',
  hummingbird: 'The tail and asymmetry of wing amplitude and angle of attack.',
  hawkmoth: 'Antennae as gyroscopic sensors; abdomen bending, a fan of scales at its tip and wing asymmetry.',
  bat: 'The fingers change camber and folding of each wing separately; the tail membrane with the legs is a pitch rudder.',
  pterosaur: 'Reconstruction: asymmetry of the wings and pteroid. No direct observations.',
  dragonfly: 'Angle and amplitude of each wing separately; the head is a position reference, the abdomen a counterweight.',
  bee: 'Lowered abdomen and dangling hind legs: more drag and inertia against roll and pitch.',
  fly: 'Halteres are rotation sensors (two planes at an angle); they correct wing motion, together with legs and abdomen.',
  mosquito: 'Halteres as sensors; the long hind legs change the moment of inertia and drag.',
  strepsiptera: 'Front halteres as sensors; correction by the hind wings. The branched antennae are known as olfactory.',
  butterfly: 'The abdomen swings in antiphase to the wings and affects pitch; wing asymmetry. A role of the antennae in butterflies is not confirmed.',
  beetle: 'Extended legs, raised elytra and asymmetry of the hind wings.',
  cetonia: 'Asymmetry of the hind wings, legs.',
  locust: 'The abdomen and hind legs deflect like a rudder; the left and right wings work differently.',
  earwig: 'Wing asymmetry; a stabilizing role of the cerci is not claimed here.',
  thrips: 'Separate stabilization organs are not shown on the model (little data).',
  ptiliidae: 'The elytra damp pitch oscillations on every beat (inertial brakes).',
};

export const ROLE_GENERIC_EN: Record<Organ, string> = {
  wing: 'The wing that works harder: the difference in amplitude and angle of attack between left and right wing gives a moment against the deviation.',
  wings: 'Both wings change angle and amplitude together, which shifts the centre of pressure and damps pitch.',
  tail: 'The tail deflects, spreads and twists: it changes area and tilt and acts as a pitch and roll rudder.',
  abdomen: 'The abdomen deflects: it shifts the centre of mass and drag, so it creates a moment against the body deviation.',
  legs: 'The legs hang down or stick out: extra drag and moment of inertia slow the body rotation.',
  halteres: 'Halteres are rotation sensors: the Coriolis force deflects them as they vibrate, and the wing muscles receive a correction signal. They produce no force themselves.',
  antennae: 'Antennae are sensors of air motion and rotation (mechanoreceptors). Such a role has been shown for hawkmoths.',
  elytra: 'Elytra: a swinging inertial mass that damps pitch oscillations (shown for featherwing beetles, Farisenkov et al., 2022).',
};

export const ROLE_SPECIFIC_EN: Record<string, Partial<Record<Organ, string>>> = {
  bee: {
    abdomen: 'Lowered abdomen: shifts the centre of mass and increases drag, so it damps pitch and roll.',
    legs: 'Dangling legs: extra drag and moment of inertia against roll.',
  },
  hawkmoth: { tail: 'A tuft of scales at the tip of the abdomen (present only in some genera): probably an extra rudder; the function is not confirmed.' },
  fly: { halteres: 'Halteres are gyroscopes derived from the hind wings: they measure rotation and correct wing motion.' },
  mosquito: { legs: 'The long hind legs change the moment of inertia and drag.' },
  bat: { tail: 'Tail membrane with the legs: pitch control (in a wind-tunnel model it changes the moment); a braking role is not proven.' },
  ptiliidae: { elytra: 'The elytra swing through ~52° and halve body pitch oscillations (Farisenkov et al., 2022).' },
};

export const ROLE_MANEUVER_EN: Record<string, Partial<Record<Organ, string>>> = {
  'bat:turn': { wing: 'In a banked turn the outer wing is open and flaps wider while the inner one is pulled in: the difference in thrust tilts the body.' },
  'bat:pivot': {
    wing: 'The inner wing flaps closer to the body but with larger amplitude (Hipposideros measurements): it creates roll and the turn. Full folding of one wing is not confirmed.',
    tail: 'The tail membrane controls pitch, the body rears up. A braking role is not proven.',
  },
  'dragonfly:turn': {
    wing: 'The wings of the outer side flap wider, those of the inner side less; the difference in force turns the body. In a loaded-flight test dragonflies (Pantala flavescens) produced a force of up to ≈4.3 body weights; in ordinary turns ≈1.5.',
    abdomen: 'The abdomen deflects toward the turn: it shifts mass and helps the turn.',
  },
  'dragonfly:sideways': { wing: 'Roll and different work of the left and right wings give a lateral force.' },
};

export const HOVER_EN = 'Hovering: the stroke plane is nearly horizontal and the wing flips on the back stroke, so both half-strokes give lift.';
export const FORWARD_EN = 'Forward flight: the stroke plane is steeper and the back stroke is almost unloaded; the force splits into lift and thrust.';

export const MODE_INFO_EN: Record<string, string> = {
  'bat:turn': 'A gentle banked turn with a radius of about three wingspans; the inner wing flaps closer to the body.',
  'bat:pivot':
    'A sharp turn: radius ≈ 0.1 wingspan, speed drops sharply (Hipposideros armiger measurements, 51 cm). The inner wing has larger amplitude, the tail membrane controls pitch.',
  'dragonfly:turn': 'A 180° turn without losing speed: the model uses a nominal lateral load of 4.3 g: the measured limit of wing force in Pantala flavescens (≈1.5 body weights in ordinary turns).',
  'dragonfly:sideways': 'Sideways flight: roll and different work of the left and right wings. Hummingbirds and some flies can do it too.',
  'dragonfly:alt': 'Dragonfly hovering: the wings work in turn, the stroke plane is steeper.',
  'earwig:alt': 'On the ground: unfolding before take-off and folding after landing. In flight the fan stays open. It folds without muscles, on resilin joints; unfolding has to be active. In the model: a fan fold plus several accordion cross-folds tuck the wing under the elytra.',
};
