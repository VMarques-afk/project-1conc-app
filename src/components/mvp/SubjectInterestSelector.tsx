import { Check, Layers } from 'lucide-react';
import type { StudyArea } from '../../types/mvp.ts';

export const SUBJECTS_BY_AREA: Record<StudyArea, string[]> = {
  direito: [
    'Direito Constitucional',
    'Direito Administrativo',
    'Direito Penal',
    'Direito Processual Penal',
    'Direito Civil e CPC',
    'Língua Portuguesa',
    'Ética Profissional (OAB)',
    'Direito Tributário',
  ],
  policial: [
    'Tecnologia da Informação e Redes',
    'Direito Penal e Processual Penal',
    'Direito Constitucional e Administrativo',
    'Legislação de Trânsito (CTB)',
    'Língua Portuguesa',
    'Raciocínio Lógico',
    'Contabilidade Geral',
    'Criminologia e Direitos Humanos',
  ],
  ti: [
    'Redes e Protocolos TCP/IP',
    'Segurança da Informação',
    'Banco de Dados e SQL',
    'Cloud Computing (AWS / Azure)',
    'Engenharia de Software',
    'Python e Ciência de Dados',
    'Sistemas Operacionais',
    'Governança de TI',
  ],
};

interface SubjectInterestSelectorProps {
  area: StudyArea;
  selectedSubjects: string[];
  onChange: (nextSubjects: string[]) => void;
  compact?: boolean;
}

/**
 * Permite ao aluno selecionar exatamente quais matérias dentro da SUA área
 * deseja estudar e priorizar nos materiais e provas orientativas.
 */
export function SubjectInterestSelector({
  area,
  selectedSubjects,
  onChange,
  compact = false,
}: SubjectInterestSelectorProps) {
  const available = SUBJECTS_BY_AREA[area] ?? [];

  const toggleSubject = (subject: string) => {
    if (selectedSubjects.includes(subject)) {
      onChange(selectedSubjects.filter((s) => s !== subject));
    } else {
      onChange([...selectedSubjects, subject]);
    }
  };

  const selectAll = () => onChange([...available]);
  const clearAll = () => onChange([]);

  return (
    <section
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] ${
        compact ? 'p-4' : 'p-5'
      } space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[var(--accent)]" />
          <div>
            <h3 className="text-xs font-bold text-[var(--ink-primary)] uppercase tracking-wider">
              Matérias de Interesse na Sua Área
            </h3>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Filtra exclusivamente o acervo e as provas orientativas para o que você escolheu estudar.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] font-semibold">
          <button
            type="button"
            onClick={selectAll}
            className="text-[var(--accent)] hover:underline cursor-pointer"
          >
            Selecionar todas
          </button>
          <span className="text-[var(--border-subtle)]">•</span>
          <button
            type="button"
            onClick={clearAll}
            className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            Limpar ({selectedSubjects.length})
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {available.map((subject) => {
          const isActive = selectedSubjects.includes(subject);
          return (
            <button
              key={subject}
              type="button"
              onClick={() => toggleSubject(subject)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                isActive
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-bg)] text-[var(--ink-secondary)] hover:border-[var(--accent-border)]'
              }`}
            >
              {isActive && <Check className="h-3 w-3" />}
              <span>{subject}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
