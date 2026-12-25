import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Compass, Lock, Mail, Sparkles } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import {
  authenticateCloudCandidate,
  EmailConfirmationRequiredError,
  requestPasswordReset,
} from '../../services/cloudSyncService.ts';
import { MOTIVATIONAL_QUOTES } from '../../mocks/motivationalQuotes.ts';

/**
 * Rota /login — Split-Screen com Supabase Auth Real (isolamento RLS por aluno)
 */
export function LoginPage() {
  const { login } = useStudentSession();
  const navigate = useNavigate();

  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setQuoteIndex((prev) => (prev + 1) % MOTIVATIONAL_QUOTES.length);
    }, 7500);
    return () => window.clearInterval(interval);
  }, []);

  const currentQuote = MOTIVATIONAL_QUOTES[quoteIndex];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setIsLoading(true);
    try {
      if (authMode === 'reset') {
        await requestPasswordReset(email);
        setInfoMsg(
          'Se este e-mail estiver cadastrado, enviamos um link para você criar uma nova senha.'
        );
        return;
      }

      const cloudSession = await authenticateCloudCandidate(email, password, authMode);
      const { redirectTo } = await login({
        userId: cloudSession.userId,
        email: cloudSession.email,
      });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof EmailConfirmationRequiredError) {
        setInfoMsg(err.message);
        setAuthMode('signin');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Não foi possível entrar agora.');
      }
    } finally {
      setIsLoading(false);
    }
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
            <div className="flex gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className={`flex-1 rounded-lg py-2 transition ${
                  authMode === 'signin'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Entrar na conta
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className={`flex-1 rounded-lg py-2 transition ${
                  authMode === 'signup'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                Criar conta
              </button>
            </div>

            {infoMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{infoMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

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

            {authMode !== 'reset' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-[var(--ink-primary)]"
                  >
                    Senha
                  </label>
                  {authMode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('reset');
                        setErrorMsg('');
                        setInfoMsg('');
                      }}
                      className="text-xs font-medium text-[var(--accent)] hover:underline"
                    >
                      Esqueci minha senha
                    </button>
                  )}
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
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {isLoading
                ? 'Aguarde...'
                : authMode === 'reset'
                  ? 'Enviar link de redefinição'
                  : authMode === 'signup'
                    ? 'Criar conta'
                    : 'Entrar'}
              <ArrowRight className="h-4 w-4" />
            </button>

            {authMode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setErrorMsg('');
                  setInfoMsg('');
                }}
                className="w-full text-center text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                Voltar para o login
              </button>
            )}
          </form>
        </div>

        <p className="text-[11px] text-[var(--ink-muted)]">
          Foco diário na sua aprovação.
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
