import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useStudentSession } from '../context/StudentSessionContext.tsx';

/**
 * Garante que apenas alunos autenticados acessem a rota.
 */
export function RequireAuth() {
  const { isAuthenticated } = useStudentSession();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}

/**
 * Garante que o fluxo obrigatório de primeiro acesso foi concluído:
 * 1) /onboarding (Área, Banca e Nível)
 * 2) /diagnostico (Mini-Teste Diagnóstico obrigatório)
 */
export function RequireOnboarded() {
  const { isAuthenticated, student } = useStudentSession();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (!student.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }

  if (!student.diagnosticCompleted) {
    return <Navigate to="/diagnostico" replace />;
  }

  return <Outlet />;
}

/**
 * Evita que usuário autenticado volte para /login sem intenção.
 */
export function RedirectIfAuthenticated({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, student } = useStudentSession();

  if (isAuthenticated) {
    if (!student.onboardingCompleted) return <Navigate to="/onboarding" replace />;
    if (!student.diagnosticCompleted) return <Navigate to="/diagnostico" replace />;
    return <Navigate to="/evolucao" replace />;
  }

  return <>{children}</>;
}
