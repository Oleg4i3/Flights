import { FLIGHT_TECHNIQUES } from './atlasData';
import { TECHNIQUES_EN } from './atlasData.en';
import { CONVERGENCE_LINKS } from './links';
import { LINKS_EN } from './links.en';
import type { ConvergenceLink, FlightTechnique } from './types';
import { getLang, type Lang } from '../i18n';

const techniqueCache = new Map<Lang, FlightTechnique[]>();
const linkCache = new Map<Lang, ConvergenceLink[]>();

/** Типи польоту на поточній мові; поля *Uk містять текст обраної мови */
export function getTechniques(): FlightTechnique[] {
  const lang = getLang();
  if (lang === 'uk') return FLIGHT_TECHNIQUES;
  let cached = techniqueCache.get(lang);
  if (!cached) {
    cached = FLIGHT_TECHNIQUES.map((t) => {
      const en = TECHNIQUES_EN[t.id];
      return {
        ...t,
        tabLabelUk: en.tabLabel,
        titleUk: en.title,
        groupUk: en.group,
        strokeUk: en.stroke,
        wingUk: en.wing,
        stabilizationUk: en.stabilization,
        noteUk: en.note,
        phaseLabelsUk: en.phases,
        specimens: t.specimens.map((s) => {
          const e = en.specimens[s.id];
          return {
            ...s,
            nameUk: e.name,
            taxonomyUk: e.taxonomy,
            realHzRangeLabel: e.hzRange,
            wingCountLabelUk: e.wingCount,
            summaryUk: e.summary,
            modes: s.modes?.map((m) => ({ ...m, labelUk: e.modes?.[m.id] ?? m.labelUk })),
          };
        }),
      };
    });
    techniqueCache.set(lang, cached);
  }
  return cached;
}

export function getLinks(): ConvergenceLink[] {
  const lang = getLang();
  if (lang === 'uk') return CONVERGENCE_LINKS;
  let cached = linkCache.get(lang);
  if (!cached) {
    cached = CONVERGENCE_LINKS.map((l) => ({ ...l, labelUk: LINKS_EN[l.id].label, commonUk: LINKS_EN[l.id].common, differUk: LINKS_EN[l.id].differ }));
    linkCache.set(lang, cached);
  }
  return cached;
}
