import { useEffect, useRef } from 'react';
import type { FlightTechnique } from '../atlas/types';

interface TechniqueTabsProps {
  techniques: FlightTechnique[];
  activeId: string;
  onSelect: (id: string) => void;
}

export function TechniqueTabs({ techniques, activeId, onSelect }: TechniqueTabsProps) {
  const activeTabRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeTabRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  }, [activeId]);

  return (
    <nav aria-label="Еволюційні техніки польоту" className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6">
        <div
          role="tablist"
          aria-label="Техніки машучого польоту"
          className="atlas-scroll-x flex items-center gap-1.5 overflow-x-auto py-2.5 lg:grid lg:grid-cols-5 lg:overflow-visible"
        >
          {techniques.map((tech) => {
            const isActive = tech.id === activeId;
            return (
              <button
                key={tech.id}
                ref={isActive ? activeTabRef : undefined}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelect(tech.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                  isActive
                    ? 'border-sky-700 bg-sky-700 text-white shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span
                  className={`font-mono-tabular text-[11px] font-semibold ${
                    isActive ? 'text-sky-100' : 'text-slate-400'
                  }`}
                >
                  {tech.indexLabel}
                </span>
                <span className="truncate">{tech.tabLabelUk}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
