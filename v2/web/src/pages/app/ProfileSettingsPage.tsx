import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, LogOut, RefreshCcw, Settings, User } from 'lucide-react';
import type { ExamBoard, StudentLevel, StudyArea } from '../../types/mvp.ts';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG, AREA_LIST } from '../../mocks/areas.ts';
import { SubjectInterestSelector } from '../../components/mvp/SubjectInterestSelector.tsx';

const LEVEL_OPTIONS: Array<{ id: StudentLevel; label: string }> = [
  { id: 'iniciante', label: 'Iniciante' },
  { id: 'intermediario', label: 'Intermediário' },
  { id: 'avancado', label: 'Avançado' },
];

export function ProfileSettingsPage() {
  const { student, updateProfile, logout } = useStudentSession();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = searchParams.get('aba') === 'configuracoes' ? 'configuracoes' : 'perfil';

  const [name, setName] = useState(student.name);
  const [area, setArea] = useState<StudyArea>(student.area);
  const [targetConcurso, setTargetConcurso] = useState(student.targetConcurso);
  const [board, setBoard] = useState<ExamBoard>(student.board);
  const [level, setLevel] = useState<StudentLevel>(student.level);
  const [savedFeedback, setSavedFeedback] = useState('');

  useEffect(() => {
    setName(student.name);
    setArea(student.area);
    setTargetConcurso(student.targetConcurso);
    setBoard(student.board);
    setLevel(student.level);
  }, [student.area, student.board, student.level, student.name, student.targetConcurso]);

  const areaMeta = AREA_CATALOG[area];
  const initials = student.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'C';

  const showSaved = (msg: string) => {
    setSavedFeedback(msg);
    window.setTimeout(() => setSavedFeedback(''), 2500);
  };

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await updateProfile({ name })) showSaved('Informações atualizadas.');
  };

  const handleSaveStudySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await updateProfile({ area, targetConcurso, board, level })) {
      showSaved('Preferências de estudo salvas.');
    }
  };

  const handleAreaPick = (nextArea: StudyArea) => {
    setArea(nextArea);
    setTargetConcurso(AREA_CATALOG[nextArea].targetConcursos[0]);
    setBoard(AREA_CATALOG[nextArea].recommendedBoards[0]);
  };

  const handleRedoDiagnostic = async () => {
    if (await updateProfile({ onboardingCompleted: false })) navigate('/onboarding');
  };

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="animate-fade-slide mx-auto max-w-3xl space-y-6">
      {/* Cabeçalho do perfil */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] text-lg font-bold text-white shadow-xs">
            {initials}
          </div>
          <div>
            <h1 className="font-editorial text-2xl text-[var(--ink-primary)]">{student.name}</h1>
            <p className="text-xs text-[var(--ink-muted)]">{student.email}</p>
            <p className="mt-1 text-xs font-medium text-[var(--accent)]">
              {AREA_CATALOG[student.area].name} • {student.board}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-600 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sair da conta
        </button>
      </section>

      {/* Abas */}
      <div className="flex gap-2 border-b border-[var(--border-subtle)] pb-2">
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'perfil'
              ? 'bg-[var(--accent)] text-white'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          <User className="h-3.5 w-3.5" />
          Informações pessoais
        </button>
        <button
          type="button"
          onClick={() => setSearchParams({ aba: 'configuracoes' })}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'configuracoes'
              ? 'bg-[var(--accent)] text-white'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          Configurações
        </button>

        {savedFeedback && (
          <span className="ml-auto inline-flex items-center gap-1 self-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <Check className="h-3.5 w-3.5" />
            {savedFeedback}
          </span>
        )}
      </div>

      {/* Aba 1: Informações pessoais */}
      {activeTab === 'perfil' && (
        <form
          onSubmit={handleSavePersonal}
          className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-name"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Nome completo
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[var(--accent-ring)]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-email"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                E-mail da conta
              </label>
              <input
                id="profile-email"
                type="email"
                value={student.email}
                disabled
                className="w-full cursor-not-allowed rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--ink-muted)]"
              />
            </div>
          </div>

          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <div className="rounded-2xl bg-[var(--surface-subtle)] px-4 py-3">
              <p className="text-[11px] text-[var(--ink-muted)]">Constância</p>
              <p className="mt-0.5 text-lg font-bold text-[var(--ink-primary)]">
                {student.integrityScore}/100
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--surface-subtle)] px-4 py-3">
              <p className="text-[11px] text-[var(--ink-muted)]">Provas concluídas</p>
              <p className="mt-0.5 text-lg font-bold text-[var(--ink-primary)]">
                {Object.keys(student.examResults).length}
              </p>
            </div>
            <div className="rounded-2xl bg-[var(--surface-subtle)] px-4 py-3">
              <p className="text-[11px] text-[var(--ink-muted)]">Sequência ativa</p>
              <p className="mt-0.5 text-lg font-bold text-[var(--ink-primary)]">
                {student.streakDays} {student.streakDays === 1 ? 'dia' : 'dias'}
              </p>
            </div>
          </div>

          <div className="flex justify-end border-t border-[var(--border-subtle)] pt-4">
            <button
              type="submit"
              className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
            >
              Salvar alterações
            </button>
          </div>
        </form>
      )}

      {/* Aba 2: Configurações */}
      {activeTab === 'configuracoes' && (
        <div className="space-y-5">
          <form
            onSubmit={handleSaveStudySettings}
            className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6"
          >
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--ink-primary)]">Área principal</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {AREA_LIST.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleAreaPick(item.id)}
                    className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                      area === item.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-bg)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="profile-target"
                  className="block text-xs font-semibold text-[var(--ink-primary)]"
                >
                  Concurso-alvo
                </label>
                <select
                  id="profile-target"
                  value={targetConcurso}
                  onChange={(e) => setTargetConcurso(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                >
                  {areaMeta.targetConcursos.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-board"
                  className="block text-xs font-semibold text-[var(--ink-primary)]"
                >
                  Banca principal
                </label>
                <select
                  id="profile-board"
                  value={board}
                  onChange={(e) => setBoard(e.target.value as ExamBoard)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                >
                  {areaMeta.recommendedBoards.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--ink-primary)]">Nível atual</p>
              <div className="flex flex-wrap gap-2">
                {LEVEL_OPTIONS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setLevel(lvl.id)}
                    className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                      level === lvl.id
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-bg)] text-[var(--ink-secondary)] hover:border-[var(--accent-border)]'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                onClick={handleRedoDiagnostic}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
              >
                <RefreshCcw className="h-3.5 w-3.5" />
                Refazer diagnóstico inicial
              </button>

              <button
                type="submit"
                className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)]"
              >
                Salvar preferências
              </button>
            </div>
          </form>

          <SubjectInterestSelector
            area={student.area}
            selectedSubjects={student.selectedSubjects}
            onChange={(selectedSubjects) => void updateProfile({ selectedSubjects })}
            compact
          />
        </div>
      )}
    </div>
  );
}
