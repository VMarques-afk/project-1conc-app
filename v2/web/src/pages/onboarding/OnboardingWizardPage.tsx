import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  GraduationCap,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ExamBoard, StudentLevel, StudyArea } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { suggestedArea } from '../../landing/useScenario.ts';
import { AREA_CATALOG, AREA_LIST } from '../../mocks/areas.ts';

const LEVELS: { id: StudentLevel; title: string; description: string }[] = [
  {
    id: 'iniciante',
    title: 'Iniciante',
    description: 'Estou montando a base do edital e quero foco em fundamentos essenciais.',
  },
  {
    id: 'intermediario',
    title: 'Intermediário',
    description: 'Já estudei parte das matérias e preciso eliminar lacunas recorrentes.',
  },
  {
    id: 'avancado',
    title: 'Avançado',
    description: 'Busco refino fino em jurisprudência, pegadinhas da banca e ritmo de prova.',
  },
];

const ALL_BOARDS: { id: ExamBoard; style: string }[] = [
  { id: 'CEBRASPE', style: 'Assertivas técnicas e raciocínio de alta precisão' },
  { id: 'FGV', style: 'Casos práticos contextualizados e interpretação apurada' },
  { id: 'FCC', style: 'Letra de lei sistemática e jurisprudência consolidada' },
  { id: 'VUNESP', style: 'Objetividade na norma seca e cobrança recorrente' },
  { id: 'CESGRANRIO', style: 'Enunciados aplicados com foco em domínio conceitual' },
];

/**
 * Rota /onboarding — Fluxo de Primeiro Acesso
 * Wizard interativo em 3 passos (Área/Concurso → Banca → Nível Atual),
 * que termina no plano de estudos e, dele, no teste obrigatório em /diagnostico.
 */
export function OnboardingWizardPage() {
  const { student, updateProfile, switchArea } = useStudentSession();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  // No primeiro acesso, a área escolhida na landing page já vem marcada. Nada é salvo até o fim.
  const [initialArea] = useState<StudyArea>(
    () => (!student.onboardingCompleted && suggestedArea()) || student.area
  );
  const [selectedArea, setSelectedArea] = useState<StudyArea>(initialArea);
  const [targetConcurso, setTargetConcurso] = useState<string>(
    AREA_CATALOG[initialArea].targetConcursos[0]
  );
  const [selectedBoard, setSelectedBoard] = useState<ExamBoard>(
    AREA_CATALOG[initialArea].recommendedBoards[0]
  );
  const [selectedLevel, setSelectedLevel] = useState<StudentLevel>(student.level);

  const areaMeta = AREA_CATALOG[selectedArea];

  const handleSelectArea = (area: StudyArea) => {
    setSelectedArea(area);
    setTargetConcurso(AREA_CATALOG[area].targetConcursos[0]);
    setSelectedBoard(AREA_CATALOG[area].recommendedBoards[0]);
    // Atualiza o tema dinâmico em tempo real durante o wizard
    void switchArea(area);
  };

  const handleFinishOnboarding = async () => {
    const saved = await updateProfile({
      area: selectedArea,
      targetConcurso,
      board: selectedBoard,
      level: selectedLevel,
      onboardingCompleted: true,
    });
    if (!saved) return;
    // Primeiro o plano; o teste inicial, ainda obrigatório, sai de lá.
    navigate('/plano-inicial', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[var(--surface-bg)] px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl">
        {/* Topo calmo */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white">
              <Compass className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-bold text-[var(--ink-primary)]">1Conc • Primeiro Acesso</p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Calibração inicial do seu ambiente adaptativo
              </p>
            </div>
          </div>

          <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-ink)]">
            Passo {step} de 3
          </span>
        </div>

        {/* Barra de progresso */}
        <div className="mt-6 grid grid-cols-3 gap-2">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-colors ${
                idx <= step ? 'bg-[var(--accent)]' : 'bg-[var(--border-subtle)]'
              }`}
            />
          ))}
        </div>

        {/* Cartão do Wizard */}
        <div className="animate-fade-slide mt-8 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm sm:p-10">
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
                  Etapa 1 • Área & Concurso Alvo
                </p>
                <h1 className="font-editorial mt-1.5 text-2xl text-[var(--ink-primary)] sm:text-3xl">
                  Para qual área você está se preparando?
                </h1>
                <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
                  Sua escolha define a paleta visual do ambiente, o Jornal da Área (100% filtrado) e
                  os simulados disponíveis.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {AREA_LIST.map((area) => {
                  const isSelected = selectedArea === area.id;
                  return (
                    <button
                      key={area.id}
                      type="button"
                      onClick={() => handleSelectArea(area.id)}
                      className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70 ring-2 ring-[var(--accent-ring)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-bg)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-[var(--ink-primary)]">
                            {area.name}
                          </span>
                          {isSelected && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-white">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {area.tagline}
                        </p>
                      </div>
                      <span className="mt-4 inline-block text-[11px] font-medium text-[var(--accent-ink)]">
                        Tema: {area.themeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Seleção do concurso específico */}
              <div className="space-y-2.5 pt-2">
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  Selecione o concurso ou carreira prioritária em {areaMeta.shortName}:
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {areaMeta.targetConcursos.map((concurso) => {
                    const active = targetConcurso === concurso;
                    return (
                      <button
                        key={concurso}
                        type="button"
                        onClick={() => setTargetConcurso(concurso)}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                            : 'border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <span>{concurso}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
                  Etapa 2 • Banca Examinadora
                </p>
                <h1 className="font-editorial mt-1.5 text-2xl text-[var(--ink-primary)] sm:text-3xl">
                  Qual banca orienta o seu preparo principal?
                </h1>
                <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
                  Calibramos o estilo das questões, as pegadinhas sinalizadas e o Mini-Teste
                  Diagnóstico conforme o perfil da banca.
                </p>
              </div>

              <div className="space-y-2.5">
                {ALL_BOARDS.map((board) => {
                  const isSelected = selectedBoard === board.id;
                  const isRecommended = areaMeta.recommendedBoards.includes(board.id);

                  return (
                    <button
                      key={board.id}
                      type="button"
                      onClick={() => setSelectedBoard(board.id)}
                      className={`flex w-full items-center justify-between gap-4 rounded-2xl border px-5 py-4 text-left transition ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70 ring-2 ring-[var(--accent-ring)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-bg)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[var(--ink-primary)]">
                            {board.id}
                          </span>
                          {isRecommended && (
                            <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-ink)]">
                              Comum em {areaMeta.shortName}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[var(--ink-secondary)]">{board.style}</p>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                            : 'border-[var(--border-strong)] bg-white'
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
                  Etapa 3 • Nível Atual & Diagnóstico Obrigatório
                </p>
                <h1 className="font-editorial mt-1.5 text-2xl text-[var(--ink-primary)] sm:text-3xl">
                  Como você avalia seu momento atual?
                </h1>
                <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
                  Em seguida, você vê seu plano de estudos e faz um teste rápido para ajustá-lo.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {LEVELS.map((lvl) => {
                  const isSelected = selectedLevel === lvl.id;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setSelectedLevel(lvl.id)}
                      className={`rounded-2xl border p-4 text-left transition ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70 ring-2 ring-[var(--accent-ring)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-bg)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <GraduationCap className="h-4 w-4 text-[var(--accent)]" />
                        {isSelected && (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-white">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <p className="mt-3 text-sm font-bold text-[var(--ink-primary)]">
                        {lvl.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {lvl.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Aviso claro sobre o próximo passo obrigatório */}
              <div className="flex items-start gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/60 p-4">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
                <div className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  <p className="font-semibold text-[var(--ink-primary)]">
                    Próximos passos: seu plano de estudos e o teste inicial ({areaMeta.shortName})
                  </p>
                  <p className="mt-1">
                    Primeiro você vê o que vai estudar até a prova. Depois, 4 questões rápidas ajustam o
                    plano ao seu nível.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Rodapé de navegação do Wizard */}
          <div className="mt-8 flex items-center justify-between border-t border-[var(--border-subtle)] pt-6">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev - 1) as 1 | 2 | 3)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                Tema ajustado para {areaMeta.themeLabel}
              </span>
            )}

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev + 1) as 1 | 2 | 3)}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
              >
                Continuar
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinishOnboarding}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-3 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
              >
                Ver meu plano de estudos
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
