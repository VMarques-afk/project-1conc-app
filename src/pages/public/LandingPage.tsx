import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Newspaper,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import type { StudyArea } from '../../types/mvp.ts';
import { AREA_CATALOG, AREA_LIST } from '../../mocks/areas.ts';

const CORE_BENEFITS = [
  {
    id: 'beneficios',
    icon: Brain,
    eyebrow: '01 • Estudo Adaptativo',
    title: 'Plano que reage às suas lacunas reais',
    description:
      'Em vez de cronogramas genéricos, a plataforma calibra área, banca e nível desde o primeiro acesso e prioriza apenas o que aumenta sua nota.',
  },
  {
    id: 'modo-prova',
    icon: ShieldCheck,
    eyebrow: '02 • Modo Prova sem Distrações',
    title: 'Foco total com compromisso real',
    description:
      'Sem navbar, sem chat e sem gabarito instantâneo. Você resolve no ritmo da prova oficial — e desistir no meio registra penalidade no histórico.',
  },
  {
    id: 'jornal-filtrado',
    icon: Newspaper,
    eyebrow: '03 • Jornal Filtrado por Área',
    title: 'Editorial limpo, zero ruído de outros concursos',
    description:
      'Quem estuda para Tribunais lê apenas Direito; quem foca em TI ou Carreiras Policiais recebe notícias, bancas e leis estritamente da sua área.',
  },
  {
    id: 'diagnostico',
    icon: Target,
    eyebrow: '04 • Diagnóstico de Erros',
    title: 'Cada erro vira ação concreta de correção',
    description:
      'Ao finalizar qualquer prova, o Mini-Box de Diagnóstico lista exatamente onde você errou, o motivo da armadilha e qual material revisar.',
  },
];

export function LandingPage() {
  const [previewArea, setPreviewArea] = useState<StudyArea>('direito');
  const activeMeta = AREA_CATALOG[previewArea];

  const handleSelectPreviewArea = (area: StudyArea) => {
    setPreviewArea(area);
    document.documentElement.setAttribute('data-theme', area);
  };

  return (
    <div className="animate-fade-slide">
      {/* Hero calmo e editorial */}
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 sm:pt-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="space-y-7 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-ink)]">
              <Sparkles className="h-3.5 w-3.5" />
              Plataforma Adaptativa de Estudos para Concursos
            </div>

            <h1 className="font-editorial text-4xl leading-[1.12] font-normal tracking-tight text-[var(--ink-primary)] sm:text-5xl lg:text-[54px]">
              Estude com calma, precisão e zero distração até a aprovação.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[var(--ink-secondary)] sm:text-lg">
              Um ambiente minimalista que se molda à sua área de concurso, blinda o momento da
              prova, filtra as notícias que realmente importam e transforma cada erro em evolução
              mensurável.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
              >
                Começar Diagnóstico Gratuito
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#beneficios"
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-5 py-3.5 text-sm font-medium text-[var(--ink-primary)] transition hover:border-[var(--accent-border)] hover:bg-[var(--surface-subtle)]"
              >
                Conhecer o método
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                Experiência focada sem distrações
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                Temas dinâmicos por área
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                Jornal 100% sem ruído
              </span>
            </div>
          </div>

          {/* Preview interativo do Tema Dinâmico por Área */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-xl shadow-black/5">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <p className="text-[11px] font-semibold tracking-wider text-[var(--accent)] uppercase">
                    Preview em tempo real
                  </p>
                  <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                    Teste a adaptação por área
                  </h2>
                </div>
                <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-ink)]">
                  {activeMeta.themeLabel}
                </span>
              </div>

              {/* Botões de Área */}
              <div className="mt-4 grid grid-cols-3 gap-2">
                {AREA_LIST.map((area) => {
                  const selected = previewArea === area.id;
                  return (
                    <button
                      key={area.id}
                      type="button"
                      onClick={() => handleSelectPreviewArea(area.id)}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {area.shortName}
                    </button>
                  );
                })}
              </div>

              {/* Cartão de Contexto da Área */}
              <div className="mt-5 space-y-4 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-4">
                <div>
                  <p className="text-sm font-semibold text-[var(--ink-primary)]">
                    {activeMeta.name}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                    {activeMeta.description}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold tracking-wide text-[var(--accent-ink)] uppercase">
                    Jornal Exclusivo Configurado
                  </p>
                  <p className="font-editorial text-sm text-[var(--ink-primary)]">
                    {activeMeta.journalTitle}
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    {activeMeta.journalEditionLabel}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activeMeta.recommendedBoards.map((board) => (
                    <span
                      key={board}
                      className="rounded-md border border-[var(--border-subtle)] bg-white px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
                    >
                      {board}
                    </span>
                  ))}
                </div>
              </div>

              <p className="mt-4 text-center text-[11px] text-[var(--ink-muted)]">
                Observe como toda a paleta de destaque da página muda sutilmente via{' '}
                <code className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-primary)]">
                  data-theme=&quot;{previewArea}&quot;
                </code>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Grade de 4 Pilares */}
      <section
        id="beneficios"
        className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] py-20"
      >
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
              Arquitetura pensada para foco profundo
            </p>
            <h2 className="font-editorial mt-2 text-3xl text-[var(--ink-primary)] sm:text-4xl">
              Cada etapa do seu estudo tem um espaço próprio e sem distrações.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {CORE_BENEFITS.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <article
                  key={benefit.id}
                  id={benefit.id !== 'beneficios' ? benefit.id : undefined}
                  className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] p-7 transition hover:border-[var(--accent-border)] hover:bg-[var(--surface-card)] hover:shadow-md hover:shadow-black/4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wider text-[var(--accent)] uppercase">
                      {benefit.eyebrow}
                    </span>
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] transition group-hover:scale-105">
                      <Icon className="h-5 w-5" />
                    </span>
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-[var(--ink-primary)]">
                    {benefit.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {benefit.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA Final limpo */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 p-8 sm:flex-row sm:items-center sm:p-10">
          <div className="max-w-xl">
            <h2 className="font-editorial text-2xl text-[var(--ink-primary)] sm:text-3xl">
              Pronto para calibrar sua trilha e eliminar o ruído?
            </h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Acesse sua conta, configure sua área e banca em menos de 1 minuto e faça o
              Teste diagnóstico rápido para definir seu ponto de partida.
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-3.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
          >
            Acessar Plataforma
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
