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

export type FlightModeOption = 'default' | 'alt' | 'turn' | 'pivot' | 'sideways';

export type CameraPreset = 'iso' | 'front' | 'side' | 'top';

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
  modes?: Array<{ id: FlightModeOption; labelUk: string }>;
  /** показувати повзунок зсуву фаз між парами крил */
  phaseControl?: boolean;
  summaryUk: string;
}

export interface FlightTechnique {
  id: string;
  indexLabel: string;
  section: 'vertebrates' | 'insects';
  tabLabelUk: string;
  titleUk: string;
  groupUk: string;
  specimens: SpecimenConfig[];
  strokeUk: string;
  wingUk: string;
  stabilizationUk: string;
  noteUk: string;
  phaseLabelsUk: {
    downstroke: string;
    reversal: string;
    upstroke: string;
  };
}

/** Схоже рішення в різних типів польоту */
export interface ConvergenceLink {
  id: string;
  labelUk: string;
  color: string;
  a: SpecimenId;
  b: SpecimenId;
  modeA?: FlightModeOption;
  modeB?: FlightModeOption;
  commonUk: string;
  differUk: string[];
}

/** Положення однієї пари крил; знаки описані на початку kinematics.ts. Кути в радіанах. */
export interface WingState {
  flap: number;
  sweep: number;
  pitch: number;
  camber: number;
  twist: number;
  bend: number;
  /** складання (0 — розправлене) */
  fold: number;
  /** запізнення кінчика відносно основи (пружне крило): хвиля вздовж розмаху */
  tipLag?: number;
}

export interface WingPose {
  phase: number;
  phaseKind: StrokePhaseKind;
  fore: WingState;
  hind: WingState;
  /** додатковий тангаж кисті відносно «руки» (+ супінація) */
  handPitch: number;
  /** прогин кисті окремо від «руки» (кажан, птахи) */
  handCamber: number;
  featherGap: number;
  elytraSpread: number;
  elytraLift: number;
  elytraAttack: number;
  elytraOsc: number;
  haltereAngle: number;
  bodyHeave: number;
  bodyPitch: number;
}
