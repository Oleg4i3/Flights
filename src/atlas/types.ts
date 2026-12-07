export type SpecimenId =
  | 'passer'
  | 'columba'
  | 'hummingbird'
  | 'hawkmoth'
  | 'bat'
  | 'pterosaur'
  | 'dragonfly'
  | 'bee'
  | 'fly'
  | 'mosquito'
  | 'strepsiptera'
  | 'butterfly'
  | 'beetle'
  | 'cetonia'
  | 'locust'
  | 'earwig'
  | 'thrips'
  | 'ptiliidae';

export type StrokePhaseKind = 'downstroke' | 'reversal' | 'upstroke';

export type FlightModeOption = 'default' | 'alt';

export type CameraPreset = 'iso' | 'front' | 'side' | 'top';

export interface SpecimenModeConfig {
  defaultLabel: string;
  altLabel: string;
}

export interface SpecimenConfig {
  id: SpecimenId;
  nameUk: string;
  latinName: string;
  taxonomyUk: string;
  realHz: number;
  realHzRangeLabel: string;
  defaultVisualHz: number;
  maxVisualHz: number;
  wingCountLabelUk: string;
  bodyScale: number;
  photoUrl: string;
  modeConfig?: SpecimenModeConfig;
  summaryUk: string;
}

export interface FlightTechnique {
  id: string;
  indexLabel: string;
  tabLabelUk: string;
  titleUk: string;
  subtitleUk: string;
  convergentGroupUk: string;
  specimens: SpecimenConfig[];
  constructionUk: string;
  aerodynamicsUk: string;
  parallelEvolutionUk: string;
  phaseLabelsUk: {
    downstroke: string;
    reversal: string;
    upstroke: string;
  };
}

export interface WingPose {
  phase: number;
  phaseKind: StrokePhaseKind;
  /** Primary wing vertical flap angle in radians (+up, -down) */
  foreFlap: number;
  /** Primary wing horizontal sweep angle in radians (+forward, -backward) */
  foreSweep: number;
  /** Primary wing pitch/pronation-supination twist in radians */
  forePitch: number;
  /** Elbow/wrist folding on return stroke (0 = extended, 1 = folded) */
  foreFold: number;
  /** Feather louvre opening factor (0 = closed airfoil, 1 = open slots) */
  featherGap: number;
  /** Passive wing camber deflection (-negative, +positive downward dome) */
  camber: number;
  /** Spanwise washout / torsional twist from wing root to tip in radians */
  wingTwist: number;
  /** Elastic spanwise bending opposite to stroke direction */
  spanBend: number;
  /** Secondary wing (hindwing) vertical flap angle in radians */
  hindFlap: number;
  /** Secondary wing sweep angle in radians */
  hindSweep: number;
  /** Secondary wing pitch angle in radians */
  hindPitch: number;
  /** Secondary wing fold/collapse factor (0 = open, 1 = folded) */
  hindFold: number;
  /** Passive elytra/tegmina glider spread factor (0 = closed, 1 = spread outward as glider wings) */
  elytraSpread: number;
  /** Passive elytra/tegmina elevation angle in radians */
  elytraLift: number;
  /** Passive elytra glider nose-up incidence angle in radians */
  elytraAttack: number;
  /** Passive elytra small oscillation amplitude in radians */
  elytraOsc: number;
  /** Haltere / pseudohaltere primary stroke-plane oscillation angle in radians */
  haltereAngle: number;
  /** Haltere out-of-plane elliptical / curved gyroscopic sweep angle in radians */
  haltereSweep: number;
  /** Haltere rotational base twist in radians */
  haltereTwist: number;
  /** Body vertical heave offset */
  bodyHeave: number;
  /** Body pitch angle in radians */
  bodyPitch: number;
  /** Normalized lift/force indicator for telemetry display (0..1) */
  liftShare: number;
}
