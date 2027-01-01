import type { FigurePerson } from '../../../types/school.ts';

export type OwlMood = 'ensina' | 'comemora' | 'apoia';

/** A coruja professora que acompanha o livro. */
export function Owl({ mood, className = 'h-28 w-28' }: { mood: OwlMood; className?: string }) {
  const party = mood === 'comemora';
  return (
    <svg viewBox="0 0 140 150" className={className} aria-hidden>
      {party && (
        <g>
          <circle cx="16" cy="30" r="4" fill="#f59e0b" />
          <circle cx="124" cy="22" r="4" fill="#10b981" />
          <rect x="24" y="8" width="7" height="7" rx="1" fill="#ec4899" transform="rotate(20 27 11)" />
          <rect x="110" y="46" width="7" height="7" rx="1" fill="#6366f1" transform="rotate(35 113 49)" />
          <path d="M8 58l5 5M130 70l-5 5" stroke="#0ea5e9" strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {/* asas */}
      {party ? (
        <g fill="#8a5a3c">
          <path d="M38 88C18 80 10 62 14 48c14 4 26 16 30 30z" />
          <path d="M102 88c20-8 28-26 24-40-14 4-26 16-30 30z" />
        </g>
      ) : (
        <g fill="#8a5a3c">
          <path d="M36 74c-14 12-16 32-6 46 10-6 16-20 16-34z" />
          <path d="M104 74c14 12 16 32 6 46-10-6-16-20-16-34z" />
        </g>
      )}
      <path d="M52 138l-6 8M58 138v9M82 138v9M88 138l6 8" stroke="#e08a1e" strokeWidth="5" strokeLinecap="round" />
      <path d="M70 34c-28 0-40 20-40 52 0 34 16 54 40 54s40-20 40-54c0-32-12-52-40-52z" fill="#a8714d" />
      <ellipse cx="70" cy="108" rx="25" ry="28" fill="#f6e3c5" />
      <path d="M56 98q5 6 10 0M74 98q5 6 10 0M56 112q5 6 10 0M74 112q5 6 10 0M65 124q5 6 10 0" fill="none" stroke="#d9b98a" strokeWidth="3" strokeLinecap="round" />
      <path d="M34 48l2-18 16 10zM106 48l-2-18-16 10z" fill="#8a5a3c" />
      <circle cx="54" cy="66" r="17" fill="#fff" />
      <circle cx="86" cy="66" r="17" fill="#fff" />
      {party ? (
        <path d="M45 68q9-11 18 0M77 68q9-11 18 0" fill="none" stroke="#2b1d14" strokeWidth="4" strokeLinecap="round" />
      ) : (
        <g>
          <circle cx="56" cy="67" r="8.5" fill="#2b1d14" />
          <circle cx="84" cy="67" r="8.5" fill="#2b1d14" />
          <circle cx="59" cy="64" r="3" fill="#fff" />
          <circle cx="87" cy="64" r="3" fill="#fff" />
        </g>
      )}
      {mood === 'apoia' && (
        <path d="M42 46q10-4 18 2M98 46q-10-4-18 2" fill="none" stroke="#5f3c26" strokeWidth="3.5" strokeLinecap="round" />
      )}
      <path d="M70 72l-7 7 7 10 7-10z" fill="#f0a23a" />
      <path d="M70 14l44 15-44 15-44-15z" fill="#1f2937" />
      <path d="M50 38v9c10 7 30 7 40 0v-9l-20 7z" fill="#374151" />
      <path d="M110 30v18" stroke="#f0a23a" strokeWidth="3" strokeLinecap="round" />
      <circle cx="110" cy="51" r="4" fill="#f0a23a" />
      {mood === 'ensina' && (
        <g>
          <path d="M70 128c-10-7-22-8-32-5V96c10-3 22-2 32 5z" fill="#fff" stroke="#1f2937" strokeWidth="2.5" />
          <path d="M70 128c10-7 22-8 32-5V96c-10-3-22-2-32 5z" fill="#fff" stroke="#1f2937" strokeWidth="2.5" />
          <path d="M45 104q9-1 18 4M45 112q9-1 18 4M95 104q-9-1-18 4M95 112q-9-1-18 4" fill="none" stroke="#9ca3af" strokeWidth="2.5" />
        </g>
      )}
      {mood === 'apoia' && (
        <path d="M70 122c-14-9-18-16-14-22 4-5 11-4 14 2 3-6 10-7 14-2 4 6 0 13-14 22z" fill="#e5566d" />
      )}
    </svg>
  );
}

interface Look {
  skin: string;
  hair: string;
  clothes: string;
  long?: boolean;
  bald?: boolean;
}

const LOOKS: Record<FigurePerson, Look> = {
  professora: { skin: '#c68863', hair: '#2d1b14', clothes: '#7c3aed', long: true },
  aluno: { skin: '#8d5a3b', hair: '#1c1310', clothes: '#0ea5e9' },
  aluna: { skin: '#f0c8a4', hair: '#a4552b', clothes: '#f59e0b', long: true },
  policial: { skin: '#e0ac84', hair: '#3b2417', clothes: '#1e3a5f' },
  juiza: { skin: '#8d5a3b', hair: '#1c1310', clothes: '#111827', long: true },
  advogado: { skin: '#f0c8a4', hair: '#5b4636', clothes: '#475569' },
  servidora: { skin: '#e0ac84', hair: '#4a2c1a', clothes: '#0f766e', long: true },
  medico: { skin: '#c68863', hair: '#2d1b14', clothes: '#f8fafc' },
  cidadao: { skin: '#c68863', hair: '#6b7280', clothes: '#15803d', bald: true },
  cidada: { skin: '#f0c8a4', hair: '#9ca3af', clothes: '#be185d', long: true },
};

/** Personagem dos quadrinhos. */
export function Person({ role, className = 'h-20 w-20' }: { role: FigurePerson; className?: string }) {
  const look = LOOKS[role];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <circle cx="50" cy="50" r="49" fill="#e8eef6" />
      <clipPath id={`rosto-${role}`}>
        <circle cx="50" cy="50" r="49" />
      </clipPath>
      <g clipPath={`url(#rosto-${role})`}>
        {look.long && <path d="M26 44c0-20 10-30 24-30s24 10 24 30c0 14 4 22 6 30H20c2-8 6-16 6-30z" fill={look.hair} />}
        <path d="M12 104c0-22 14-32 38-32s38 10 38 32z" fill={look.clothes} stroke="#0f172a22" />
        <path d="M42 60h16v13c0 6-16 6-16 0z" fill={look.skin} />
        <ellipse cx="50" cy="44" rx="18" ry="21" fill={look.skin} />
        {look.bald ? (
          <path d="M31 46c-2-8 0-14 3-17 0 6-1 10-3 17zM69 46c2-8 0-14-3-17 0 6 1 10 3 17z" fill={look.hair} />
        ) : (
          <path d="M31 42c-2-20 8-27 19-27s21 7 19 27c-4-10-9-14-19-14s-15 4-19 14z" fill={look.hair} />
        )}
        <circle cx="43" cy="44" r="2.4" fill="#1f2937" />
        <circle cx="57" cy="44" r="2.4" fill="#1f2937" />
        <path d="M43 54q7 6 14 0" fill="none" stroke="#1f2937" strokeWidth="2.2" strokeLinecap="round" />
        {role === 'professora' && (
          <g fill="none" stroke="#1f2937" strokeWidth="2">
            <circle cx="43" cy="44" r="6" />
            <circle cx="57" cy="44" r="6" />
            <path d="M49 44h2" />
          </g>
        )}
        {role === 'policial' && (
          <g>
            <path d="M28 32c4-14 12-18 22-18s18 4 22 18z" fill="#172c49" />
            <path d="M28 32h44l-3 5H31z" fill="#0b1728" />
            <path d="M50 18l2.500 5 5 .6-3.700 3.500 1 5.200L50 29.800 45.200 32.300l1-5.200-3.700-3.500 5-.6z" fill="#fbbf24" />
          </g>
        )}
        {role === 'juiza' && <path d="M42 74l8 20 8-20-8 5z" fill="#fff" />}
        {role === 'advogado' && (
          <g>
            <path d="M40 73l10 14 10-14-10 4z" fill="#fff" />
            <path d="M47 79h6l3 20H44z" fill="#b91c1c" />
          </g>
        )}
        {role === 'medico' && (
          <path d="M40 74c-2 16 20 16 20 0M50 86v10" fill="none" stroke="#0f766e" strokeWidth="3" strokeLinecap="round" />
        )}
        {role === 'servidora' && (
          <g>
            <path d="M42 74l8 16 8-16" fill="none" stroke="#fbbf24" strokeWidth="2.5" />
            <rect x="45" y="88" width="10" height="9" rx="1.500" fill="#fff" />
          </g>
        )}
        {(role === 'aluno' || role === 'aluna') && (
          <path d="M28 78v24M72 78v24" stroke="#1f2937" strokeWidth="6" strokeLinecap="round" opacity=".55" />
        )}
      </g>
    </svg>
  );
}
