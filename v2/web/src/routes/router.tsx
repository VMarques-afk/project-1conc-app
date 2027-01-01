import { Navigate, createBrowserRouter } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout.tsx';
import { AppLayout } from '../layouts/AppLayout.tsx';
import { ExamFocusLayout } from '../layouts/ExamFocusLayout.tsx';
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequireOnboarded,
} from './RouteGuards.tsx';
import { LandingPage } from '../pages/public/LandingPage.tsx';
import { LoginPage } from '../pages/public/LoginPage.tsx';
import { OnboardingWizardPage } from '../pages/onboarding/OnboardingWizardPage.tsx';
import { ExamRunnerPage } from '../pages/exam/ExamRunnerPage.tsx';
import { ExamResultPage } from '../pages/exam/ExamResultPage.tsx';
import { EvolutionDashboardPage } from '../pages/app/EvolutionDashboardPage.tsx';
import { StudyPage } from '../pages/app/StudyPage.tsx';
import { FirstPlanPage, StudyPlanPage } from '../pages/app/StudyPlanPage.tsx';
import { TrailPage } from '../pages/app/TrailPage.tsx';
import { LessonPage } from '../pages/app/LessonPage.tsx';
import { PlacementPage } from '../pages/app/PlacementPage.tsx';
import { AdminAgentsPage } from '../pages/app/AdminAgentsPage.tsx';
import { AdminLivePage } from '../pages/app/AdminLivePage.tsx';
import { AdminPastExamsPage } from '../pages/app/AdminPastExamsPage.tsx';
import { ExamsListPage } from '../pages/app/ExamsListPage.tsx';
import { EditaisPage } from '../pages/app/EditaisPage.tsx';
import { MaterialsPage } from '../pages/app/MaterialsPage.tsx';
import { AreaJournalPage } from '../pages/app/AreaJournalPage.tsx';
import { ErrorNotebookPage } from '../pages/app/ErrorNotebookPage.tsx';
import { EssayStudioPage } from '../pages/app/EssayStudioPage.tsx';
import { AdminReviewPage } from '../pages/app/AdminReviewPage.tsx';
import { ProfileSettingsPage } from '../pages/app/ProfileSettingsPage.tsx';

/**
 * Roteamento principal com 3 Layouts Estritamente Isolados:
 * 1) PublicLayout    → / e /login
 * 2) ExamFocusLayout → /diagnostico e /prova/:id (zero navbar, zero chat, modal punitivo)
 * 3) AppLayout       → /evolucao, /provas, /editais, /materiais, /jornal, /caderno-de-erros, /prova/:id/resultado
 */
export const appRouter = createBrowserRouter([
  // 1. LAYOUT PÚBLICO ISOLADO
  {
    element: <PublicLayout />,
    children: [
      {
        path: '/',
        element: <LandingPage />,
      },
      {
        path: '/login',
        element: (
          <RedirectIfAuthenticated>
            <LoginPage />
          </RedirectIfAuthenticated>
        ),
      },
      {
        path: '/redefinir-senha',
        // Senhas desativadas por enquanto; a tela continua em ResetPasswordPage.tsx.
        element: <Navigate to="/login" replace />,
      },
    ],
  },

  // 2. ROTAS AUTENTICADAS ISOLADAS (Onboarding & Modo Prova Blindado)
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/onboarding',
        element: <OnboardingWizardPage />,
      },
      {
        path: '/plano-inicial',
        element: <FirstPlanPage />,
      },
      {
        element: <ExamFocusLayout />,
        children: [
          {
            path: '/diagnostico',
            element: <ExamRunnerPage mode="diagnostico" />,
          },
          {
            path: '/prova/:id',
            element: <ExamRunnerPage mode="prova" />,
          },
        ],
      },
    ],
  },

  // 3. LAYOUT PÓS-LOGIN (AppLayout com Top Navbar Hover + Temas Dinâmicos + Tutor IA)
  {
    element: <RequireOnboarded />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            path: '/evolucao',
            element: <EvolutionDashboardPage />,
          },
          {
            path: '/estudos',
            element: <StudyPage />,
          },
          {
            path: '/estudos/plano',
            element: <StudyPlanPage />,
          },
          {
            path: '/estudos/trilha',
            element: <TrailPage />,
          },
          {
            path: '/estudos/aula',
            element: <LessonPage />,
          },
          {
            path: '/estudos/nivelamento',
            element: <PlacementPage />,
          },
          {
            path: '/admin/painel',
            element: <AdminLivePage />,
          },
          {
            path: '/admin/agentes',
            element: <AdminAgentsPage />,
          },
          {
            path: '/admin/provas-antigas',
            element: <AdminPastExamsPage />,
          },
          {
            path: '/dashboard',
            element: <Navigate to="/evolucao" replace />,
          },
          {
            path: '/provas',
            element: <ExamsListPage />,
          },
          {
            path: '/redacao',
            element: <EssayStudioPage />,
          },
          {
            path: '/prova/:id/resultado',
            element: <ExamResultPage />,
          },
          {
            path: '/editais',
            element: <EditaisPage />,
          },
          {
            path: '/materiais',
            element: <MaterialsPage />,
          },
          {
            path: '/jornal',
            element: <AreaJournalPage />,
          },
          {
            path: '/caderno-de-erros',
            element: <ErrorNotebookPage />,
          },
          {
            path: '/admin',
            element: <AdminReviewPage />,
          },
          {
            path: '/perfil',
            element: <ProfileSettingsPage />,
          },
        ],
      },
    ],
  },

  // Fallback seguro
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);
