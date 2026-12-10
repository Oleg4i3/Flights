/**
 * Масштаб і рух відносно землі. Розміри та швидкості — орієнтовні типові значення,
 * не вимірювання конкретних особин. Відстані тут — у розмахах крил, час — у помахах.
 */
import { L, dec } from '../i18n';
import { neutralControl, type Control } from './stability';
import type { FlightModeOption, SpecimenId } from './types';

export interface FlightFacts {
  /** розмах крил, м */
  span: number;
  /** швидкість відносно землі, м/с (0 — зависання) */
  speed: number;
  /** швидкість у другому режимі */
  altSpeed?: number;
}

export const FLIGHT_FACTS: Record<SpecimenId, FlightFacts> = {
  passer: { span: 0.24, speed: 10, altSpeed: 3 },
  columba: { span: 0.67, speed: 14, altSpeed: 4 },
  hummingbird: { span: 0.11, speed: 0, altSpeed: 9 },
  bat: { span: 0.27, speed: 2, altSpeed: 6 },
  pterosaur: { span: 6, speed: 11 },
  dragonfly: { span: 0.1, speed: 5, altSpeed: 0 },
  locust: { span: 0.11, speed: 4 },
  beetle: { span: 0.06, speed: 2.5 },
  cetonia: { span: 0.045, speed: 3 },
  earwig: { span: 0.022, speed: 1 },
  bee: { span: 0.022, speed: 0, altSpeed: 6 },
  fly: { span: 0.015, speed: 0, altSpeed: 2 },
  mosquito: { span: 0.009, speed: 0, altSpeed: 0.8 },
  strepsiptera: { span: 0.007, speed: 0, altSpeed: 0.5 },
  butterfly: { span: 0.065, speed: 2.5 },
  hawkmoth: { span: 0.044, speed: 0, altSpeed: 5 },
  thrips: { span: 0.002, speed: 0.3 },
  ptiliidae: { span: 0.001, speed: 0.057 },
};

export const G = 9.81;
/** умовне пікове перевантаження в повороті моделі: виміряна межа сили крил Pantala flavescens ≈ 4,3 ваги тіла (JEB 2020) */
export const DRAGONFLY_TURN_G = 4.3;

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export interface Motion {
  /** швидкість у світі, м/с */
  vx: number;
  vz: number;
  /** керування тілом у маневрі; null — прямий політ або зависання */
  control: Control | null;
  /** курс, рад (+ ніс до боку +x) */
  heading: number;
  noteUk: string;
}

/** Тривалість повторюваного маневру в помахах */
export const MANEUVER_BEATS: Partial<Record<FlightModeOption, number>> = { turn: 28, pivot: 12, sideways: 16 };

/** курс у повторюваному розвороті на 180°: кожен цикл — ще пів-оберта */
function uTurn(beats: number, period: number, start: number, length: number) {
  const n = Math.floor(beats / period);
  const s = smooth((beats - n * period - start) / length);
  return { heading: Math.PI * (n + s), progress: s, load: Math.sin(Math.PI * s) };
}

export function getMotion(id: SpecimenId, mode: FlightModeOption, beats: number, realHz: number): Motion {
  const facts = FLIGHT_FACTS[id];

  if (id === 'dragonfly' && mode === 'turn') {
    // поворот на 180° без втрати швидкості: a = v·ω, тривалість визначається перевантаженням
    const v = facts.speed;
    const peak = DRAGONFLY_TURN_G * G;
    const length = ((1.5 * Math.PI * v) / peak) * realHz; // smoothstep: пікова ω = 1,5·π/T
    const period = MANEUVER_BEATS.turn!;
    const n = Math.floor(beats / period);
    const x = (beats - n * period - 4) / length;
    const s = smooth(x);
    const heading = Math.PI * (n + s);
    const omega = x > 0 && x < 1 ? ((6 * x * (1 - x) * Math.PI) / length) * realHz : 0;
    const accel = v * omega;
    const bank = Math.atan(accel / G);
    const c = neutralControl();
    const k = accel / peak;
    c.yaw = heading;
    c.roll = -bank; // крен у бік повороту
    c.left.amp = 1 + 0.2 * k;
    c.right.amp = 1 - 0.15 * k;
    c.left.pitch = -0.2 * k;
    c.abdomenPitch = 0.25 * k;
    c.abdomenYaw = 0.3 * k;
    c.correcting = k;
    return {
      vx: v * Math.sin(heading),
      vz: v * Math.cos(heading),
      heading,
      control: c,
      noteUk: `${L('Крутий поворот: бічне перевантаження', 'Sharp turn: lateral load')} ${dec((accel / G).toFixed(1))} g, ${L('крен', 'bank')} ${Math.round((bank * 180) / Math.PI)}°`,
    };
  }

  if (id === 'dragonfly' && mode === 'sideways') {
    const period = MANEUVER_BEATS.sideways!;
    const x = Math.sin((beats / period) * Math.PI * 2);
    const dir = Math.sign(x) * smooth(Math.abs(x) * 2);
    const c = neutralControl();
    c.roll = -0.4 * dir;
    c.left.amp = 1 + 0.2 * dir;
    c.right.amp = 1 - 0.2 * dir;
    c.left.pitch = -0.15 * dir;
    c.right.pitch = 0.15 * dir;
    c.abdomenYaw = -0.15 * dir;
    c.correcting = Math.abs(dir);
    return { vx: 1.2 * dir, vz: 0, heading: 0, control: c, noteUk: L('Політ боком: крен і різна робота лівих та правих крил', 'Sideways flight: roll and different work of the left and right wings') };
  }

  if (id === 'bat' && mode === 'turn') {
    // пологий віраж радіусом близько трьох розмахів
    const heading = (beats * facts.speed) / (3 * facts.span * realHz);
    return {
      vx: facts.speed * Math.sin(heading),
      vz: facts.speed * Math.cos(heading),
      heading,
      control: null,
      noteUk: L('Віраж: внутрішнє крило махає ближче до тіла', 'Banked turn: the inner wing flaps closer to the body'),
    };
  }

  if (id === 'bat' && mode === 'pivot') {
    // орієнтир — U-розворот Hipposideros armiger (51 см: 2 → 0,5 м/с, радіус ≈ 0,1 розмаху);
    // для меншої моделі (27 см) гальмуємо сильніше, до 0,25 м/с
    const period = MANEUVER_BEATS.pivot!;
    const { heading, load } = uTurn(beats, period, 3, 6);
    const course = uTurn(beats - 0.8, period, 3, 6).heading; // траєкторія відстає від курсу
    const x = beats - Math.floor(beats / period) * period;
    const brake = smooth((x - 1.5) / 2) * (1 - smooth((x - 8) / 2));
    const speed = facts.speed - (facts.speed - 0.25) * brake;
    const c = neutralControl();
    c.yaw = heading;
    c.roll = -0.7 * load;
    c.pitch = -0.45 * brake; // тіло дибки
    // за вимірами (Hipposideros): внутрішнє крило махає ближче до тіла, з більшою амплітудою й швидше вниз,
    // зовнішнє лишається розкритим і дає тягу; повного складання одного крила в джерелах немає
    c.right.foldUp = 0.3 * load;
    c.right.foldDown = 0.1 * load;
    c.right.amp = 1 + 0.35 * load; // більша амплітуда внутрішнього крила (Hipposideros)
    c.left.amp = 1 - 0.1 * load;
    // хвостова перетинка: керування тангажем (гальмівна роль не доведена)
    c.tailPitch = -0.7 * brake;
    c.tailSpread = 0.5 * brake;
    c.correcting = Math.max(brake, load); // виділення рожевим: крило та хвіст
    const note =
      load > 0.3
        ? L('Розворот: внутрішнє крило махає ближче до тіла, зовнішнє розкрите й дає тягу', 'Turn: the inner wing flaps closer to the body, the outer one stays open and gives thrust')
        : brake > 0.3
          ? L('Гальмування: тіло дибки, хвостова перетинка керує тангажем', 'Braking: the body rears up, the tail membrane controls pitch')
          : L('Підліт і вихід із розвороту', 'Approach and exit from the turn');
    return { vx: speed * Math.sin(course), vz: speed * Math.cos(course), heading, control: c, noteUk: note };
  }

  if (id === 'earwig' && mode === 'alt') {
    return {
      vx: 0,
      vz: 0,
      heading: 0,
      control: null,
      noteUk: L('На землі: у польоті віяло розкрите й не складається', 'On the ground: in flight the fan stays open and is not folded'),
    };
  }

  const speed = mode === 'alt' && facts.altSpeed !== undefined ? facts.altSpeed : facts.speed;
  return {
    vx: 0,
    vz: speed,
    heading: 0,
    control: null,
    noteUk: speed === 0 ? L('Зависання: земля стоїть', 'Hovering: the ground stands still') : L('Прямий політ', 'Straight flight'),
  };
}

/** Крок сітки землі: «кругле» значення 1-2-5, близьке до цільової довжини в метрах */
export function niceLength(meters: number): number {
  const base = 10 ** Math.floor(Math.log10(meters));
  const m = meters / base;
  return base * (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10);
}

export function formatLengthUk(meters: number): string {
  const fmt = (v: number) => dec(String(Number(v.toPrecision(2))));
  if (meters >= 1) return `${fmt(meters)} ${L('м', 'm')}`;
  if (meters >= 0.01) return `${fmt(meters * 100)} ${L('см', 'cm')}`;
  if (meters >= 0.001) return `${fmt(meters * 1000)} ${L('мм', 'mm')}`;
  return `${fmt(meters * 1e6)} ${L('мкм', 'µm')}`;
}
