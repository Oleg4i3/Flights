/** Мова інтерфейсу. Українська — основна; англійські тексти лежать поруч із даними. */
export type Lang = 'uk' | 'en';

const KEY = 'atlas-lang';
let current: Lang = 'uk';
try {
  const saved = localStorage.getItem(KEY);
  if (saved === 'en' || saved === 'uk') current = saved;
} catch {
  /* сховище може бути недоступне */
}

export const getLang = (): Lang => current;

export const setLang = (lang: Lang): void => {
  current = lang;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* ignore */
  }
};

/** Вибір рядка за поточною мовою */
export const L = (uk: string, en: string): string => (current === 'en' ? en : uk);

/** Десяткова кома в українському записі, крапка в англійському */
export const dec = (text: string): string => (current === 'en' ? text : text.replace('.', ','));
