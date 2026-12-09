export interface LinkEn {
  label: string;
  common: string;
  differ: string[];
}

export const LINKS_EN: Record<string, LinkEn> = {
  hover: {
    label: 'Hovering with wing flip',
    common:
      'A nearly horizontal figure-eight, a wing flip on each half-stroke, lift in both directions and a leading-edge vortex. Both feed on nectar by hovering in front of a flower.',
    differ: [
      'Wing: bones and feathers with muscles inside, versus a chitin plate with scales driven only from the base.',
      'In the hummingbird the forward stroke gives ~75% of weight support; in insects the half-strokes are closer to equal.',
      'The leading-edge vortex is stronger and steadier in the hawkmoth.',
    ],
  },
  halteres: {
    label: 'Halteres as gyro sensors',
    common: 'One pair of wings is converted into club-shaped rotation sensors that vibrate in antiphase to the wings.',
    differ: [
      'In flies the halteres are former HIND wings, in strepsipterans former FRONT wings.',
      'Accordingly the front pair flies in the fly and the hind pair in the strepsipteran.',
    ],
  },
  bristles: {
    label: 'Bristled wings',
    common: 'Tiny size: instead of a solid membrane, a rod with a fringe of bristles, and the wings meet at the extremes.',
    differ: [
      'Thrips: four bristled wings, one clap at the top (clap-and-fling).',
      'Featherwing: one bristled pair, two claps per cycle and rowing by drag.',
      'The featherwing keeps elytra that damp body oscillations.',
    ],
  },
  clap: {
    label: 'Wing clap',
    common: 'The wings meet over the back, and as they separate air rushes into the gap between them, boosting force at the start of the downstroke.',
    differ: [
      'The sizes differ by tens of times, so the air behaves differently.',
      'Butterfly: broad flexible wings peel apart gradually and push a jet backward.',
      'Thrips: bristled wings that let some air through.',
    ],
  },
  upfold: {
    label: 'Folding on the upstroke',
    common: 'The forelimb shortens at the elbow and wrist on the upstroke to reduce drag and negative force.',
    differ: [
      'Pigeon: feathers slide over one another, the area changes without sagging.',
      'Bat: the membrane must stay taut, so the wing is pulled toward the body much more.',
      'The pair is shown at low speed.',
    ],
  },
  membrane: {
    label: 'Skin membrane',
    common: 'The lifting surface is a skin membrane on the forelimb, which arose independently in mammals and reptiles.',
    differ: [
      'Bat: four fingers control the shape of the dome.',
      'Pterosaur: one 4th finger and stiff fibres in the membrane (motion is reconstructed).',
    ],
  },
  asynchronous: {
    label: 'Fast beats with asynchronous muscles',
    common:
      'Over 150–200 beats per second: the muscles deform the thorax, and one nerve impulse is enough for several cycles. A fast wing flip at the end of each half-stroke.',
    differ: [
      'Stabilization: the fly has rotation sensors, the halteres; the bee relies on vision, antennae, abdomen and lowered legs.',
      'Wing: one pair in the fly, two pairs coupled by hooks in the bee.',
      'The stroke amplitude of the bee is noticeably smaller.',
    ],
  },
  coupling: {
    label: 'Two pairs coupled into one',
    common: 'The fore and hind wings are joined mechanically and work as one surface.',
    differ: [
      'Hawkmoth: a bristle-and-hook frenulum; bee: a row of hooks (hamuli).',
      'The hawkmoth beats three times or more slowly, with synchronous muscles.',
    ],
  },
  covers: {
    label: 'Wing folded under covers',
    common: 'The fore wings became rigid covers, and the thin hind pair folds under them several times over and alone provides the main force.',
    differ: [
      'Beetle: large elytra, open in flight and slightly affecting force and stability.',
      'Earwig: tiny tegmina; their role in stabilization is not shown. The fan folds far more compactly.',
    ],
  },
  phase: {
    label: 'Two pairs with a phase shift',
    common: 'The fore and hind wings do not beat simultaneously: the hind lead, and the hind pair works in the wake of the front pair.',
    differ: [
      'The dragonfly varies the shift from 0° to 180° and controls each wing separately.',
      'In the locust the shift is small and almost constant; the hind wings are much broader than the fore ones.',
      'They are not the only such insects, but the only ones in this atlas.',
    ],
  },
  fan: {
    label: 'Broad fan-shaped hind wing',
    common: 'The main lifting surface is a broad thin hind wing with veins radiating like a fan, which visibly deflects in flight.',
    differ: [
      'In the locust an “umbrella effect” is described: tension of the trailing edge itself creates the camber.',
      'In the strepsipteran such a mechanism has not been studied; the wings are very flexible.',
      'Front pair: working wings in the locust, halteres in the strepsipteran.',
    ],
  },
};
