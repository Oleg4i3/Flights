/**
 * Єдина система знаків для всіх крил (праве крило; ліве — дзеркально):
 *   flap   + кінчик вгору
 *   sweep  + кінчик уперед (до голови)
 *   pitch  + передня кромка вгору (супінація); 0 — хорда горизонтальна кромкою вперед;
 *            >90° — крило перевернуте (зворотний хід при зависанні)
 *   twist  + кінчик закручений передньою кромкою вгору
 *   camber + купол у бік анатомічної спинної сторони
 *   bend   + кінчик вигнутий у бік спинної сторони
 * Робочий напівхід (вниз / уперед) — фаза 0…0,5; зворотний — 0,5…1.
 */
import type { FlightModeOption, StrokePhaseKind, WingPose, WingState } from './types';

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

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
  if (!Number.isFinite(factor) || factor <= 0) return '1×';
  if (Math.abs(factor - 1) < 0.05) return '1× (реальний час)';
  if (factor < 1) return `${factor.toFixed(2).replace('.', ',')}× (пришвидшено)`;
  if (factor < 10) return `${factor.toFixed(1).replace('.', ',')}×`;
  return `${Math.round(factor).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}×`;
}

export function classifyStrokePhase(phase: number): StrokePhaseKind {
  const p = wrapPhase(phase);
  if (p < 0.06 || p >= 0.94 || (p >= 0.44 && p < 0.56)) return 'reversal';
  return p < 0.5 ? 'downstroke' : 'upstroke';
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const smoothstep01 = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** +1 на робочому напівході, −1 на зворотному, зі швидким перемиканням у крайніх точках */
const strokeSign = (theta: number, sharp = 2.5): number =>
  Math.tanh(Math.sin(theta) * sharp) / Math.tanh(sharp);

/** Гладка «увімкненість» зворотного напівходу (0 … ~0.9) */
const upEnvelope = (theta: number): number => {
  const x = -Math.sin(theta);
  return Math.max(0, 0.5 * (Math.hypot(x, 0.12) + x - 0.12));
};

/** Періодичний сплайн Катмулла–Рома по рівновіддалених вузлах */
function periodicSpline(keys: number[], p: number): number {
  const n = keys.length;
  const x = wrapPhase(p) * n;
  const i = Math.floor(x);
  const t = x - i;
  const k = (j: number) => keys[(i + j + n) % n];
  const [a, b, c, d] = [k(-1), k(0), k(1), k(2)];
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
}

const emptyWing = (): WingState => ({
  flap: 0,
  sweep: 0,
  pitch: 0,
  camber: 0,
  twist: 0,
  bend: 0,
  fold: 0,
});

interface FlapSpec {
  /** амплітуда та середнє положення взмаху */
  flap: number;
  flapMid?: number;
  /** нахил площини взмаху: зверху-ззаду → вниз-уперед */
  tilt: number;
  sweepMid?: number;
  /** тангаж на махові вниз (від'ємний = пронація) та вгору (додатний = супінація), градуси */
  pitchDown: number;
  pitchUp: number;
  camberDown: number;
  camberUp: number;
  twist: number;
  bend: number;
  fold?: number;
}

/** Машучий політ із поступальною швидкістю */
function flapping(theta: number, s: FlapSpec): WingState {
  const dir = strokeSign(theta);
  const down = (1 + dir) / 2;
  return {
    flap: (s.flapMid ?? 0) + s.flap * Math.cos(theta),
    sweep: (s.sweepMid ?? 0) - s.tilt * Math.cos(theta),
    pitch: lerp(s.pitchUp, s.pitchDown, down) * DEG,
    camber: lerp(s.camberUp, s.camberDown, down),
    twist: -s.twist * dir,
    bend: s.bend * Math.sin(theta),
    fold: (s.fold ?? 0) * upEnvelope(theta),
  };
}

interface HoverSpec {
  sweep: number;
  deviation: number;
  /** кути атаки посередині прямого й зворотного напівходів, градуси */
  aoaDown: number;
  aoaUp: number;
  camber: number;
  twistDown: number;
  twistUp: number;
  bend: number;
  sharp?: number;
}

/** Зависання: горизонтальна «вісімка», крило перевертається на зворотному ході */
function hovering(theta: number, s: HoverSpec): WingState {
  const dir = strokeSign(theta, s.sharp ?? 2.5);
  const down = (1 + dir) / 2;
  return {
    flap: s.deviation * Math.sin(theta * 2),
    sweep: -s.sweep * Math.cos(theta),
    pitch: lerp(180 - s.aoaUp, s.aoaDown, down) * DEG,
    camber: s.camber * dir,
    twist: -dir * lerp(s.twistUp, s.twistDown, down),
    bend: s.bend * Math.sin(theta),
    fold: 0,
  };
}

/** Двокрилі та віялокрильці в польоті вперед: площина взмаху крутіша, ніж при зависанні */
export const FORWARD_SPECS: Record<'fly' | 'mosquito' | 'strepsiptera', { wing: FlapSpec; bodyPitch: number }> = {
  fly: { wing: { flap: 0.75, tilt: 0.65, pitchDown: 8, pitchUp: 78, camberDown: 0.2, camberUp: 0, twist: 0.2, bend: 0.1 }, bodyPitch: 0.1 },
  mosquito: { wing: { flap: 0.26, tilt: 0.24, pitchDown: -5, pitchUp: 78, camberDown: 0.1, camberUp: 0, twist: 0.12, bend: 0.05 }, bodyPitch: 0.1 },
  strepsiptera: { wing: { flap: 0.75, tilt: 0.65, pitchDown: 8, pitchUp: 78, camberDown: 0.22, camberUp: 0, twist: 0.2, bend: 0.12 }, bodyPitch: 0.1 },
};

/** Поступальна швидкість у модельних одиницях за один цикл (для оцінки сил) */
export function airspeed(specimenId: string, mode: FlightModeOption = 'default'): number {
  const slow = mode === 'alt';
  switch (specimenId) {
    case 'passer':
      return slow ? 2 : 5;
    case 'columba':
      return slow ? 2 : 6;
    case 'bat':
      return slow ? 5 : 2;
    case 'pterosaur':
      return 5;
    case 'dragonfly':
      return mode === 'alt' || mode === 'sideways' ? 0 : 1.5;
    case 'hummingbird':
      return slow ? 1.2 : 0;
    case 'hawkmoth':
    case 'bee':
      return slow ? 1.5 : 0;
    case 'locust':
      return 1.6;
    case 'butterfly':
      return 1.5;
    case 'beetle':
    case 'cetonia':
      return 2.5;
    case 'earwig':
      return 1.5;
    case 'fly':
    case 'strepsiptera':
      return slow ? 1.5 : 0;
    case 'mosquito':
      return slow ? 0.6 : 0;
    default:
      return 0; // зависання та мікрокомахи
  }
}

export const DEFAULT_HIND_LEAD_DEG = 90;

export interface PoseOptions {
  /** випередження задніх крил бабки відносно передніх, градуси фази */
  hindLeadDeg?: number;
}

/** Тангаж машучих задано відносно горизонту, тому нахил корпуса тут компенсується */
const LEVEL_PITCH = ['passer', 'columba', 'bat', 'pterosaur', 'dragonfly', 'butterfly', 'thrips', 'beetle', 'cetonia', 'locust', 'earwig'];

/** види, у яких другий режим — політ уперед замість зависання */
const FORWARD_IN_ALT = ['hummingbird', 'hawkmoth', 'bee', 'fly', 'mosquito', 'strepsiptera'];

export function getWingPose(
  specimenId: string,
  rawPhase: number,
  mode: FlightModeOption = 'default',
  options: PoseOptions = {},
): WingPose {
  const pose = bodyRelativePose(specimenId, rawPhase, mode, options);
  const forward = mode === 'alt' && FORWARD_IN_ALT.includes(specimenId);
  if (forward || (LEVEL_PITCH.includes(specimenId) && !(specimenId === 'earwig' && mode === 'alt'))) {
    pose.fore.pitch += pose.bodyPitch;
    pose.hind.pitch += pose.bodyPitch;
  }
  return pose;
}

function bodyRelativePose(
  specimenId: string,
  rawPhase: number,
  mode: FlightModeOption = 'default',
  options: PoseOptions = {},
): WingPose {
  const p = wrapPhase(rawPhase);
  const theta = p * TWO_PI;
  const dir = strokeSign(theta);
  const alt = mode === 'alt';

  const pose: WingPose = {
    phase: p,
    phaseKind: classifyStrokePhase(p),
    fore: emptyWing(),
    hind: emptyWing(),
    handPitch: 0,
    handCamber: 0,
    featherGap: 0,
    elytraSpread: 0,
    elytraLift: 0,
    elytraAttack: 0,
    elytraOsc: 0,
    haltereAngle: 0,
    bodyHeave: 0,
    bodyPitch: 0,
  };

  switch (specimenId) {
    case 'passer': {
      // Округле крило: на махові вгору лікоть і зап'ясток складаються (flexed-wing upstroke)
      const slow = alt;
      pose.fore = flapping(theta, {
        flap: slow ? 0.95 : 0.7,
        tilt: slow ? 0.45 : 0.22,
        pitchDown: slow ? -6 : -5,
        pitchUp: slow ? 45 : 16,
        camberDown: 0.45,
        camberUp: 0.1,
        twist: 0.2,
        bend: 0.14,
        fold: slow ? 1.0 : 0.9,
      });
      pose.handCamber = pose.fore.camber;
      pose.featherGap = upEnvelope(theta) * (slow ? 0.9 : 0.5);
      pose.bodyHeave = -Math.cos(theta) * 0.05;
      pose.bodyPitch = slow ? -0.45 : -0.12;
      return pose;
    }

    case 'columba': {
      // Гостре крило: на малій швидкості — розворот кінчика (tip-reversal upstroke)
      const slow = alt;
      const env = upEnvelope(theta);
      pose.fore = flapping(theta, {
        flap: slow ? 0.9 : 0.68,
        tilt: slow ? 0.5 : 0.2,
        pitchDown: slow ? -5 : -10,
        pitchUp: slow ? 30 : 18,
        camberDown: 0.42,
        camberUp: 0.14,
        twist: 0.18,
        bend: 0.12,
        fold: slow ? 0.75 : 0.45,
      });
      pose.handPitch = slow ? env * 75 * DEG : env * 8 * DEG;
      pose.handCamber = slow ? pose.fore.camber - env * 0.5 : pose.fore.camber;
      pose.featherGap = env * (slow ? 0.6 : 0.2);
      pose.bodyHeave = -Math.cos(theta) * 0.04;
      pose.bodyPitch = slow ? -0.5 : -0.09;
      return pose;
    }

    case 'hummingbird': {
      if (alt) {
        // політ уперед: площина взмаху крутіша, зворотний хід майже розвантажений
        pose.fore = flapping(theta, { flap: 0.85, tilt: 0.4, pitchDown: 16, pitchUp: 102, camberDown: 0.3, camberUp: 0, twist: 0.2, bend: 0.14 });
        pose.bodyPitch = -0.3;
        return pose;
      }
      pose.fore = hovering(theta, {
        sweep: 1.0,
        deviation: 0.16,
        aoaDown: 42,
        aoaUp: 7,
        camber: 0.32,
        twistDown: 0.14,
        twistUp: 0.26,
        bend: 0.16,
      });
      pose.bodyHeave = Math.sin(theta * 2) * 0.015;
      pose.bodyPitch = -1.06;
      return pose;
    }

    case 'hawkmoth': {
      if (alt) {
        pose.fore = flapping(theta, { flap: 0.8, tilt: 0.5, pitchDown: 0, pitchUp: 78, camberDown: 0.34, camberUp: 0, twist: 0.22, bend: 0.18 });
        pose.hind = { ...pose.fore };
        pose.bodyPitch = -0.05;
        return pose;
      }
      pose.fore = hovering(theta, {
        sweep: 0.95,
        deviation: 0.18,
        aoaDown: 42,
        aoaUp: 34,
        camber: 0.4,
        twistDown: 0.26,
        twistUp: 0.3,
        bend: 0.24,
      });
      pose.hind = { ...pose.fore };
      pose.bodyHeave = Math.sin(theta * 2) * 0.014;
      pose.bodyPitch = -0.35;
      return pose;
    }

    case 'bee':
    case 'fly':
    case 'strepsiptera': {
      if (specimenId === 'bee' && alt) {
        pose.fore = flapping(theta, { flap: 0.65, tilt: 0.55, pitchDown: 8, pitchUp: 66, camberDown: 0.22, camberUp: 0, twist: 0.2, bend: 0.1 });
        pose.hind = { ...pose.fore };
        pose.bodyPitch = 0.06;
        return pose;
      }
      const forward = alt && specimenId !== 'bee' ? FORWARD_SPECS[specimenId] : null;
      const wing = forward ? flapping(theta, forward.wing) : hovering(theta, {
        sweep: specimenId === 'bee' ? 0.8 : 1.05,
        deviation: 0.16,
        aoaDown: 45,
        aoaUp: 40,
        camber: 0.24,
        twistDown: 0.18,
        twistUp: 0.2,
        bend: 0.12,
      });
      if (specimenId === 'strepsiptera') pose.hind = wing;
      else pose.fore = wing;
      if (specimenId === 'bee') pose.hind = { ...wing };
      // Дзижчальця: плоский мах великої амплітуди у протифазі; коріолісові відхилення невидимі оком
      else pose.haltereAngle = Math.cos(theta) * 1.2;
      pose.bodyHeave = Math.sin(theta * 2) * 0.013;
      pose.bodyPitch = forward ? forward.bodyPitch : -0.2;
      return pose;
    }

    case 'mosquito': {
      if (alt) {
        pose.fore = flapping(theta, FORWARD_SPECS.mosquito.wing);
        pose.haltereAngle = Math.cos(theta) * 1.0;
        pose.bodyPitch = FORWARD_SPECS.mosquito.bodyPitch;
        return pose;
      }
      pose.fore = hovering(theta, {
        sweep: 20 * DEG, // повна амплітуда ≈ 40°
        deviation: 0.05,
        aoaDown: 45,
        aoaUp: 42,
        camber: 0.1,
        twistDown: 0.12,
        twistUp: 0.12,
        bend: 0.05,
        sharp: 3.5,
      });
      pose.haltereAngle = Math.cos(theta) * 1.0;
      pose.bodyHeave = Math.sin(theta * 2) * 0.006;
      pose.bodyPitch = -0.22;
      return pose;
    }

    case 'bat': {
      // Відмінність від птаха: мах вниз і далеко вперед повністю розправленим крилом,
      // мах вгору — крило підтягнуте до тіла (лікоть, зап'ясток, пальці складені) вгору-назад.
      const fast = alt;
      const env = upEnvelope(theta);
      pose.fore = flapping(theta, {
        flap: fast ? 0.7 : 0.92,
        tilt: fast ? 0.3 : 0.72,
        sweepMid: fast ? 0.06 : 0.14,
        pitchDown: fast ? -10 : -4,
        pitchUp: fast ? 18 : 48,
        camberDown: 0.75,
        camberUp: fast ? 0.3 : 0.12,
        twist: fast ? 0.14 : 0.22,
        bend: 0.16,
        fold: fast ? 0.78 : 0.95,
      });
      // Мала швидкість: у кінці маху вгору кисть перевертається й «клацає» назад-угору.
      // Крейсер: кисть пронована з від'ємним прогином, «рука» зберігає додатний.
      const flick = Math.pow(Math.max(0, -Math.sin(theta - 0.6)), 2);
      pose.handPitch = fast ? -env * 22 * DEG : (env * 25 + flick * 50) * DEG;
      pose.handCamber = lerp(fast ? -0.45 : -0.25, 0.75, (1 + dir) / 2);
      pose.bodyHeave = -Math.cos(theta) * 0.065;
      pose.bodyPitch = fast ? -0.1 : -0.38;
      return pose;
    }

    case 'pterosaur': {
      const base = flapping(theta, {
        flap: 0.48,
        tilt: 0.14,
        pitchDown: -9,
        pitchUp: 14,
        camberDown: 0.34,
        camberUp: 0.18,
        twist: 0.12,
        bend: 0.1,
        fold: 0.1,
      });
      // Пружна мембрана змінює форму пасивно, за навантаженням: надувається на ході вниз,
      // слабшає й трохи провисає назад на ході вгору. Реакція запізнюється за рухом кістки.
      const load = Math.sin(theta - 0.3);
      base.camber = 0.12 + 0.5 * Math.max(0, load) - 0.1 * Math.max(0, -load);
      base.bend = 0.12 * load; // кістка відгинається вгору під навантаженням
      base.tipLag = 0.2 * Math.sin(theta - 0.9); // кінчик запізнюється ще більше
      base.twist = -0.1 * load; // закрутка кінчика вниз під навантаженням
      pose.fore = base;
      pose.bodyHeave = -Math.cos(theta) * 0.035;
      pose.bodyPitch = -0.08;
      return pose;
    }

    case 'dragonfly': {
      // Похила площина взмаху (~60°): вниз-уперед із кутом атаки, вгору-назад майже ребром
      const lead = (options.hindLeadDeg ?? DEFAULT_HIND_LEAD_DEG) * DEG;
      const still = mode === 'alt' || mode === 'sideways';
      const spec: FlapSpec = {
        flap: 0.55,
        // зависання: площина крутіше похилена, вагу тримає переважно хід униз
        tilt: still ? 0.42 : 0.32,
        pitchDown: still ? 20 : -8,
        pitchUp: still ? 102 : 78,
        camberDown: 0.3,
        camberUp: -0.05,
        twist: 0.16,
        bend: 0.12,
      };
      pose.fore = flapping(theta, spec);
      pose.hind = flapping(theta + lead, spec);
      pose.bodyHeave = -(Math.cos(theta) + Math.cos(theta + lead)) * 0.018;
      pose.bodyPitch = -0.06;
      return pose;
    }

    case 'butterfly': {
      // Хлопок угорі: крила стуляються спинними боками, утворюють «чашу» й викидають повітря назад
      const clap = Math.pow(Math.max(0, Math.cos(theta)), 6);
      pose.fore = flapping(theta, {
        flap: 1.18,
        flapMid: 0.46,
        tilt: 0.16,
        pitchDown: -16,
        pitchUp: 48,
        camberDown: 0.4,
        camberUp: -0.45,
        twist: 0.2,
        bend: 0.24,
      });
      pose.fore.camber -= clap * 0.55;
      pose.hind = { ...pose.fore, flap: pose.fore.flap * 0.98 };
      pose.bodyHeave = -Math.cos(theta) * 0.095;
      pose.bodyPitch = -0.34 - Math.sin(theta) * 0.22;
      return pose;
    }

    case 'thrips': {
      // Clap-and-fling: спершу розходяться передні кромки, задні ще притиснуті
      pose.fore = flapping(theta, {
        flap: 1.12,
        flapMid: 0.52,
        tilt: 0.28,
        pitchDown: -22,
        pitchUp: 70,
        camberDown: 0.1,
        camberUp: -0.1,
        twist: 0.2,
        bend: 0.16,
      });
      pose.hind = { ...pose.fore, flap: pose.fore.flap * 0.98 };
      pose.bodyHeave = -Math.cos(theta) * 0.04;
      pose.bodyPitch = -0.2;
      return pose;
    }

    case 'ptiliidae': {
      // Farisenkov et al. 2022: корпус вертикальний, хлопки за спиною та перед черевом,
      // у кожному напівході — гребок плашмя вниз і повернення ребром угору
      pose.hind = {
        flap: -0.25 + 0.65 * Math.cos(theta * 2) + 0.16 * Math.sin(theta * 2),
        sweep: -1.7 * Math.cos(theta),
        pitch: periodicSpline([90, 2, 45, 70, 90, 178, 135, 110], p) * DEG,
        camber: 0,
        twist: 0,
        bend: 0.1 * Math.sin(theta),
        fold: 0,
      };
      // Надкрила: розмах ≈ 52°, закриваються на початку гребка, гасять тангаж тіла
      pose.elytraSpread = 0.55;
      pose.elytraLift = 0.65;
      pose.elytraAttack = 0.15;
      pose.elytraOsc = Math.cos(theta) * 26 * DEG;
      pose.bodyHeave = Math.sin(theta * 2) * 0.02;
      pose.bodyPitch = -1.0 - Math.sin(theta) * 0.1;
      return pose;
    }

    case 'beetle':
    case 'cetonia': {
      pose.hind = flapping(theta, {
        flap: 0.72,
        tilt: 0.38,
        pitchDown: -12,
        pitchUp: 55,
        camberDown: 0.3,
        camberUp: -0.05,
        twist: 0.22,
        bend: 0.18,
      });
      const open = specimenId === 'beetle';
      pose.elytraSpread = open ? 1 : 0;
      pose.elytraLift = open ? 0.44 : 0.02;
      pose.elytraAttack = open ? 0.28 : 0;
      pose.elytraOsc = open ? Math.cos(theta) * 0.14 : 0;
      pose.bodyHeave = -Math.cos(theta) * 0.028;
      pose.bodyPitch = open ? -0.38 : -0.24;
      return pose;
    }

    case 'locust': {
      pose.fore = flapping(theta, {
        flap: 0.44,
        tilt: 0.1,
        sweepMid: 0.18,
        pitchDown: -12,
        pitchUp: 22,
        camberDown: 0.2,
        camberUp: 0.08,
        twist: 0.14,
        bend: 0.1,
      });
      // задні крила випереджають передні
      pose.hind = flapping(theta + 0.42, {
        flap: 0.56,
        tilt: 0.1,
        sweepMid: -0.1,
        pitchDown: -11,
        pitchUp: 24,
        camberDown: 0.76,
        camberUp: 0.06,
        twist: 0.14,
        bend: 0.1,
        fold: 0.28,
      });
      pose.bodyHeave = -Math.cos(theta) * 0.035;
      pose.bodyPitch = -0.12;
      return pose;
    }

    case 'earwig': {
      if (alt) {
        let foldCycle = 0;
        if (p < 0.22) foldCycle = 1 - smoothstep01(p / 0.22);
        else if (p > 0.78) foldCycle = smoothstep01((p - 0.78) / 0.22);
        const beatWindow = smoothstep01((p - 0.2) / 0.1) * smoothstep01((0.8 - p) / 0.1);
        const beat = ((p - 0.22) / 0.56) * TWO_PI * 2;
        pose.elytraSpread = (1 - foldCycle) * 0.85;
        pose.elytraLift = 0.12 + (1 - foldCycle) * 0.42;
        pose.elytraAttack = (1 - foldCycle) * 0.18;
        pose.hind.fold = foldCycle;
        // складене віяло вкладається назад під надкрильця
        pose.hind.sweep = -foldCycle * 1.45;
        pose.hind.flap = 0.04 + beatWindow * Math.cos(beat) * 0.48;
        pose.hind.pitch = -beatWindow * Math.sin(beat) * 0.35;
        pose.bodyPitch = -0.08;
        return pose;
      }
      pose.hind = flapping(theta, {
        flap: 0.65,
        tilt: 0.3,
        pitchDown: -12,
        pitchUp: 48,
        camberDown: 0.3,
        camberUp: 0,
        twist: 0.18,
        bend: 0.14,
      });
      pose.elytraSpread = 0.85;
      pose.elytraLift = 0.52;
      pose.elytraAttack = 0.18;
      pose.elytraOsc = Math.cos(theta) * 0.08;
      pose.bodyHeave = -Math.cos(theta) * 0.025;
      pose.bodyPitch = -0.18;
      return pose;
    }

    default:
      return pose;
  }
}
