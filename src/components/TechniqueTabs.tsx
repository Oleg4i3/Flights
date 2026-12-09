import { getLinks } from '../atlas/localized';
import { L } from '../i18n';
import type { ConvergenceLink, FlightTechnique } from '../atlas/types';

interface TechniqueTabsProps {
  techniques: FlightTechnique[];
  activeId: string | null;
  activeLink: ConvergenceLink | null;
  onSelect: (id: string) => void;
}

const SECTIONS = [
  { id: 'vertebrates', get labelUk() { return L('Хребетні', 'Vertebrates'); } },
  { id: 'insects', get labelUk() { return L('Комахи', 'Insects'); } },
] as const;

const linksOf = (tech: FlightTechnique) =>
  getLinks().filter((l) => tech.specimens.some((s) => s.id === l.a || s.id === l.b));

export function TechniqueTabs({ techniques, activeId, activeLink, onSelect }: TechniqueTabsProps) {
  const active = techniques.find((t) => t.id === activeId);
  const highlighted = activeLink ? [activeLink] : active ? linksOf(active) : [];

  return (
    <nav aria-label={L('Типи польоту', 'Flight types')} className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-[1640px] space-y-1.5 px-4 py-2.5 sm:px-6">
        {SECTIONS.map((section) => (
          <div key={section.id} className="flex items-start gap-3">
            <span className="w-20 shrink-0 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {section.labelUk}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {techniques
                .filter((t) => t.section === section.id)
                .map((tech) => {
                  const isActive = tech.id === activeId;
                  const own = linksOf(tech);
                  // рамка кольору зв'язку показує «родича за рішенням»
                  const partner = isActive ? undefined : highlighted.find((l) => own.includes(l));
                  return (
                    <button
                      key={tech.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => onSelect(tech.id)}
                      style={partner ? { borderColor: partner.color, boxShadow: `0 0 0 1px ${partner.color}` } : undefined}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                        isActive
                          ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span className={`font-mono-tabular text-[11px] ${isActive ? 'text-sky-100' : 'text-slate-400'}`}>
                        {tech.indexLabel}
                      </span>
                      {tech.tabLabelUk}
                      {own.map((l) => (
                        <span
                          key={l.id}
                          title={l.labelUk}
                          className="h-2 w-2 rounded-full ring-1 ring-white"
                          style={{ backgroundColor: l.color }}
                        />
                      ))}
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}
