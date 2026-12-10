import { useEffect, useState } from 'react';
import { playVoice, soundNote, stopVoice } from '../audio';
import { L } from '../i18n';

/** Маленький значок динаміка на сцені: без підписів, підказка — у title */
export function SoundButton({ specimenId }: { specimenId: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (on) playVoice(specimenId);
    else stopVoice();
  }, [on, specimenId]);
  useEffect(() => stopVoice, []);
  const label = `${on ? L('Вимкнути звук', 'Turn sound off') : L('Увімкнути звук', 'Turn sound on')}. ${soundNote(specimenId)}`;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => setOn((v) => !v)}
      className={`absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-full border shadow-xs ${
        on ? 'border-amber-500 bg-amber-100 text-amber-900' : 'border-slate-300 bg-white/90 text-slate-600 hover:bg-white'
      }`}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4V5z" fill="currentColor" stroke="none" />
        {on ? (
          <>
            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path d="M18.5 5.5a9 9 0 0 1 0 13" />
          </>
        ) : (
          <path d="m16 9 5 6m0-6-5 6" />
        )}
      </svg>
    </button>
  );
}
