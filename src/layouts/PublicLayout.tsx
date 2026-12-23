import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowRight, Compass } from 'lucide-react';
import { useStudentSession } from '../context/StudentSessionContext.tsx';

/**
 * LAYOUT 1 — PublicLayout
 * Isola completamente a experiência pública (/ e /login) do ambiente autenticado.
 * Não carrega Top Navbar de estudos nem Tutor IA flutuante.
 */
export function PublicLayout() {
  const location = useLocation();
  const { isAuthenticated } = useStudentSession();
  const isLoginRoute = location.pathname === '/login';

  if (isLoginRoute) {
    return (
      <div className="min-h-screen bg-[var(--surface-bg)] text-[var(--ink-primary)]">
        <Outlet />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--surface-bg)] text-[var(--ink-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--surface-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-xs">
              <Compass className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <span className="text-sm font-bold tracking-tight text-[var(--ink-primary)]">
                1Conc
              </span>
              <span className="ml-1.5 rounded-md bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-ink)]">
                Adaptativo
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-7 text-sm text-[var(--ink-secondary)] md:flex">
            <a href="#beneficios" className="transition hover:text-[var(--ink-primary)]">
              Método
            </a>
            <a href="#modo-prova" className="transition hover:text-[var(--ink-primary)]">
              Modo Prova
            </a>
            <a href="#jornal-filtrado" className="transition hover:text-[var(--ink-primary)]">
              Jornal da Área
            </a>
            <a href="#diagnostico" className="transition hover:text-[var(--ink-primary)]">
              Diagnóstico
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              to={isAuthenticated ? '/evolucao' : '/login'}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
            >
              {isAuthenticated ? 'Voltar aos Estudos' : 'Entrar na Plataforma'}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 py-8 text-xs text-[var(--ink-muted)] sm:flex-row">
          <p>© {new Date().getFullYear()} 1Conc — Estudo adaptativo sem ruído para concursos públicos.</p>
          <div className="flex items-center gap-5">
            <span>Foco sem distrações</span>
            <span>•</span>
            <span>Jornal Filtrado por Área</span>
            <span>•</span>
            <Link to="/login" className="font-medium text-[var(--accent)] hover:underline">
              Acesso do Aluno
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
