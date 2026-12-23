import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Compass, Lock, Mail, Sparkles } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { MOTIVATIONAL_QUOTES } from '../../mocks/motivationalQuotes.ts';

/**
 * Rota /login — Split-Screen
 * Esquerda: Formulário limpo de Login/Senha + acessos rápidos de demonstração.
 * Direita: Painel fluido e sutilmente animado exibindo frases motivacionais sobre constância.
 */
export function LoginPage() {
  const { login } = useStudentSession();
  const navigate = useNavigate();

  const [email, setEmail] = useState('mariana.silva@1conc.com.br');
  const [password, setPassword] = useState('••••••••••••');
  const [quoteIndex, setQuoteIndex] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setQuoteIndex((prev) => (prev + 1) % MOTIVATIONAL_QUOTES.length);
    }, 7500);
    return () => window.clearInterval(interval);
  }, []);

  const currentQuote = MOTIVATIONAL_QUOTES[quoteIndex];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const { redirectTo } = login({ email });
    navigate(redirectTo, { replace: true });
  };

  const handleQuickDemoWorkspace = () => {
    const { redirectTo } = login({
      email: email || 'aluno.demo@1conc.com.br',
      skipOnboardingForDemo: true,
    });
    navigate(redirectTo, { replace: true });
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Lado Esquerdo: Formulário de Autenticação */}
      <div className="flex flex-col justify-between bg-[var(--surface-card)] px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para início
          </Link>

          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
              <Compass className="h-3.5 w-3.5" />
            </span>
            <span className="text-sm font-bold text-[var(--ink-primary)]">1Conc</span>
          </div>
        </div>

        <div className="mx-auto my-12 w-full max-w-md">
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
              Acesso do Estudante
            </p>
            <h1 className="font-editorial text-3xl text-[var(--ink-primary)]">
              Entre no seu ambiente de foco
            </h1>
            <p className="text-sm text-[var(--ink-secondary)]">
              No primeiro acesso, você configura sua área, banca e realiza o Mini-Teste Diagnóstico.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div className="space-y-1.5">
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] py-3 pl-10 pr-4 text-sm text-[var(--ink-primary)] transition focus:border-[var(--accent)] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[var(--accent-ring)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[var(--ink-primary)]"
                >
                  Senha
                </label>
                <span className="text-[11px] text-[var(--ink-muted)]">MVP com autenticação mockada</span>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] py-3 pl-10 pr-4 text-sm text-[var(--ink-primary)] transition focus:border-[var(--accent)] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[var(--accent-ring)]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)]"
            >
              Entrar e Iniciar Jornada
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Atalho útil de demonstração para explorar direto o AppLayout */}
          <div className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  Exploração rápida do MVP
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  Pular onboarding/diagnóstico e abrir direto o Painel de Evolução.
                </p>
              </div>
              <button
                type="button"
                onClick={handleQuickDemoWorkspace}
                className="shrink-0 rounded-lg border border-[var(--accent-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-soft)]"
              >
                Abrir Painel
              </button>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-[var(--ink-muted)]">
          Ambiente preparado para integração futura com Supabase Auth + RLS.
        </p>
      </div>

      {/* Lado Direito: Painel Fluido com Frases sobre Constância */}
      <div className="relative hidden overflow-hidden bg-[var(--accent)] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        {/* Formas orgânicas com animação sutil e calma */}
        <div
          aria-hidden="true"
          className="animate-subtle-drift pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/8 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="animate-subtle-drift pointer-events-none absolute -bottom-32 -left-20 h-[420px] w-[420px] rounded-full bg-black/15 blur-3xl"
          style={{ animationDelay: '-7s' }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-medium backdrop-blur-xs">
            <Sparkles className="h-3.5 w-3.5" />
            Constância nos Estudos
          </span>
          <span className="text-xs text-white/70">
            {String(quoteIndex + 1).padStart(2, '0')} /{' '}
            {String(MOTIVATIONAL_QUOTES.length).padStart(2, '0')}
          </span>
        </div>

        {/* Frase animada */}
        <div className="relative z-10 my-auto max-w-lg">
          <div key={currentQuote.id} className="animate-quote-reveal space-y-6">
            <p className="text-xs font-semibold tracking-[0.18em] text-white/65 uppercase">
              {currentQuote.context}
            </p>
            <blockquote className="font-editorial text-3xl leading-[1.35] font-normal text-white">
              “{currentQuote.text}”
            </blockquote>
            <p className="text-sm font-medium text-white/80">— {currentQuote.author}</p>
          </div>
        </div>

        {/* Controles discretos de seleção de frase */}
        <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-6">
          <div className="flex items-center gap-2">
            {MOTIVATIONAL_QUOTES.map((quote, idx) => (
              <button
                key={quote.id}
                type="button"
                onClick={() => setQuoteIndex(idx)}
                aria-label={`Ver frase ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === quoteIndex ? 'w-10 bg-white' : 'w-2.5 bg-white/30 hover:bg-white/55'
                }`}
              />
            ))}
          </div>
          <p className="text-xs text-white/70">Disciplina diária supera intensidade eventual</p>
        </div>
      </div>
    </div>
  );
}
