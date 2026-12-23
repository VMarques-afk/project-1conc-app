import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Clock, Sparkles, X } from 'lucide-react';
import type { StudyMaterialItem } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { getMaterialsByArea } from '../../mocks/studyHub.ts';
import { SubjectInterestSelector } from '../../components/mvp/SubjectInterestSelector.tsx';

/**
 * Rota /materiais — Biblioteca Isolada por Área e Matérias Selecionadas pelo Aluno
 */
export function MaterialsPage() {
  const { student, updateSelectedSubjects } = useStudentSession();
  const [searchParams] = useSearchParams();
  const areaMeta = AREA_CATALOG[student.area];

  const typeParam = searchParams.get('tipo') ?? '';
  const [selectedType, setSelectedType] = useState<string>(typeParam || 'Todos');
  const [readingMaterial, setReadingMaterial] = useState<StudyMaterialItem | null>(null);

  const materials = useMemo(() => {
    // Isolamento estrito: carrega SOMENTE materiais da área ativa do aluno
    let items = getMaterialsByArea(student.area);

    // Se o aluno selecionou matérias de interesse, filtra prioritariamente por elas
    if (student.selectedSubjects.length > 0) {
      const normalizedChosen = student.selectedSubjects.map((s) => s.toLowerCase());
      const matching = items.filter((m) =>
        normalizedChosen.some(
          (sel) =>
            m.subject.toLowerCase().includes(sel) ||
            sel.includes(m.subject.toLowerCase())
        )
      );
      if (matching.length > 0) {
        items = matching;
      }
    }

    if (selectedType === 'Todos') return items;
    return items.filter((m) => m.type.toLowerCase().includes(selectedType.toLowerCase()));
  }, [selectedType, student.area, student.selectedSubjects]);

  return (
    <div className="animate-fade-slide space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
            Materiais • {areaMeta.name}
          </p>
          <h1 className="font-editorial mt-1 text-3xl text-[var(--ink-primary)]">
            Acervo Enxuto Orientado a Lacunas
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Resumos objetivos, mapas mentais e leis esquematizadas sem PDFs intermináveis.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['Todos', 'Resumo', 'Mapa', 'Lei', 'Jurisprudência'].map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setSelectedType(filter)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedType.toLowerCase() === filter.toLowerCase()
                  ? 'bg-[var(--accent)] text-white'
                  : 'border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--ink-secondary)] hover:border-[var(--accent-border)]'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      {/* Seletor de matérias de interesse isolado na área ativa */}
      <SubjectInterestSelector
        area={student.area}
        selectedSubjects={student.selectedSubjects}
        onChange={updateSelectedSubjects}
        compact
      />

      <div className="grid gap-5 md:grid-cols-3">
        {materials.map((item) => (
          <article
            key={item.id}
            className="flex flex-col justify-between rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 transition hover:border-[var(--accent-border)] hover:shadow-md hover:shadow-black/4"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent-ink)]">
                  {item.type}
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                  <Clock className="h-3 w-3" />
                  {item.readTime}
                </span>
              </div>

              <h2 className="mt-4 text-base font-semibold text-[var(--ink-primary)]">
                {item.title}
              </h2>
              <p className="mt-1 text-xs font-medium text-[var(--accent)]">{item.subject}</p>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                {item.excerpt}
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4 text-xs">
              <span className="text-[11px] text-[var(--ink-muted)]">{item.updatedAt}</span>
              <button
                type="button"
                onClick={() => setReadingMaterial(item)}
                className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Abrir leitura
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Modal de leitura limpa */}
      {readingMaterial && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => setReadingMaterial(null)}
        >
          <div
            className="animate-fade-slide w-full max-w-2xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-ink)]">
                  {readingMaterial.type} • {readingMaterial.subject}
                </span>
                <h2 className="font-editorial mt-2 text-2xl text-[var(--ink-primary)]">
                  {readingMaterial.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setReadingMaterial(null)}
                className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm leading-relaxed text-[var(--ink-secondary)]">
              <p>{readingMaterial.excerpt}</p>
              <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-4 text-xs text-[var(--ink-primary)]">
                <p className="flex items-center gap-1.5 font-semibold text-[var(--accent-ink)]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Nota do MVP
                </p>
                <p className="mt-1 leading-relaxed text-[var(--ink-secondary)]">
                  Nesta versão inicial com dados mockados, este leitor demonstra a abertura limpa do
                  material sem tirar o aluno da trilha de {areaMeta.shortName}.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
