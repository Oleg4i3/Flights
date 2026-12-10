import { getLang } from '../i18n';
import { FORWARD_EN, HOVER_EN, MODE_INFO_EN, ORGAN_EN, ROLE_GENERIC_EN, ROLE_MANEUVER_EN, ROLE_SPECIFIC_EN, STABILIZERS_EN } from './stability.en';

/**
 * Схема стабілізації та маневру: це якісна демонстрація «яким органом гаситься збурення»,
 * а не динамічна модель польоту. Час тут — екранні секунди, не пов'язані з частотою помаху.
 * Знаки тіла: roll + бік +x угору; pitch + ніс униз; yaw + ніс до боку +x.
 */
export type Disturbance = 'off' | 'roll' | 'pitch' | 'yaw';
export type ControlKind = Disturbance | 'turn';

/** Орган, що гасить порив; 'wing' — крило сторони, яка зараз працює сильніше */
export type Organ = 'wing' | 'wings' | 'tail' | 'abdomen' | 'legs' | 'halteres' | 'antennae' | 'elytra';

type Axis = Exclude<Disturbance, 'off'>;
const axes = (roll: Organ[], pitch: Organ[], yaw: Organ[]): Record<Axis, Organ[]> => ({ roll, pitch, yaw });
const bird = axes(['wing', 'tail'], ['tail', 'wings'], ['wing', 'tail']);

const ORGANS: Record<string, Record<Axis, Organ[]>> = {
  passer: bird,
  columba: bird,
  hummingbird: bird,
  bat: axes(['wing'], ['wings', 'tail'], ['wing', 'tail']),
  pterosaur: axes(['wing'], ['wings'], ['wing']),
  dragonfly: axes(['wing'], ['wings', 'abdomen'], ['wing', 'abdomen']),
  locust: axes(['wing'], ['abdomen', 'legs'], ['abdomen', 'legs', 'wing']),
  bee: axes(['legs', 'wing'], ['abdomen', 'legs'], ['abdomen', 'wing']),
  fly: axes(['halteres', 'wing'], ['halteres', 'wings'], ['halteres', 'wing']),
  mosquito: axes(['halteres', 'wing', 'legs'], ['halteres', 'wings', 'legs'], ['halteres', 'wing']),
  strepsiptera: axes(['halteres', 'wing'], ['halteres', 'wings'], ['halteres', 'wing']),
  butterfly: axes(['wing'], ['abdomen'], ['wing', 'abdomen']),
  hawkmoth: axes(['antennae', 'wing'], ['antennae', 'abdomen', 'tail'], ['antennae', 'abdomen', 'tail', 'wing']),
  beetle: axes(['wing', 'legs'], ['legs', 'elytra'], ['wing', 'legs']),
  cetonia: axes(['wing', 'legs'], ['wings', 'legs'], ['wing', 'legs']),
  earwig: axes(['wing'], ['wings'], ['wing']),
  thrips: axes(['wing'], ['wings'], ['wing']),
  ptiliidae: axes(['wing'], ['elytra'], ['wing']),
};

export const organsFor = (id: string, kind: Disturbance): Organ[] => (kind === 'off' ? [] : (ORGANS[id]?.[kind] ?? []));

const ORGAN_UK: Record<Organ, string> = {
  wing: 'крило однієї сторони',
  wings: 'обидва крила',
  tail: 'хвіст',
  abdomen: 'черевце',
  legs: 'ніжки',
  halteres: 'дзижчальця',
  antennae: 'вусики',
  elytra: 'надкрила',
};

export interface SideControl {
  /** множник амплітуди взмаху */
  amp: number;
  /** додаткове складання на махові вгору та вниз */
  foldUp: number;
  foldDown: number;
  pitch: number;
  camber: number;
}

export interface Control {
  right: SideControl;
  left: SideControl;
  roll: number;
  pitch: number;
  yaw: number;
  /** відхилення хвоста / уропатагію */
  tailSpread: number;
  tailPitch: number;
  tailRoll: number;
  /** + черевце піднімається; yaw + кінець брюшка до боку +x */
  abdomenPitch: number;
  abdomenYaw: number;
  legDrop: number;
  /** асиметрія лапок: + бік +x опущений більше */
  legSkew: number;
  /** сила зовнішнього пориву 0…1 (для індикатора) */
  gust: number;
  /** 0…1: наскільки активно зараз працює орган стабілізації (для виділення кольором) */
  correcting: number;
}

const side = (): SideControl => ({ amp: 1, foldUp: 0, foldDown: 0, pitch: 0, camber: 0 });

export const neutralControl = (): Control => ({
  right: side(),
  left: side(),
  roll: 0,
  pitch: 0,
  yaw: 0,
  tailSpread: 0,
  tailPitch: 0,
  tailRoll: 0,
  abdomenPitch: 0,
  abdomenYaw: 0,
  legDrop: 0,
  legSkew: 0,
  gust: 0,
  correcting: 0,
});

export const CONTROL_PERIOD = 6;
const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Відхилення тіла після пориву: швидко наростає, потім гаситься корекцією */
export function disturbanceError(t: number): number {
  const x = (t % CONTROL_PERIOD) - 0.6;
  if (x <= 0) return 0;
  const tau = 0.6;
  return (x / tau) * Math.exp(1 - x / tau) * smooth((CONTROL_PERIOD - 0.6 - x) / 0.5);
}

export function getControl(kind: ControlKind, t: number): Control {
  const c = neutralControl();
  if (kind === 'off') return c;

  if (kind === 'turn') {
    // Віраж у бік +x: внутрішнє (+x) крило підтягується на махові вгору, зовнішнє розправлене
    const x = t % CONTROL_PERIOD;
    const bank = smooth((x - 0.5) / 1.0) * smooth((4.8 - x) / 1.0);
    const entry = smooth((x - 0.3) / 0.5) * smooth((2.0 - x) / 0.5);
    c.roll = -0.7 * bank;
    c.yaw = 0.9 * smooth((x - 1.0) / 3.5) * smooth((CONTROL_PERIOD - x) / 0.8);
    c.right.foldUp = 0.35 * entry + 0.15 * bank;
    c.right.foldDown = 0.18 * bank;
    c.right.amp = 1 - 0.18 * bank;
    c.right.camber = 0.1 * bank;
    c.left.amp = 1 + 0.12 * bank;
    c.left.pitch = -0.08 * bank;
    c.tailRoll = -0.35 * bank;
    c.tailSpread = 0.25 * bank;
    c.correcting = bank;
    return c;
  }

  const e = disturbanceError(t);
  const rate = (disturbanceError(t + 0.05) - disturbanceError(Math.max(0, t - 0.05))) / 0.1;
  // корекція випереджає кут: пропорційна відхиленню та його швидкості
  const u = Math.max(-1, Math.min(1, e + 0.25 * rate));
  const x = (t % CONTROL_PERIOD) - 0.6;
  c.gust = x > 0 && x < 0.7 ? Math.sin((x / 0.7) * Math.PI) : 0;
  // порив триває мить, а корекція — довше: виділяємо орган, доки тіло не вирівняється
  c.correcting = Math.max(e, Math.abs(u));

  if (kind === 'roll') {
    c.roll = 0.45 * e; // бік +x підкинуло
    c.right.amp = 1 - 0.25 * u;
    c.left.amp = 1 + 0.25 * u;
    c.right.foldUp = 0.2 * Math.max(0, u);
    c.left.foldUp = 0.2 * Math.max(0, -u);
    c.right.camber = -0.2 * u;
    c.left.camber = 0.2 * u;
    c.tailRoll = 0.55 * u;
    c.tailSpread = 0.3 * Math.abs(u);
    c.legSkew = 0.5 * u;
    c.abdomenYaw = -0.15 * u;
  } else if (kind === 'pitch') {
    c.pitch = -0.4 * e; // ніс підкинуло вгору
    c.right.pitch = c.left.pitch = -0.18 * u;
    c.tailPitch = -0.45 * u; // хвіст донизу → ніс опускається
    c.tailSpread = 0.45 * Math.abs(u);
    c.abdomenPitch = 0.5 * u; // черевце вгору → центр мас і опір повертають ніс
    c.legDrop = 0.25 * u;
  } else {
    c.yaw = 0.5 * e;
    c.right.pitch = 0.2 * u;
    c.left.pitch = -0.2 * u;
    c.right.amp = 1 + 0.15 * u;
    c.left.amp = 1 - 0.15 * u;
    c.tailRoll = -0.45 * u;
    c.tailSpread = 0.2 * Math.abs(u);
    c.abdomenYaw = 0.45 * u;
    c.legSkew = -0.35 * u;
  }
  return c;
}

const STABILIZERS_UK: Record<string, string> = {
  passer: 'Хвіст розкривається віялом, нахиляється й скручується; ліве та праве крило складаються по-різному.',
  columba: 'Хвіст-віяло (кермо тангажу й крену), асиметрія амплітуди та складання крил.',
  hummingbird: 'Хвіст і асиметрія амплітуди та кута атаки крил.',
  hawkmoth: 'Вусики — гіроскопічні датчики; згинання черевця, віяло лусок на його кінці та асиметрія крил.',
  bat: 'Пальці змінюють прогин і складання кожного крила окремо; хвостова перетинка з ногами — кермо тангажу.',
  pterosaur: 'Реконструкція: асиметрія крил і птероїда. Прямих спостережень немає.',
  dragonfly: 'Кут і амплітуда кожного крила окремо; голова — орієнтир положення, черевце — противага.',
  bee: 'Опущене черевце та звислі задні ніжки: більший опір і інерція проти крену й тангажу.',
  fly: 'Дзижчальця — датчики обертання (дві площини під кутом); виправляють рух крила, ніжки й черевце.',
  mosquito: 'Дзижчальця-датчики; довгі задні ніжки змінюють момент інерції та опір.',
  strepsiptera: 'Передні дзижчальця-датчики; корекція задніми крилами. Гіллясті вусики відомі як нюхові.',
  butterfly: 'Черевце гойдається в противазі до крил і впливає на тангаж; асиметрія крил. Участь вусиків у метеликів не підтверджена.',
  beetle: 'Витягнуті ніжки, підняті надкрила та асиметрія задніх крил.',
  cetonia: 'Асиметрія задніх крил, ніжки.',
  locust: 'Черевце та задні ноги відхиляються як кермо; різна робота лівих і правих крил.',
  earwig: 'Асиметрія крил; роль церків у стабілізації тут не стверджується.',
  thrips: 'Окремі органи стабілізації на моделі не показані (даних мало).',
  ptiliidae: 'Надкрила щопомаху гасять коливання тангажу (інерційні гальма).',
};

/** Органи, виділені рожевим у маневрі (не в пориві) */
export function maneuverOrgans(id: string, mode: string): Organ[] {
  if (id === 'bat' && mode === 'turn') return ['wing'];
  if (id === 'bat' && mode === 'pivot') return ['wing', 'tail'];
  if (id === 'dragonfly' && mode === 'turn') return ['wing', 'abdomen'];
  if (id === 'dragonfly' && mode === 'sideways') return ['wing'];
  return [];
}

const ROLE_GENERIC_UK: Record<Organ, string> = {
  wing: 'Крило, що працює сильніше: різниця амплітуди й кута атаки лівого та правого крил дає момент проти відхилення.',
  wings: 'Обидва крила змінюють кут і амплітуду разом — це зсуває центр тиску й гасить тангаж.',
  tail: 'Хвіст відхиляється, розкривається й скручується: змінює площу та нахил і діє як кермо тангажу й крену.',
  abdomen: 'Черевце відхиляється: зсуває центр мас і опір, тому створює момент проти відхилення тіла.',
  legs: 'Ніжки звисають або відставляються: додатковий опір і момент інерції гальмують обертання тіла.',
  halteres: 'Дзижчальця — датчики обертання: у коливанні їх відхиляє коріолісова сила, і м’язи крил отримують сигнал корекції. Самі силу не створюють.',
  antennae: 'Вусики — датчики руху повітря й обертання (механорецептори). Така роль показана для бражників.',
  elytra: 'Надкрила: інерційна маса, що гойдається й гасить коливання тангажу (показано для перокрилок, Farisenkov та ін., 2022).',
};

const ROLE_SPECIFIC_UK: Record<string, Partial<Record<Organ, string>>> = {
  bee: { abdomen: 'Опущене черевце: зсуває центр мас і збільшує опір, тому гасить тангаж і крен.', legs: 'Звислі ніжки: додатковий опір і момент інерції проти крену.' },
  hawkmoth: { tail: 'Пучок лусок на кінці черевця (є лише в частини родів): імовірно, додаткове кермо; функція не підтверджена.' },
  fly: { halteres: 'Дзижчальця — гіроскопи, що походять від задніх крил: вимірюють обертання й коригують рух крил.' },
  mosquito: { legs: 'Довгі задні ніжки змінюють момент інерції та опір.' },
  bat: { tail: 'Хвостова перетинка з ногами: керування тангажем (у моделі на трубі — зміна моменту); роль гальма не доведена.' },
  ptiliidae: { elytra: 'Надкрила гойдаються на ~52° і вдвічі зменшують коливання тангажу (Farisenkov та ін., 2022).' },
};

const ROLE_MANEUVER_UK: Record<string, Partial<Record<Organ, string>>> = {
  'bat:turn': { wing: 'У віражі зовнішнє крило розкрите й махає ширше, а внутрішнє підтягнуте: різниця тяги нахиляє тіло.' },
  'bat:pivot': {
    wing: 'Внутрішнє крило махає ближче до тіла, але з більшою амплітудою (виміри Hipposideros): створює крен і розворот. Повне складання одного крила не підтверджене.',
    tail: 'Хвостова перетинка керує тангажем, тіло стає дибки. Роль гальма не доведена.',
  },
  'dragonfly:turn': {
    wing: 'Крила зовнішньої сторони махають ширше, внутрішньої — менше; різниця сили розвертає тіло. У тесті з вантажем бабки (Pantala flavescens) створювали силу до ≈4,3 ваги тіла; у звичайних поворотах ≈1,5.',
    abdomen: 'Черевце відхиляється в бік повороту: зсуває масу й допомагає розвороту.',
  },
  'dragonfly:sideways': { wing: 'Крен і різна робота лівих і правих крил дають бічну силу.' },
};

/** Підказка до органа: у маневрі, у виді або загальна */
export function organRoleUk(id: string, organ: Organ, mode = 'default'): string {
  const en = getLang() === 'en';
  const maneuver = (en ? ROLE_MANEUVER_EN : ROLE_MANEUVER_UK)[`${id}:${mode}`]?.[organ];
  const specific = (en ? ROLE_SPECIFIC_EN : ROLE_SPECIFIC_UK)[id]?.[organ];
  return maneuver ?? specific ?? (en ? ROLE_GENERIC_EN : ROLE_GENERIC_UK)[organ];
}

export const organName = (organ: Organ): string => (getLang() === 'en' ? ORGAN_EN : ORGAN_UK)[organ];

export const stabilizerText = (id: string): string => (getLang() === 'en' ? STABILIZERS_EN : STABILIZERS_UK)[id] ?? '';

const HOVER_UK = 'Зависання: площина взмаху майже горизонтальна, крило перевертається на зворотному ході, тому підйом дають обидва напівходи.';
const FORWARD_UK = 'Політ уперед: площина взмаху крутіша, зворотний хід майже розвантажений; сила розкладається на підйом і тягу.';
const MODE_INFO_UK: Record<string, string> = {
  'bat:turn': 'Пологий віраж радіусом близько трьох розмахів; внутрішнє крило махає ближче до тіла.',
  'bat:pivot': 'Різкий розворот: радіус ≈ 0,1 розмаху, швидкість різко падає (виміри Hipposideros armiger, 51 см). Внутрішнє крило з більшою амплітудою, хвостова перетинка керує тангажем.',
  'dragonfly:turn': 'Розворот на 180° без втрати швидкості: у моделі умовне бічне перевантаження 4,3 g: це виміряна межа сили крил Pantala flavescens (у звичайних поворотах ≈1,5 ваги тіла).',
  'dragonfly:sideways': 'Політ боком: крен і різна робота лівих і правих крил. Боком уміють і колібрі, деякі мухи.',
  'dragonfly:alt': 'Зависання бабки: крила працюють навперемін, площина взмаху крутіша.',
  'earwig:alt': 'На землі: розкладання перед зльотом і складання після посадки. У польоті віяло розкрите. Складається воно без м’язів, на резилінових шарнірах; розкласти його доводиться активно. На моделі: складка віялом і кілька поперечних згинів «гармошкою» ховають крило під надкрила.',
};

export function modeInfoUk(id: string, mode: string): string | undefined {
  const en = getLang() === 'en';
  const known = (en ? MODE_INFO_EN : MODE_INFO_UK)[`${id}:${mode}`];
  if (known) return known;
  if (['hummingbird', 'hawkmoth', 'bee', 'fly', 'mosquito', 'strepsiptera'].includes(id)) {
    return mode === 'alt' ? (en ? FORWARD_EN : FORWARD_UK) : en ? HOVER_EN : HOVER_UK;
  }
  return undefined;
}
