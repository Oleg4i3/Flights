/**
 * Звуки польоту (Web Audio, без файлів). Живі, неназойливі, стилізовані: це не записи.
 * Основа — рушій з flight-sounds.html користувача; жуки й дрібні комахи додані в тому ж стилі.
 * Звук вмикається лише кнопкою на сцені (браузери блокують автозвук).
 */
import { L } from './i18n';

interface Voice {
  out: GainNode;
  timers: number[];
  sources: Array<{ stop(when?: number): void }>;
}
interface PuffOpts {
  f: number;
  f2?: number;
  q?: number;
  type?: BiquadFilterType;
  a?: number;
  d: number;
  v: number;
}
interface BuzzOpts {
  f: number;
  cut: number;
  level: number;
  drift: number;
  on: [number, number];
  off: [number, number];
  /** амплітуди гармонік (індекс 0 не звучить, 1 — основний тон); типовий «бджолиний» набір, якщо не задано */
  harm?: number[];
  /** гучність повітряного шипіння й глибина тремоло */
  air?: number;
  trem?: number;
}

/** жужжання трохи тихіше за початкові рівні (прохання «приглушити») */
const BUZZ_SOFT = 0.7;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

let ac: AudioContext | null = null;
let master: GainNode;
let analyser: AnalyserNode;
let noise: AudioBuffer;
let voice: Voice | null = null;
const volume = 0.5;

function init(): AudioContext | null {
  if (ac) return ac;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ac = new AC();
  master = ac.createGain();
  master.gain.value = volume;
  analyser = ac.createAnalyser();
  master.connect(analyser);
  analyser.connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ac;
}

function gainNode(gain: number): GainNode {
  const g = ac!.createGain();
  g.gain.value = gain;
  return g;
}
function filter(type: BiquadFilterType, props: { frequency?: number; Q?: number }): BiquadFilterNode {
  const f = ac!.createBiquadFilter();
  f.type = type;
  if (props.frequency !== undefined) f.frequency.value = props.frequency;
  if (props.Q !== undefined) f.Q.value = props.Q;
  return f;
}
const chain = (...n: AudioNode[]): AudioNode => n.reduce((a, b) => (a.connect(b), b));

function envelope(t: number, attack: number, dur: number, peak: number): GainNode {
  const g = gainNode(0);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}

/** Шумовий сплеск: помахи, шурхіт, хлопки */
function puff(out: AudioNode, t: number, { f, f2 = f, q = 1, type = 'bandpass', a = 0.01, d, v }: PuffOpts): void {
  const s = ac!.createBufferSource();
  s.buffer = noise;
  const fl = filter(type, { Q: q });
  fl.frequency.setValueAtTime(f, t);
  fl.frequency.exponentialRampToValueAtTime(f2, t + d);
  chain(s, fl, envelope(t, a, d, v), out);
  s.start(t, rnd(0, 2));
  s.stop(t + d + 0.02);
}

/** Тон зі ковзанням: цвірінькання, писк, крик */
function tone(out: AudioNode, t: number, f: number, f2: number, d: number, v: number, wave: OscillatorType = 'sine'): void {
  const o = ac!.createOscillator();
  o.type = wave;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + d);
  chain(o, envelope(t, Math.min(0.01, d / 3), d, v), out);
  o.start(t);
  o.stop(t + d + 0.02);
}

/** Планувальник: fn(t) повертає паузу до наступної події */
function loop(v: Voice, fn: (t: number) => number): void {
  let next = ac!.currentTime + 0.05;
  const tick = () => {
    if (next < ac!.currentTime) next = ac!.currentTime;
    while (next < ac!.currentTime + 0.3) next += fn(next);
  };
  tick();
  v.timers.push(window.setInterval(tick, 50));
}

function osc(v: Voice, wave: OscillatorType, freq: number, dest: AudioNode): OscillatorNode {
  const o = ac!.createOscillator();
  o.type = wave;
  o.frequency.value = freq;
  o.connect(dest);
  o.start();
  v.sources.push(o);
  return o;
}

/** Дзижчання прольотами: м’який тембр, шурхіт крил, паузи, рух зліва направо (або навпаки) */
function buzz(v: Voice, { f, cut, level, drift, on, off, harm, air: airLevel = 0.35, trem: tremDepth = 0.18 }: BuzzOpts): void {
  level *= BUZZ_SOFT;
  const lp = filter('lowpass', { frequency: cut, Q: 0.5 });
  const trem = gainNode(1);
  const amp = gainNode(0);
  const pan = ac!.createStereoPanner();
  chain(lp, trem, amp, pan, v.out);
  const harmonics = new Float32Array(harm ?? [0, 1, 0.6, 0.4, 0.2, 0.12, 0.07, 0.04]);
  const wave = ac!.createPeriodicWave(new Float32Array(harmonics.length), harmonics);
  const oscs = [1, 1.006].map((m) => {
    const o = ac!.createOscillator();
    o.setPeriodicWave(wave);
    o.frequency.value = f * m;
    o.connect(lp);
    o.start();
    v.sources.push(o);
    return o;
  });
  const air = ac!.createBufferSource();
  air.buffer = noise;
  air.loop = true;
  chain(air, filter('bandpass', { frequency: f * 3, Q: 1 }), gainNode(airLevel), trem);
  air.start();
  v.sources.push(air);
  const depth = gainNode(tremDepth);
  osc(v, 'sine', rnd(22, 30), depth);
  depth.connect(trem.gain);
  loop(v, (t) => {
    const dur = rnd(...on);
    const side = Math.random() < 0.5 ? -0.6 : 0.6;
    pan.pan.setValueAtTime(side, t);
    pan.pan.linearRampToValueAtTime(-side, t + dur);
    for (let s = 0; s < dur - 0.5; s += rnd(0.15, 0.4)) {
      const k = rnd(1 - drift, 1 + drift);
      oscs.forEach((o, i) => o.frequency.setTargetAtTime(f * k * (1 + i * 0.006), t + s, 0.08));
      amp.gain.setTargetAtTime(level * (0.3 + 0.7 * Math.sin((Math.PI * s) / dur)), t + s, 0.15);
    }
    amp.gain.setTargetAtTime(0, t + dur - 0.5, 0.12);
    return dur + rnd(...off);
  });
}

/** Тихий порух крил: рідкісні короткі «перельоти» */
function flutter(v: Voice, p: PuffOpts, burst: number, pause: [number, number], step: [number, number]): void {
  let n = 0;
  loop(v, (t) => {
    puff(v.out, t, p);
    return ++n % burst ? rnd(...step) : rnd(...pause);
  });
}

/** «гул»: перша й друга гармоніки однакові, вищі швидко слабнуть (Hummingbird hum, eLife 2021) */
const HUM = [0, 1, 1, 0.35, 0.25, 0.1, 0.05];

const SOUNDS: Record<string, (v: Voice) => void> = {
  pigeon: (v) => {
    let n = 0;
    loop(v, (t) => {
      const clap = n++ % 60 < 7; // серія хлопків, як на злеті
      puff(v.out, t, { f: 900, f2: 350, type: 'lowpass', a: 0.03, d: 0.13, v: 0.5 });
      puff(v.out, t + 0.1, { f: 1800, q: 0.8, a: 0.02, d: 0.07, v: 0.08 });
      if (clap) puff(v.out, t, { f: 2200, q: 1.5, a: 0.002, d: 0.045, v: 0.7 });
      return clap ? 0.15 : 0.19;
    });
  },
  sparrow: (v) => {
    let n = 0;
    loop(v, (t) => {
      puff(v.out, t, { f: 1300, f2: 700, d: 0.05, v: 0.08 });
      return ++n % 6 ? 0.065 : rnd(0.5, 1.2);
    });
    // «чирп»: швидкі стрибки висоти всередині одного складу
    const chirp = (t: number, f: number, g: number) => {
      tone(v.out, t, f * 0.7, f * 1.15, 0.025, g * 0.8);
      tone(v.out, t + 0.022, f * 1.15, f * 0.85, 0.03, g);
      tone(v.out, t + 0.05, f, f * 0.6, 0.05, g * 0.7);
      tone(v.out, t + 0.022, f * 2.1, f * 1.6, 0.04, g * 0.15);
    };
    for (const [pitch, g] of [[3900, 0.16], [3200, 0.06]]) {
      loop(v, (t) => {
        const count = Math.floor(rnd(2, 6));
        let s = t;
        for (let i = 0; i < count; i++) {
          chirp(s, pitch * rnd(0.88, 1.12), g);
          s += rnd(0.11, 0.22);
        }
        return s - t + rnd(0.25, 1.1);
      });
    }
  },
  bat: (v) => {
    loop(v, (t) => {
      puff(v.out, t, { f: 650, f2: 250, type: 'lowpass', d: 0.05, v: 0.4 });
      return rnd(0.066, 0.078);
    });
    loop(v, (t) => {
      // чутні «клацання» — художня умовність
      for (let i = 0; i < 4; i++) tone(v.out, t + i * 0.055, 7500, 4500, 0.012, 0.04);
      return rnd(1.2, 3);
    });
  },
  bee: (v) => buzz(v, { f: 220, cut: 800, level: 0.07, drift: 0.07, on: [2, 4.5], off: [0.8, 2] }),
  // комар: тонкий писк, основний тон ≈ 510 Гц (самка Aedes aegypti) і довгий хвіст слабших гармонік
  mosquito: (v) =>
    buzz(v, { f: 510, cut: 5000, level: 0.014, drift: 0.05, on: [1.8, 3.5], off: [1.5, 3.5], harm: [0, 1, 0.55, 0.4, 0.3, 0.22, 0.16, 0.12, 0.09, 0.07], air: 0.1, trem: 0.04 }),
  fly: (v) => buzz(v, { f: 180, cut: 650, level: 0.06, drift: 0.18, on: [0.8, 2.5], off: [0.7, 2.5] }),
  // колібрі: гул, а не дзижчання: помах ≈ 44 Гц, перша й друга гармоніки майже рівні, вищих мало.
  // Для малих динаміків основний тон піднято до 70 Гц.
  hummingbird: (v) => buzz(v, { f: 70, cut: 450, level: 0.06, drift: 0.08, on: [1.5, 3], off: [0.6, 1.5], harm: HUM, air: 0.15, trem: 0.1 }),
  hawkmoth: (v) => buzz(v, { f: 85, cut: 500, level: 0.045, drift: 0.1, on: [2, 4], off: [1, 2.5], harm: HUM, air: 0.15, trem: 0.1 }),
  // жуки: пролітає, наростає, стихає й замирає — без суцільного гулу
  beetle: (v) => buzz(v, { f: 85, cut: 500, level: 0.05, drift: 0.1, on: [2.5, 5], off: [1.5, 3.5] }),
  cetonia: (v) => buzz(v, { f: 110, cut: 550, level: 0.04, drift: 0.1, on: [1.5, 3], off: [2, 4] }),
  strepsiptera: (v) => buzz(v, { f: 300, cut: 900, level: 0.008, drift: 0.08, on: [1.5, 3], off: [2, 4] }),
  thrips: (v) => buzz(v, { f: 380, cut: 900, level: 0.006, drift: 0.08, on: [1.5, 3], off: [2, 4] }),
  ptiliidae: (v) => buzz(v, { f: 340, cut: 900, level: 0.005, drift: 0.08, on: [1.5, 3], off: [2, 4] }),
  earwig: (v) => flutter(v, { f: 900, f2: 500, d: 0.05, v: 0.05 }, 8, [1.5, 3], [0.07, 0.07]),
  butterfly: (v) => flutter(v, { f: 700, f2: 400, d: 0.08, v: 0.05 }, 5, [1, 2.5], [0.1, 0.1]),
  locust: (v) => {
    let n = 0;
    loop(v, (t) => {
      // сухий тріск, близько 20 помахів за секунду
      puff(v.out, t, { f: rnd(2500, 3500), q: 1.2, a: 0.004, d: 0.03, v: 0.14 });
      puff(v.out, t, { f: 400, type: 'lowpass', d: 0.04, v: 0.16 });
      return ++n % 40 ? rnd(0.046, 0.054) : rnd(0.7, 1.8);
    });
  },
  dragonfly: (v) => {
    let n = 0;
    loop(v, (t) => {
      // шерех і планування
      puff(v.out, t, { f: rnd(1100, 1700), q: 2, a: 0.005, d: 0.025, v: 0.2 });
      return ++n % 45 ? 0.028 : rnd(0.3, 0.8);
    });
  },
  pterosaur: (v) => {
    const wind = ac!.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    chain(wind, filter('lowpass', { frequency: 450 }), gainNode(0.07), v.out);
    wind.start();
    v.sources.push(wind);
    loop(v, (t) => {
      // важкий помах і «хлопок» перетинки
      puff(v.out, t, { f: 180, f2: 800, type: 'lowpass', a: 0.25, d: 0.65, v: 0.8 });
      puff(v.out, t + 0.5, { f: 500, a: 0.005, d: 0.09, v: 0.25 });
      return rnd(1.4, 1.7);
    });
    loop(v, (t) => {
      // далекий крик з відлунням
      [0, 0.7, 1.3].forEach((delay, i) => {
        const s = t + 3 + delay;
        const g = 0.07 / (1 + i * 2);
        tone(v.out, s, 700, 1100, 0.2, g, 'triangle');
        tone(v.out, s + 0.18, 1100, 420, 0.5, g, 'triangle');
      });
      return rnd(8, 14);
    });
    loop(v, (t) => {
      // лісовий стрекіт і щебет удалині
      const f = rnd(2000, 4000);
      for (let i = 0; i < 5; i++) tone(v.out, t + i * 0.08, f, f * 0.9, 0.04, 0.012);
      return rnd(1, 4);
    });
  },
};

/** id екземпляра атласу → ключ звуку (деякі збігаються) */
const KEY: Record<string, string> = { passer: 'sparrow', columba: 'pigeon' };
const keyOf = (id: string) => KEY[id] ?? id;

/** Підказка до значка: що саме ви чуєте (чесно про умовність) */
export function soundNote(id: string): string {
  const base = L('Звук: стилізований, не запис', 'Sound: stylised, not a recording');
  const extra: Record<string, [string, string]> = {
    pterosaur: ['Звукова фантазія: ніхто не знає, як звучав птерозавр', 'A sound fantasy: nobody knows what a pterosaur sounded like'],
    bat: ['Клацання умовні: справжній ультразвук кажана ми не чуємо', 'The clicks are symbolic: we cannot hear real bat ultrasound'],
    thrips: ['Насправді майже нечутно', 'In reality almost inaudible'],
    ptiliidae: ['Насправді майже нечутно', 'In reality almost inaudible'],
    butterfly: ['Метелики майже безшумні', 'Butterflies are almost silent'],
    earwig: ['Вуховертки літають майже безшумно', 'Earwigs fly almost silently'],
  };
  const e = extra[id];
  return e ? `${base}. ${L(e[0], e[1])}` : base;
}

export function stopVoice(): void {
  if (!voice || !ac) return;
  const v = voice;
  voice = null;
  v.timers.forEach((t) => clearInterval(t));
  v.out.gain.setTargetAtTime(0, ac.currentTime, 0.08);
  window.setTimeout(() => {
    v.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* вже зупинено */
      }
    });
    v.out.disconnect();
  }, 500);
}

export function playVoice(id: string): void {
  if (!init() || !ac) return;
  void ac.resume();
  stopVoice();
  const make = SOUNDS[keyOf(id)];
  if (!make) return;
  const out = gainNode(0);
  out.connect(master);
  out.gain.setTargetAtTime(1, ac.currentTime, 0.15);
  voice = { out, timers: [], sources: [] };
  make(voice);
}

/** для перевірок: аналізатор виходу */
export const soundAnalyser = (): AnalyserNode | null => analyser ?? null;
