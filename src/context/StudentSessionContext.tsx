import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  AbandonmentPenaltyRecord,
  ExamBoard,
  ExamSubmissionResult,
  StudentLevel,
  StudentProfile,
  StudyArea,
} from '../types/mvp.ts';
import { AREA_CATALOG } from '../mocks/areas.ts';

const STORAGE_KEY = '1conc_mvp_session_v1';

interface PersistedSession {
  isAuthenticated: boolean;
  student: StudentProfile;
}

const DEFAULT_STUDENT: StudentProfile = {
  name: 'Candidato 1Conc',
  email: 'aluno@1conc.com.br',
  area: 'direito',
  targetConcurso: AREA_CATALOG.direito.targetConcursos[0],
  board: 'FGV',
  level: 'intermediario',
  onboardingCompleted: false,
  diagnosticCompleted: false,
  streakDays: 12,
  penalties: [],
  examResults: {},
};

function loadInitialSession(): PersistedSession {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { isAuthenticated: false, student: DEFAULT_STUDENT };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    return {
      isAuthenticated: Boolean(parsed.isAuthenticated),
      student: {
        ...DEFAULT_STUDENT,
        ...(parsed.student ?? {}),
        penalties: Array.isArray(parsed.student?.penalties)
          ? parsed.student.penalties
          : [],
        examResults:
          parsed.student?.examResults && typeof parsed.student.examResults === 'object'
            ? parsed.student.examResults
            : {},
      },
    };
  } catch {
    return { isAuthenticated: false, student: DEFAULT_STUDENT };
  }
}

interface OnboardingPayload {
  area: StudyArea;
  targetConcurso: string;
  board: ExamBoard;
  level: StudentLevel;
}

interface LoginOptions {
  email: string;
  name?: string;
  skipOnboardingForDemo?: boolean;
  presetArea?: StudyArea;
}

interface StudentSessionContextValue {
  isAuthenticated: boolean;
  student: StudentProfile;
  login: (options: LoginOptions) => { redirectTo: string };
  logout: () => void;
  completeOnboarding: (payload: OnboardingPayload) => void;
  switchArea: (area: StudyArea) => void;
  recordExamSubmission: (result: ExamSubmissionResult) => void;
  recordAbandonmentPenalty: (
    payload: Omit<AbandonmentPenaltyRecord, 'id' | 'abandonedAt' | 'penaltyPoints'>
  ) => AbandonmentPenaltyRecord;
  resetOnboardingForTest: () => void;
}

const StudentSessionContext = createContext<StudentSessionContextValue | null>(null);

export function StudentSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<PersistedSession>(loadInitialSession);

  // Sincroniza o sistema de temas dinâmicos via atributo `data-theme` no root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', session.student.area);
  }, [session.student.area]);

  // Persiste sessão mockada no localStorage para manter continuidade entre recarregamentos
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Ignora erro de cota em modo privado
    }
  }, [session]);

  const login = useCallback((options: LoginOptions) => {
    const cleanEmail = options.email.trim() || 'aluno@1conc.com.br';
    const inferredName =
      options.name?.trim() ||
      cleanEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

    const area: StudyArea = options.presetArea ?? session.student.area ?? 'direito';
    const shouldSkip = Boolean(options.skipOnboardingForDemo);

    setSession((prev) => ({
      isAuthenticated: true,
      student: {
        ...prev.student,
        email: cleanEmail,
        name: inferredName,
        area,
        targetConcurso: options.presetArea
          ? AREA_CATALOG[area].targetConcursos[0]
          : prev.student.targetConcurso,
        onboardingCompleted: shouldSkip ? true : prev.student.onboardingCompleted,
        diagnosticCompleted: shouldSkip ? true : prev.student.diagnosticCompleted,
      },
    }));

    if (shouldSkip) {
      return { redirectTo: '/evolucao' };
    }
    if (!session.student.onboardingCompleted) {
      return { redirectTo: '/onboarding' };
    }
    if (!session.student.diagnosticCompleted) {
      return { redirectTo: '/diagnostico' };
    }
    return { redirectTo: '/evolucao' };
  }, [session.student.area, session.student.diagnosticCompleted, session.student.onboardingCompleted]);

  const logout = useCallback(() => {
    setSession((prev) => ({
      ...prev,
      isAuthenticated: false,
    }));
  }, []);

  const completeOnboarding = useCallback((payload: OnboardingPayload) => {
    setSession((prev) => ({
      ...prev,
      student: {
        ...prev.student,
        area: payload.area,
        targetConcurso: payload.targetConcurso,
        board: payload.board,
        level: payload.level,
        onboardingCompleted: true,
      },
    }));
  }, []);

  const switchArea = useCallback((area: StudyArea) => {
    setSession((prev) => ({
      ...prev,
      student: {
        ...prev.student,
        area,
        targetConcurso: AREA_CATALOG[area].targetConcursos[0],
        board: AREA_CATALOG[area].recommendedBoards[0],
      },
    }));
  }, []);

  const recordExamSubmission = useCallback((result: ExamSubmissionResult) => {
    setSession((prev) => ({
      ...prev,
      student: {
        ...prev.student,
        diagnosticCompleted: result.isDiagnostic
          ? true
          : prev.student.diagnosticCompleted,
        examResults: {
          ...prev.student.examResults,
          [result.examId]: result,
        },
      },
    }));
  }, []);

  const recordAbandonmentPenalty = useCallback(
    (
      payload: Omit<AbandonmentPenaltyRecord, 'id' | 'abandonedAt' | 'penaltyPoints'>
    ): AbandonmentPenaltyRecord => {
      const record: AbandonmentPenaltyRecord = {
        ...payload,
        id: `pen-${Date.now()}`,
        abandonedAt: new Date().toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        penaltyPoints: -15,
      };

      setSession((prev) => ({
        ...prev,
        student: {
          ...prev.student,
          penalties: [record, ...prev.student.penalties],
        },
      }));

      return record;
    },
    []
  );

  const resetOnboardingForTest = useCallback(() => {
    setSession((prev) => ({
      ...prev,
      student: {
        ...prev.student,
        onboardingCompleted: false,
        diagnosticCompleted: false,
      },
    }));
  }, []);

  const value = useMemo<StudentSessionContextValue>(
    () => ({
      isAuthenticated: session.isAuthenticated,
      student: session.student,
      login,
      logout,
      completeOnboarding,
      switchArea,
      recordExamSubmission,
      recordAbandonmentPenalty,
      resetOnboardingForTest,
    }),
    [
      session.isAuthenticated,
      session.student,
      login,
      logout,
      completeOnboarding,
      switchArea,
      recordExamSubmission,
      recordAbandonmentPenalty,
      resetOnboardingForTest,
    ]
  );

  return (
    <StudentSessionContext.Provider value={value}>
      {children}
    </StudentSessionContext.Provider>
  );
}

export function useStudentSession(): StudentSessionContextValue {
  const ctx = useContext(StudentSessionContext);
  if (!ctx) {
    throw new Error('useStudentSession deve ser usado dentro de StudentSessionProvider');
  }
  return ctx;
}
