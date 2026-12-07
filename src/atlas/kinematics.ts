import type { FlightModeOption, StrokePhaseKind, WingPose } from './types';

const TWO_PI = Math.PI * 2;

export function wrapPhase(phase: number): number {
  const wrapped = phase % 1;
  return wrapped < 0 ? wrapped + 1 : wrapped;
}

export function computeSlowdownFactor(realHz: number, visualHz: number): number {
  if (!Number.isFinite(realHz) || !Number.isFinite(visualHz) || realHz <= 0 || visualHz <= 0) {
    return 1;
  }
  return realHz / visualHz;
}

export function formatSlowdownUk(factor: number): string {
  if (!Number.isFinite(factor) || factor <= 0) {
    return '1×';
  }
  if (Math.abs(factor - 1) < 0.05) {
    return '1× (реальний час)';
  }
  if (factor < 1) {
    return `${factor.toFixed(2).replace('.', ',')}× (пришвидшено)`;
  }
  if (factor < 10) {
    return `${factor.toFixed(1).replace('.', ',')}×`;
  }
  const rounded = Math.round(factor);
  return `${rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}×`;
}

export function classifyStrokePhase(phase: number): StrokePhaseKind {
  const p = wrapPhase(phase);
  // 0.00..0.44: working downstroke/forward stroke
  // 0.44..0.56 or 0.92..1.00: stroke reversal / rotation / vortex shedding
  // 0.56..0.92: return stroke / upstroke
  if (p < 0.44) return 'downstroke';
  if (p < 0.56 || p >= 0.92) return 'reversal';
  return 'upstroke';
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const smoothstep01 = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Smooth periodic blend: ~0 during downstroke/forward (sin > 0), ~1 during upstroke/back (sin < 0) */
const smoothUpBlend = (theta: number, sharpness = 4.2): number =>
  0.5 - 0.5 * Math.tanh(Math.sin(theta) * sharpness);

/** Smooth non-negative rectified sine (C-infinity everywhere) */
const smoothPos = (x: number, eps = 0.12): number =>
  Math.max(0, 0.5 * (Math.hypot(x, eps) + x - eps));

export function getWingPose(
  specimenId: string,
  rawPhase: number,
  mode: FlightModeOption = 'default',
): WingPose {
  const p = wrapPhase(rawPhase);
  const theta = p * TWO_PI;
  const phaseKind = classifyStrokePhase(p);

  const upBlend = smoothUpBlend(theta, 4.2);
  const upEnv = smoothPos(-Math.sin(theta), 0.12);
  const downEnv = smoothPos(Math.sin(theta), 0.12);

  // Base pose template
  const pose: WingPose = {
    phase: p,
    phaseKind,
    foreFlap: 0,
    foreSweep: 0,
    forePitch: 0,
    foreFold: 0,
    featherGap: 0,
    camber: 0.2,
    wingTwist: 0,
    spanBend: 0,
    hindFlap: 0,
    hindSweep: 0,
    hindPitch: 0,
    hindFold: 0,
    elytraSpread: 0,
    elytraLift: 0,
    elytraAttack: 0,
    elytraOsc: 0,
    haltereAngle: 0,
    haltereSweep: 0,
    haltereTwist: 0,
    bodyHeave: 0,
    bodyPitch: 0,
    liftShare: 0.5,
  };

  switch (specimenId) {
    case 'passer': {
      // Rounded-wing passerine: smooth downstroke, clear elbow/wrist tuck & feather louvres on upstroke
      const flap = Math.cos(theta); // +1 top -> -1 bottom -> +1 top
      pose.foreFlap = flap * 0.72;
      pose.foreSweep = Math.sin(theta) * 0.22;
      pose.forePitch = lerp(-0.18, 0.52, upBlend);
      pose.foreFold = Math.pow(upEnv, 0.95) * 0.78;
      pose.featherGap = Math.pow(upEnv, 0.95) * 0.85;
      pose.camber = lerp(0.45, 0.05, upBlend);
      pose.wingTwist = lerp(-0.18, 0.22, upBlend);
      pose.spanBend = Math.sin(theta) * 0.14;
      pose.bodyHeave = -flap * 0.06;
      pose.bodyPitch = -0.14 - Math.sin(theta) * 0.05;
      pose.liftShare = lerp(0.92, 0.08, upBlend);
      return pose;
    }

    case 'columba': {
      // Pointed-wing pigeon: visible carpal/elbow flex on upstroke while preserving partial outer lift
      const flap = Math.cos(theta);
      pose.foreFlap = flap * 0.75;
      pose.foreSweep = Math.sin(theta) * 0.26;
      pose.forePitch = lerp(-0.22, 0.28, upBlend);
      pose.foreFold = Math.pow(upEnv, 0.95) * 0.52;
      pose.featherGap = upEnv * 0.35;
      pose.camber = lerp(0.42, 0.18, upBlend);
      pose.wingTwist = lerp(-0.16, 0.14, upBlend);
      pose.spanBend = Math.sin(theta) * 0.12;
      pose.bodyHeave = -flap * 0.04;
      pose.bodyPitch = -0.09 - Math.sin(theta) * 0.03;
      pose.liftShare = lerp(0.72, 0.28, upBlend);
      return pose;
    }

    case 'hummingbird': {
      // Figure-8 horizontal stroke: rigid elbow/wrist, YET dynamic chordwise camber,
      // asymmetric wrist/tip washout twist (upstroke > downstroke), and elastic tip bend!
      const forwardFrac = 1 - smoothUpBlend(theta, 3.8);
      pose.foreSweep = Math.cos(theta) * 0.88;
      pose.foreFlap = Math.sin(theta * 2) * 0.26;
      pose.forePitch = Math.sin(theta) * 1.05;
      pose.foreFold = 0; // Never folds elbow/wrist
      pose.camber = lerp(0.18, 0.42, forwardFrac); // Stronger positive camber on down/forward stroke
      pose.wingTwist = Math.sin(theta) * 0.26 + upEnv * 0.16; // Abrupt washout twist increase on upstroke
      pose.spanBend = Math.sin(theta) * 0.18; // Elastic feather tip lag
      pose.bodyHeave = Math.sin(theta * 2) * 0.015;
      pose.bodyPitch = -1.06; // Nearly vertical upright hovering torso (~61 deg nose-up)
      pose.liftShare = lerp(0.25, 0.75, forwardFrac);
      return pose;
    }

    case 'hawkmoth': {
      // Macroglossum: high-frequency figure-8 with pronounced passive wing morphing:
      // spanwise bending, nose-down washout twist (~15 deg), and dynamic chordwise camber
      const forwardFrac = 1 - smoothUpBlend(theta, 3.8);
      pose.foreSweep = Math.cos(theta) * 0.82;
      pose.foreFlap = Math.sin(theta * 2) * 0.22;
      pose.forePitch = Math.sin(theta) * 0.95;
      pose.camber = lerp(0.24, 0.48, forwardFrac) * Math.abs(Math.sin(theta));
      pose.wingTwist = Math.sin(theta) * 0.34; // ~15-20 deg spanwise torsion lag
      pose.spanBend = Math.sin(theta) * 0.26 + Math.cos(theta * 2) * 0.06; // Inertial-elastic bend
      pose.hindFlap = pose.foreFlap;
      pose.hindSweep = pose.foreSweep;
      pose.hindPitch = pose.forePitch;
      pose.bodyHeave = Math.sin(theta * 2) * 0.014;
      pose.bodyPitch = -0.35;
      pose.liftShare = lerp(0.35, 0.65, forwardFrac);
      return pose;
    }

    case 'bat': {
      // Membrane over 4 digits (II-V), free thumb:
      // Clear continuous elbow/wrist flex & extension between downstroke dome and mode-dependent upstroke
      const flap = Math.cos(theta);
      const highSpeed = mode === 'alt';
      pose.foreFlap = flap * 0.68;
      pose.foreSweep = Math.sin(theta) * (highSpeed ? 0.24 : 0.42);
      if (!highSpeed) {
        // Low speed: LEV + inverted supinated wing on upstroke supporting weight + elbow/wrist tuck
        pose.forePitch = lerp(-0.24, 0.86, upBlend);
        pose.foreFold = 0.06 + upEnv * 0.42;
        pose.camber = lerp(0.68, 0.24, upBlend);
        pose.wingTwist = lerp(-0.18, 0.28, upBlend);
        pose.spanBend = Math.sin(theta) * 0.16;
        pose.liftShare = lerp(0.8, 0.32, upBlend);
      } else {
        // High speed: handwing negative lift & strong wrist/elbow fold on upstroke, armwing positive
        pose.forePitch = lerp(-0.26, 0.34, upBlend);
        pose.foreFold = 0.06 + upEnv * 0.62;
        pose.camber = lerp(0.62, -0.22, upBlend);
        pose.wingTwist = lerp(-0.14, -0.32, upBlend);
        pose.spanBend = Math.sin(theta) * 0.14;
        pose.liftShare = lerp(0.8, 0.42, upBlend);
      }
      pose.bodyHeave = -flap * 0.045;
      pose.bodyPitch = highSpeed ? -0.10 : -0.26;
      return pose;
    }

    case 'pterosaur': {
      // Giant membrane on 4th finger: broad slow strokes, smooth actinofibril-stiffened flex
      const flap = Math.cos(theta);
      pose.foreFlap = flap * 0.48;
      pose.foreSweep = Math.sin(theta) * 0.15;
      pose.forePitch = lerp(-0.14, 0.18, upBlend);
      pose.foreFold = upEnv * 0.12;
      pose.camber = lerp(0.34, 0.16, upBlend);
      pose.wingTwist = lerp(-0.08, 0.1, upBlend);
      pose.spanBend = Math.sin(theta) * 0.1;
      pose.bodyHeave = -flap * 0.035;
      pose.bodyPitch = -0.06;
      pose.liftShare = lerp(0.78, 0.22, upBlend);
      return pose;
    }

    case 'dragonfly': {
      // 4 independent wings: counter-phase (normal) or in-phase (acceleration)
      const inPhase = mode === 'alt';
      const hindTheta = inPhase ? theta : theta + Math.PI;
      pose.foreFlap = Math.cos(theta) * 0.56;
      pose.foreSweep = Math.sin(theta) * 0.24;
      pose.forePitch = Math.sin(theta) * 0.58;
      pose.hindFlap = Math.cos(hindTheta) * 0.58;
      pose.hindSweep = Math.sin(hindTheta) * 0.24;
      pose.hindPitch = Math.sin(hindTheta) * 0.58;
      pose.camber = 0.22 + downEnv * 0.15;
      pose.wingTwist = Math.sin(theta) * 0.16;
      pose.spanBend = Math.sin(theta) * 0.12;
      pose.bodyHeave = inPhase ? -Math.cos(theta) * 0.038 : -Math.cos(theta) * 0.01;
      pose.bodyPitch = inPhase ? -0.14 : -0.04;
      pose.liftShare = inPhase ? lerp(0.82, 0.18, upBlend) : 0.65;
      return pose;
    }

    case 'bee': {
      // Coupled fore + hind wings as single monoplane via hamuli
      const coupledFlap = Math.sin(theta * 2) * 0.24;
      const coupledSweep = Math.cos(theta) * 0.76;
      const coupledPitch = Math.sin(theta) * 0.78;
      pose.foreFlap = coupledFlap;
      pose.foreSweep = coupledSweep;
      pose.forePitch = coupledPitch;
      pose.hindFlap = coupledFlap;
      pose.hindSweep = coupledSweep;
      pose.hindPitch = coupledPitch;
      pose.camber = 0.2 + Math.abs(Math.sin(theta)) * 0.18;
      pose.wingTwist = Math.sin(theta) * 0.2;
      pose.spanBend = Math.sin(theta) * 0.14;
      pose.bodyHeave = Math.sin(theta * 2) * 0.015;
      pose.bodyPitch = -0.22;
      pose.liftShare = lerp(0.38, 0.62, 1 - upBlend);
      return pose;
    }

    case 'fly': {
      // High-amplitude figure-8 forewings + 3D elliptical/curved gyroscopic rear halteres
      pose.foreSweep = Math.cos(theta) * 0.8;
      pose.foreFlap = Math.sin(theta * 2) * 0.28;
      pose.forePitch = Math.sin(theta) * 0.92;
      pose.camber = 0.22 + Math.abs(Math.sin(theta)) * 0.16;
      pose.wingTwist = Math.sin(theta) * 0.22;
      pose.spanBend = Math.sin(theta) * 0.14;
      // 3D narrow elliptical / Lissajous gyroscopic haltere loop (counter-phase to wing)
      pose.haltereAngle = -Math.cos(theta) * 0.72;
      pose.haltereSweep = Math.sin(theta) * 0.22;
      pose.haltereTwist = Math.sin(theta * 2) * 0.28;
      pose.bodyHeave = Math.sin(theta * 2) * 0.012;
      pose.bodyPitch = -0.18;
      pose.liftShare = lerp(0.4, 0.6, 1 - upBlend);
      return pose;
    }

    case 'mosquito': {
      // >800 Hz small-amplitude stroke (~40 deg sweep), sharp smooth rotation at ends + 3D haltere ellipse
      pose.foreSweep = Math.cos(theta) * 0.34;
      pose.foreFlap = Math.sin(theta * 2) * 0.08;
      pose.forePitch = Math.tanh(Math.sin(theta) * 3.2) * 0.85;
      pose.wingTwist = Math.sin(theta) * 0.15;
      pose.haltereAngle = -Math.cos(theta) * 0.6;
      pose.haltereSweep = Math.sin(theta * 2) * 0.16;
      pose.haltereTwist = Math.sin(theta) * 0.35;
      pose.bodyHeave = Math.sin(theta * 2) * 0.006;
      pose.bodyPitch = -0.22;
      pose.liftShare = 0.55 + 0.2 * Math.pow(Math.cos(theta), 2);
      return pose;
    }

    case 'strepsiptera': {
      // Mirror inversion of Diptera: anterior pseudohalteres in 3D oscillation, large fan hindwings fly
      pose.haltereAngle = -Math.cos(theta) * 0.65;
      pose.haltereSweep = Math.sin(theta) * 0.24;
      pose.haltereTwist = Math.sin(theta * 2) * 0.24;
      pose.hindSweep = Math.cos(theta) * 0.72;
      pose.hindFlap = Math.sin(theta * 2) * 0.32;
      pose.hindPitch = Math.sin(theta) * 0.82;
      pose.camber = 0.28 * Math.abs(Math.sin(theta));
      pose.wingTwist = Math.sin(theta) * 0.22;
      pose.spanBend = Math.sin(theta) * 0.16;
      pose.bodyHeave = Math.sin(theta * 2) * 0.014;
      pose.bodyPitch = -0.16;
      pose.liftShare = lerp(0.36, 0.64, 1 - upBlend);
      return pose;
    }

    case 'butterfly': {
      // Low frequency 5-20 Hz, large broad wings, smooth clap-and-peel at top
      const flap = Math.cos(theta); // +1 at top clap (p=0)
      pose.foreFlap = 0.36 + flap * 0.92;
      pose.foreSweep = Math.sin(theta) * 0.2;
      pose.forePitch = lerp(-0.22, 0.42, upBlend);
      pose.hindFlap = pose.foreFlap * 0.96;
      pose.hindSweep = pose.foreSweep;
      pose.hindPitch = pose.forePitch;
      pose.camber = lerp(0.38, 0.08, upBlend);
      pose.wingTwist = lerp(-0.18, 0.24, upBlend);
      pose.spanBend = Math.sin(theta) * 0.24; // Flexible wing peel deformation!
      pose.bodyHeave = -flap * 0.095;
      pose.bodyPitch = -0.28 + flap * 0.14;
      pose.liftShare = lerp(0.75, 0.2, upBlend) + 0.2 * Math.pow(Math.max(0, flap), 4);
      return pose;
    }

    case 'beetle': {
      // Hard elytra spread wide & tilted as fixed/quasi-steady cambered glider wings (+~1/5 passive oscillation)
      const hindFlap = Math.cos(theta) * 0.72;
      pose.elytraSpread = 1.0; // Spread out laterally (~72 deg) like cambered glider wings
      pose.elytraLift = 0.44; // Dihedral lift above hindwings
      pose.elytraAttack = 0.28; // Nose-up positive glider incidence (~16 deg)
      pose.elytraOsc = Math.cos(theta) * 0.14; // Passive ~1/5 of hindwing amplitude (0.72)
      pose.hindFlap = hindFlap;
      pose.hindSweep = Math.sin(theta) * 0.38;
      pose.hindPitch = Math.sin(theta) * 0.65;
      pose.camber = 0.28;
      pose.wingTwist = Math.sin(theta) * 0.22;
      pose.spanBend = Math.sin(theta) * 0.18;
      pose.bodyHeave = -Math.cos(theta) * 0.03;
      pose.bodyPitch = -0.38;
      pose.liftShare = lerp(0.75, 0.25, upBlend);
      return pose;
    }

    case 'cetonia': {
      // Rose chafer: flies with CLOSED dorsal elytra, hindwings extend through lateral notches
      pose.elytraSpread = 0.0;
      pose.elytraLift = 0.02;
      pose.elytraAttack = 0.0;
      pose.elytraOsc = 0;
      pose.hindFlap = Math.cos(theta) * 0.68;
      pose.hindSweep = Math.sin(theta) * 0.42;
      pose.hindPitch = Math.sin(theta) * 0.68;
      pose.camber = 0.24;
      pose.wingTwist = Math.sin(theta) * 0.2;
      pose.spanBend = Math.sin(theta) * 0.16;
      pose.bodyHeave = -Math.cos(theta) * 0.025;
      pose.bodyPitch = -0.24;
      pose.liftShare = lerp(0.72, 0.28, upBlend);
      return pose;
    }

    case 'locust': {
      // Real Orthoptera kinematics: hindwing LEADS forewing (+0.42 rad) and fans rearward (-Z),
      // while forewing tegmina sweep gently forward (+Z) with strict non-collision clearance!
      const flap = Math.cos(theta);
      const hindTheta = theta + 0.42;
      const hindUpBlend = smoothUpBlend(hindTheta, 4.0);
      const hindUpEnv = smoothPos(-Math.sin(hindTheta), 0.12);
      pose.foreFlap = flap * 0.44;
      pose.foreSweep = -0.18 + Math.sin(theta) * 0.08;
      pose.forePitch = lerp(-0.16, 0.22, upBlend);
      pose.hindFlap = Math.cos(hindTheta) * 0.56;
      pose.hindSweep = 0.08 + Math.sin(hindTheta) * 0.08;
      pose.hindPitch = lerp(-0.18, 0.2, hindUpBlend);
      pose.hindFold = hindUpEnv * 0.26;
      pose.camber = lerp(0.76, 0.06, hindUpBlend); // Smooth umbrella camber on downstroke
      pose.wingTwist = lerp(-0.12, 0.14, upBlend);
      pose.spanBend = Math.sin(theta) * 0.1;
      pose.bodyHeave = -flap * 0.035;
      pose.bodyPitch = -0.12;
      pose.liftShare = lerp(0.78, 0.22, upBlend);
      return pose;
    }

    case 'earwig': {
      // Tiny tegmina; large semicircular hindwing fan demonstrates smooth C1 bistable folding in alt mode
      const foldDemo = mode === 'alt';
      if (foldDemo) {
        let foldCycle = 0;
        if (p < 0.22) {
          foldCycle = 1 - smoothstep01(p / 0.22);
        } else if (p > 0.78) {
          foldCycle = smoothstep01((p - 0.78) / 0.22);
        }
        const beatWindow =
          smoothstep01((p - 0.2) / 0.1) * smoothstep01((0.8 - p) / 0.1);
        const beatTheta = ((p - 0.22) / 0.56) * TWO_PI * 2;
        pose.elytraSpread = (1 - foldCycle) * 0.85;
        pose.elytraLift = 0.12 + (1 - foldCycle) * 0.42;
        pose.elytraAttack = (1 - foldCycle) * 0.18;
        pose.hindFold = foldCycle;
        pose.hindFlap = 0.04 + beatWindow * Math.sin(beatTheta) * 0.48;
        pose.hindPitch = beatWindow * Math.cos(beatTheta) * 0.35;
        pose.bodyPitch = -0.08;
        pose.liftShare = 0.05 + beatWindow * 0.65;
        return pose;
      }
      pose.elytraSpread = 0.85;
      pose.elytraLift = 0.52;
      pose.elytraAttack = 0.18;
      pose.elytraOsc = Math.cos(theta) * 0.08;
      pose.hindFlap = Math.cos(theta) * 0.65;
      pose.hindSweep = Math.sin(theta) * 0.32;
      pose.hindPitch = Math.sin(theta) * 0.55;
      pose.hindFold = 0;
      pose.bodyHeave = -Math.cos(theta) * 0.025;
      pose.bodyPitch = -0.18;
      pose.liftShare = lerp(0.72, 0.28, upBlend);
      return pose;
    }

    case 'thrips': {
      // Clap-and-fling with bristled wings (ptilopterygy)
      const flap = Math.cos(theta);
      pose.foreFlap = 0.42 + flap * 0.96; // Claps smoothly near top (p=0)
      pose.foreSweep = Math.sin(theta) * 0.25;
      pose.forePitch = lerp(-0.3, 0.45, upBlend);
      pose.hindFlap = pose.foreFlap * 0.92;
      pose.hindSweep = pose.foreSweep;
      pose.hindPitch = pose.forePitch;
      pose.bodyHeave = -flap * 0.04;
      pose.bodyPitch = -0.22;
      pose.liftShare = 0.45 + 0.45 * Math.pow(Math.max(0, flap), 3);
      return pose;
    }

    case 'ptiliidae': {
      // Nature 2022: figure-8 bristled hindwings with claps ABOVE (p~0) and BELOW (p~0.5) body
      pose.elytraSpread = 0.9;
      pose.elytraLift = 0.68;
      pose.elytraAttack = 0.22;
      pose.elytraOsc = Math.cos(theta * 2) * 0.1;
      pose.hindFlap = Math.cos(theta) * 1.18; // Dorsal (+1.18) and ventral (-1.18) claps
      pose.hindSweep = Math.sin(theta * 2) * 0.48; // Wide figure-8 loop
      pose.hindPitch = Math.sin(theta) * 0.95; // High angle of attack (~70-90 deg midstroke)
      pose.bodyHeave = -Math.cos(theta) * 0.035;
      pose.bodyPitch = -0.34;
      pose.liftShare = 0.6 + 0.25 * Math.pow(Math.cos(theta), 4);
      return pose;
    }

    default:
      return pose;
  }
}
