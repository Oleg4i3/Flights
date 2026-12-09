import { Fragment } from 'react';
import { SPECIMEN_WIKI, TAXON_PATTERN, TAXON_WIKI, wikiUrl } from '../atlas/wiki';
import { L } from '../i18n';

const linkClass = 'underline decoration-slate-300 underline-offset-2 hover:text-sky-700 hover:decoration-sky-600';

export function WikiLink({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <a
      href={wikiUrl(title)}
      target="_blank"
      rel="noopener noreferrer"
      title={L('Англійська Вікіпедія', 'English Wikipedia')}
      className={linkClass}
    >
      {children}
    </a>
  );
}

/** Текст, у якому кожна латинська назва таксона стає посиланням на англійську Вікіпедію */
export function Taxa({ text }: { text: string }) {
  const parts = text.split(TAXON_PATTERN);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 && TAXON_WIKI[part] ? (
          <WikiLink key={i} title={TAXON_WIKI[part]}>
            {part}
          </WikiLink>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

export const specimenWiki = (id: string): string | undefined => SPECIMEN_WIKI[id];
