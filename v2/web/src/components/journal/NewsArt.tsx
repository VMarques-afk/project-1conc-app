import type { LiveJournalItem, StudyArea } from '../../types/mvp.ts';

type Scene = 'concurso' | 'lei' | StudyArea;

function sceneOf(item: LiveJournalItem, area: StudyArea): Scene {
  // Metade dos concursos usa o desenho da área, para o feed não repetir a mesma figura.
  if (item.section === 'Editais & Bancas')
    return item.id.charCodeAt(item.id.length - 1) % 2 ? 'concurso' : area;
  if (item.kind === 'lei') return 'lei';
  return area;
}

const SCENES: Record<Scene, { sky: string; ground: string; drawing: React.ReactNode }> = {
  concurso: {
    sky: '#fdf0d5',
    ground: '#f3d9a4',
    drawing: (
      <g>
        <rect x="118" y="26" width="92" height="118" rx="6" fill="#fff" stroke="#1f2937" strokeWidth="3" />
        <rect x="142" y="18" width="44" height="16" rx="5" fill="#64748b" />
        {[52, 74, 96, 118].map((y, i) => (
          <g key={y}>
            <circle cx="136" cy={y} r="6" fill={i === 1 || i === 2 ? '#16a34a' : '#fff'} stroke="#1f2937" strokeWidth="2" />
            <path d={`M152 ${y}h${i % 2 ? 36 : 44}`} stroke="#cbd5e1" strokeWidth="6" strokeLinecap="round" />
          </g>
        ))}
        <g transform="rotate(28 236 96)">
          <path d="M228 44h16v72h-16z" fill="#f59e0b" stroke="#1f2937" strokeWidth="2.5" />
          <path d="M228 116h16l-8 18z" fill="#fde7c3" stroke="#1f2937" strokeWidth="2.5" />
          <path d="M228 44v-8q8-6 16 0v8z" fill="#ec4899" stroke="#1f2937" strokeWidth="2.5" />
        </g>
      </g>
    ),
  },
  lei: {
    sky: '#e7eefb',
    ground: '#c9d8f0',
    drawing: (
      <g>
        <path d="M160 132c-22-14-50-16-74-10V50c24-6 52-4 74 10z" fill="#fff" stroke="#1f2937" strokeWidth="3" />
        <path d="M160 132c22-14 50-16 74-10V50c-24-6-52-4-74 10z" fill="#fff" stroke="#1f2937" strokeWidth="3" />
        <path d="M100 68q24-3 46 6M100 84q24-3 46 6M100 100q24-3 46 6" fill="none" stroke="#cbd5e1" strokeWidth="5" strokeLinecap="round" />
        <text x="196" y="106" textAnchor="middle" fontSize="50" fontWeight="700" fill="#1d4ed8">§</text>
      </g>
    ),
  },
  direito: {
    sky: '#f7e9ec',
    ground: '#e6c8cf',
    drawing: (
      <g stroke="#1f2937" strokeWidth="3" strokeLinejoin="round">
        <path d="M80 58l80-36 80 36z" fill="#fff" />
        <path d="M88 58h144v10H88z" fill="#f1f5f9" />
        {[100, 132, 172, 204].map((x) => (
          <path key={x} d={`M${x} 68h16v54h-16z`} fill="#fff" />
        ))}
        <path d="M82 122h156v11H82zM72 133h176v11H72z" fill="#f1f5f9" />
        <circle cx="160" cy="44" r="6" fill="#9f1239" stroke="none" />
      </g>
    ),
  },
  policial: {
    sky: '#e3ecf7',
    ground: '#bccfe6',
    drawing: (
      <g stroke="#1f2937" strokeWidth="3" strokeLinejoin="round">
        <path d="M160 20l50 16v40c0 34-22 56-50 68-28-12-50-34-50-68V36z" fill="#1e3a5f" />
        <path d="M160 34l37 12v31c0 25-16 42-37 52-21-10-37-27-37-52V46z" fill="#fff" />
        <path d="M160 52l8 17 19 2-14 13 4 19-17-10-17 10 4-19-14-13 19-2z" fill="#fbbf24" />
      </g>
    ),
  },
  ti: {
    sky: '#dff3f1',
    ground: '#b5ddd8',
    drawing: (
      <g stroke="#1f2937" strokeWidth="3" strokeLinejoin="round">
        <rect x="98" y="32" width="124" height="82" rx="8" fill="#134e4a" />
        <path d="M78 120h164l10 20H68z" fill="#e2e8f0" />
        <path d="M118 58l16 14-16 14M142 90h26" fill="none" stroke="#5eead4" strokeWidth="5" strokeLinecap="round" />
        <rect x="180" y="62" width="28" height="24" rx="4" fill="#fbbf24" />
        <path d="M186 62v-6a8 8 0 0116 0v6" fill="none" />
      </g>
    ),
  },
};

/** Desenho para as notícias sem foto liberada para reprodução. */
export function NewsArt({ item, area }: { item: LiveJournalItem; area: StudyArea }) {
  const { sky, ground, drawing } = SCENES[sceneOf(item, area)];
  return (
    <svg viewBox="0 0 320 160" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden>
      <path d="M0 0h320v160H0z" fill={sky} />
      <circle cx="42" cy="38" r="18" fill="#fff" opacity=".7" />
      <circle cx="284" cy="30" r="10" fill="#fff" opacity=".7" />
      <path d="M0 136q80-18 160-6t160-4v34H0z" fill={ground} />
      {drawing}
    </svg>
  );
}
