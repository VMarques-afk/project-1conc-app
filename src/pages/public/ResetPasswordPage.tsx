import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Compass, Lock } from 'lucide-react';
import { updateUserPassword } from '../../services/cloudSyncService.ts';

function readRecoveryTokenFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const hash = window.location.hash.replace(/^#/, '');
  const hashParams = new URLSearchParams(hash);
  const fromHash = hashParams.get('access_token');
  if (fromHash) return fromHash;

  const queryParams = new URLSearchParams(window.location.search);
  return queryParams.get('access_token') || '';
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const recoveryToken = useMemo(() => readRecoveryTokenFromUrl(), []);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (password.length < 6) {
      setErrorMsg('A nova senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('As senhas digitadas não coincidem.');
      return;
    }

    setIsLoading(true);
    try {
      await updateUserPassword(recoveryToken, password);
      setSuccess(true);
      window.setTimeout(() => {
        navigate('/login', { replace: true });
      }, 2000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível redefinir sua senha.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--surface-bg)] px-6 py-12">
      <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 shadow-sm">
        <div className="flex items-center justify-between">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao login
          </Link>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white">
            <Compass className="h-4 w-4" />
          </span>
        </div>

        <h1 className="font-editorial mt-6 text-2xl text-[var(--ink-primary)]">
          Criar nova senha
        </h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Escolha uma senha forte com pelo menos 6 caracteres.
        </p>

        {!recoveryToken && !success ? (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Link de recuperação inválido ou expirado. Volte ao login e clique em “Esqueci minha
                senha” para receber um novo.
              </span>
            </div>
            <Link
              to="/login"
              className="flex w-full justify-center rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              Ir para o login
            </Link>
          </div>
        ) : success ? (
          <div className="mt-6 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Senha atualizada com sucesso! Redirecionando para o login...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="new-password"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Nova senha
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  id="new-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] py-2.5 pl-10 pr-4 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="confirm-password"
                className="block text-xs font-semibold text-[var(--ink-primary)]"
              >
                Confirmar nova senha
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  id="confirm-password"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-bg)] py-2.5 pl-10 pr-4 text-sm text-[var(--ink-primary)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-xl bg-[var(--accent)] px-4 py-3 text-xs font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {isLoading ? 'Salvando...' : 'Salvar nova senha'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
