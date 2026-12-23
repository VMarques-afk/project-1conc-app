import { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BookMarked,
  BookOpen,
  ChevronDown,
  Compass,
  FileCheck2,
  FileText,
  LogOut,
  Menu,
  Newspaper,
  Palette,
  RefreshCcw,
  Settings,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type { StudyArea } from '../types/mvp.ts';
import { useStudentSession } from '../context/StudentSessionContext.tsx';
import { AREA_CATALOG, AREA_LIST } from '../mocks/areas.ts';
import { getExamsForArea } from '../mocks/exams.ts';
import { TutorChatWidget } from '../components/mvp/TutorChatWidget.tsx';

interface NavSubItem {
  label: string;
  description: string;
  to: string;
  badge?: string;
}

interface NavMenuConfig {
  id: string;
  label: string;
  basePath: string;
  icon: React.ComponentType<{ className?: string }>;
  windowTitle: string;
  windowSubtitle: string;
  items: NavSubItem[];
}

/**
 * LAYOUT 2 — AppLayout (Pós-login)
 * Estética calma, minimalista e focada.
 * - Top Navbar fixa com mini-janelas (hover dropdowns) para todos os módulos.
 * - Sistema de Temas Dinâmicos via `data-theme` (direito | policial | ti).
 * - Mini Chat Flutuante (Tutor IA) fixo no canto inferior direito.
 */
export function AppLayout() {
  const { student, switchArea, logout, resetOnboardingForTest } = useStudentSession();
  const location = useLocation();
  const navigate = useNavigate();

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const areaMeta = AREA_CATALOG[student.area];
  const areaExams = getExamsForArea(student.area);
  const primarySimulado = areaExams.find((e) => !e.isDiagnostic) ?? areaExams[0];

  const navMenus: NavMenuConfig[] = [
    {
      id: 'provas',
      label: 'Provas',
      basePath: '/provas',
      icon: FileCheck2,
      windowTitle: 'Central de Provas',
      windowSubtitle: `Treinos e simulados para ${areaMeta.shortName}`,
      items: [
        {
          label: 'Todas as Provas & Simulados',
          description: 'Catálogo completo filtrado para sua área e banca.',
          to: '/provas',
        },
        {
          label: 'Iniciar simulado',
          description: primarySimulado.title,
          to: `/prova/${primarySimulado.id}`,
          badge: 'Modo Foco',
        },
        {
          label: 'Refazer Mini-Teste Diagnóstico',
          description: 'Recalibre seu nível atual com análise de lacunas.',
          to: '/diagnostico',
        },
      ],
    },
    {
      id: 'editais',
      label: 'Editais',
      basePath: '/editais',
      icon: FileText,
      windowTitle: 'Radar de Editais da Área',
      windowSubtitle: `Monitoramento exclusivo de concursos em ${areaMeta.name}`,
      items: [
        {
          label: 'Todos os Editais',
          description: 'Visão consolidada de vagas, salários e cobertura.',
          to: '/editais',
        },
        {
          label: 'Editais Abertos',
          description: 'Concursos com inscrições ativas ou prova marcada.',
          to: '/editais?status=Aberto',
          badge: 'Prioridade',
        },
        {
          label: 'Previstos & Autorizados',
          description: 'Planeje o pré-edital com antecedência estratégica.',
          to: '/editais?status=Previsto',
        },
      ],
    },
    {
      id: 'materiais',
      label: 'Materiais',
      basePath: '/materiais',
      icon: BookOpen,
      windowTitle: 'Biblioteca Enxuta de Estudo',
      windowSubtitle: 'Conteúdo direto ao ponto para corrigir lacunas reais',
      items: [
        {
          label: 'Acervo Completo',
          description: 'Resumos cirúrgicos, mapas mentais e leis esquematizadas.',
          to: '/materiais',
        },
        {
          label: 'Resumos Cirúrgicos',
          description: 'Leitura de 8 a 12 min focada em incidência da banca.',
          to: '/materiais?tipo=Resumo',
        },
        {
          label: 'Mapas Mentais & Leis',
          description: 'Revisão visual rápida para fixação de véspera.',
          to: '/materiais?tipo=Mapa',
        },
      ],
    },
    {
      id: 'evolucao',
      label: 'Painel de Evolução',
      basePath: '/evolucao',
      icon: BarChart3,
      windowTitle: 'Telemetria de Evolução',
      windowSubtitle: 'Domínio por disciplina, constância e histórico disciplinar',
      items: [
        {
          label: 'Visão Geral & Constância',
          description: 'Resumo de domínio, sequência ativa e próximos passos.',
          to: '/evolucao',
        },
        {
          label: 'Desempenho por Disciplina',
          description: 'Mapa de calor das matérias mais fortes e mais frágeis.',
          to: '/evolucao?visao=disciplinas',
        },
        {
          label: 'Histórico de Provas & Penalidades',
          description: 'Registro de baterias concluídas e eventuais abandonos.',
          to: '/evolucao?visao=historico',
          badge: student.penalties.length > 0 ? `${student.penalties.length} alerta` : undefined,
        },
      ],
    },
    {
      id: 'jornal',
      label: 'Jornal da Área',
      basePath: '/jornal',
      icon: Newspaper,
      windowTitle: areaMeta.journalTitle,
      windowSubtitle: 'Mudanças de leis, decisões e bancas ligadas ao seu concurso',
      items: [
        {
          label: 'Edição Completa de Hoje',
          description: 'Manchetes, análises e atualizações da sua trilha.',
          to: '/jornal',
        },
        {
          label: 'Legislação & Jurisprudência',
          description: 'Mudanças normativas e decisões que caem em prova.',
          to: '/jornal?secao=Legislação',
        },
        {
          label: 'Bancas & Tendências',
          description: 'Como as bancas estão cobrando os temas recentes.',
          to: '/jornal?secao=Bancas',
        },
      ],
    },
    {
      id: 'erros',
      label: 'Caderno de Erros',
      basePath: '/caderno-de-erros',
      icon: BookMarked,
      windowTitle: 'Caderno de Erros & Lacunas',
      windowSubtitle: 'Transforme cada alternativa errada em ponto garantido',
      items: [
        {
          label: 'Todas as Lacunas',
          description: 'Lista completa de erros classificados por causa raiz.',
          to: '/caderno-de-erros',
        },
        {
          label: 'Erros Críticos (Revisar Hoje)',
          description: 'Pontos com alta chance de reincidência na prova.',
          to: '/caderno-de-erros?status=Crítico',
          badge: 'Foco',
        },
        {
          label: 'Em Revisão Espaçada',
          description: 'Lacunas em consolidação no ciclo de memória.',
          to: '/caderno-de-erros?status=Em+Revisão',
        },
      ],
    },
  ];

  const handleAreaChange = (newArea: StudyArea) => {
    switchArea(newArea);
    setAccountOpen(false);
  };

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  const handleRedoOnboarding = () => {
    resetOnboardingForTest();
    setAccountOpen(false);
    navigate('/onboarding');
  };

  return (
    <div className="min-h-screen bg-[var(--surface-bg)] text-[var(--ink-primary)]">
      {/* Top Navbar Fixa */}
      <header className="fixed inset-x-0 top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Marca */}
          <Link to="/evolucao" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-xs transition-colors">
              <Compass className="h-4 w-4" />
            </span>
            <div className="hidden leading-tight sm:block">
              <span className="text-sm font-bold tracking-tight text-[var(--ink-primary)]">
                1Conc
              </span>
              <span className="block text-[10px] font-medium text-[var(--accent)]">
                {areaMeta.shortName} • {student.board}
              </span>
            </div>
          </Link>

          {/* Menus Desktop com Mini-Janelas (Hover Dropdowns) */}
          <nav
            aria-label="Navegação principal"
            className="hidden h-full items-center gap-0.5 lg:flex"
          >
            {navMenus.map((menu) => {
              const Icon = menu.icon;
              const isActive = location.pathname.startsWith(menu.basePath);
              const isOpen = openMenuId === menu.id;

              return (
                <div
                  key={menu.id}
                  className="relative flex h-full items-center"
                  onMouseEnter={() => setOpenMenuId(menu.id)}
                  onMouseLeave={() => setOpenMenuId((prev) => (prev === menu.id ? null : prev))}
                >
                  <Link
                    to={menu.basePath}
                    onClick={() => setOpenMenuId(null)}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{menu.label}</span>
                    <ChevronDown
                      className={`h-3 w-3 opacity-60 transition-transform duration-150 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </Link>

                  {/* Mini-janela flutuante (Hover Dropdown) */}
                  {isOpen && (
                    <div className="absolute left-0 top-[calc(100%-6px)] w-[330px] pt-2">
                      <div className="animate-dropdown-enter overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-xl shadow-black/8">
                        <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]/80 px-4 py-3">
                          <p className="text-xs font-semibold text-[var(--ink-primary)]">
                            {menu.windowTitle}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                            {menu.windowSubtitle}
                          </p>
                        </div>

                        <div className="p-2">
                          {menu.items.map((item) => (
                            <Link
                              key={item.to + item.label}
                              to={item.to}
                              onClick={() => setOpenMenuId(null)}
                              className="group flex items-start justify-between gap-2 rounded-xl px-3 py-2.5 transition-colors hover:bg-[var(--accent-soft)]/70"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-ink)]">
                                    {item.label}
                                  </span>
                                  {item.badge && (
                                    <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-ink)]">
                                      {item.badge}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] leading-snug text-[var(--ink-muted)]">
                                  {item.description}
                                </p>
                              </div>
                              <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-0 transition group-hover:text-[var(--accent)] group-hover:opacity-100" />
                            </Link>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Ações à direita: Seletor rápido de Tema/Área + Conta */}
          <div className="flex items-center gap-2">
            {/* Indicador de Penalidade se existir */}
            {student.penalties.length > 0 && (
              <Link
                to="/evolucao?visao=historico"
                title="Penalidades registradas por abandono de prova"
                className="hidden items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 xl:inline-flex"
              >
                <AlertTriangle className="h-3 w-3" />
                {student.penalties.length}{' '}
                {student.penalties.length === 1 ? 'penalidade' : 'penalidades'}
              </Link>
            )}

            {/* Menu Conta & Tema Dinâmico */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:border-[var(--accent-border)]"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--accent)] text-[11px] font-bold text-white">
                  {student.name.charAt(0).toUpperCase()}
                </span>
                <span className="hidden max-w-[110px] truncate sm:inline">
                  {student.name.split(' ')[0]}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
              </button>

              {accountOpen && (
                <div className="animate-dropdown-enter absolute right-0 mt-2 w-72 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-xl">
                  {/* Mini card do usuário */}
                  <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-sm font-bold text-white">
                        {student.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[var(--ink-primary)]">
                          {student.name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--ink-muted)]">
                          {student.email}
                        </p>
                      </div>
                    </div>
                    <p className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {student.targetConcurso}
                    </p>
                  </div>

                  {/* Atalhos principais da conta */}
                  <div className="border-b border-[var(--border-subtle)] p-2">
                    <Link
                      to="/perfil"
                      onClick={() => setAccountOpen(false)}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ink-primary)] transition hover:bg-[var(--accent-soft)]/70"
                    >
                      <User className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Perfil e informações pessoais
                    </Link>
                    <Link
                      to="/perfil?aba=configuracoes"
                      onClick={() => setAccountOpen(false)}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--ink-primary)] transition hover:bg-[var(--accent-soft)]/70"
                    >
                      <Settings className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Configurações
                    </Link>
                  </div>

                  {/* Troca rápida de Área */}
                  <div className="border-b border-[var(--border-subtle)] px-4 py-3">
                    <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--ink-muted)] uppercase">
                      <Palette className="h-3.5 w-3.5 text-[var(--accent)]" />
                      Trocar área
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {AREA_LIST.map((area) => {
                        const selected = student.area === area.id;
                        return (
                          <button
                            key={area.id}
                            type="button"
                            onClick={() => handleAreaChange(area.id)}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                              selected
                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                                : 'border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {area.shortName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-2">
                    <button
                      type="button"
                      onClick={handleRedoOnboarding}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-[var(--ink-secondary)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                    >
                      <RefreshCcw className="h-3.5 w-3.5" />
                      Refazer diagnóstico inicial
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-600 transition hover:bg-red-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sair da conta
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Botão Mobile */}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="rounded-xl border border-[var(--border-subtle)] p-2 text-[var(--ink-secondary)] lg:hidden"
              aria-label="Abrir menu"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Drawer Mobile */}
        {mobileOpen && (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-4 lg:hidden">
            <div className="grid gap-1">
              {navMenus.map((menu) => {
                const Icon = menu.icon;
                return (
                  <Link
                    key={menu.id}
                    to={menu.basePath}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--accent-soft)]"
                  >
                    <Icon className="h-4 w-4 text-[var(--accent)]" />
                    {menu.label}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Conteúdo principal com respiro da navbar fixa */}
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-24 sm:px-6">
        <Outlet />
      </main>

      {/* Mini Chat Flutuante (Tutor IA) */}
      <TutorChatWidget />
    </div>
  );
}
