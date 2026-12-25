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
  ExamKind,
  ExamSubmissionResult,
  StudentLevel,
  StudentProfile,
  StudyArea,
} from '../types/mvp.ts';
import { AREA_CATALOG } from '../mocks/areas.ts';
import {
  getCloudAuthSession,
  signOutCloudSession,
} from '../services/cloudSyncService.ts';
import {
  fetchStudentProfileFromCloud,
  recordExamAbandonmentToCloud,
  recordExamCompletionToCloud,
  upsertStudentProfileToCloud,
} from '../services/studentProfileSync.ts';
import { prefetchInstantQuestionBank } from '../services/instantQuestionBank.ts';

const STORAGE_PREFIX = '1conc_mvp_session_v2_';

function storageKeyForUser(userId?: string): string {
  return `${STORAGE_PREFIX}${userId || 'local_demo'}`;
}

interface PersistedSession {
  isAuthenticated: boolean;
  student: StudentProfile;
}

const DEFAULT_STUDENT: StudentProfile = {
  userId: undefined,
  name: 'Candidato 1Conc',
  email: 'aluno@1conc.com.br',
  area: 'direito',
  targetConcurso: AREA_CATALOG.direito.targetConcursos[0],
  board: 'FGV',
  level: 'intermediario',
  selectedSubjects: [],
  onboardingCompleted: false,
  diagnosticCompleted: false,
  streakDays: 1,
  integrityScore: 100,
  penalties: [],
  examResults: {},
};

function loadSessionByUserId(userId?: string): PersistedSession {
  try {
    const raw = localStorage.getItem(storageKeyForUser(userId));
    if (!raw) {
      return { isAuthenticated: false, student: { ...DEFAULT_STUDENT, userId } };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    return {
      isAuthenticated: Boolean(parsed.isAuthenticated),
      student: {
        ...DEFAULT_STUDENT,
        ...(parsed.student ?? {}),
        userId: userId ?? parsed.student?.userId,
        selectedSubjects: Array.isArray(parsed.student?.selectedSubjects)
          ? parsed.student.selectedSubjects
          : [],
        integrityScore:
          typeof parsed.student?.integrityScore === 'number'
            ? Math.max(0, Math.min(100, parsed.student.integrityScore))
            : 100,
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
    return { isAuthenticated: false, student: { ...DEFAULT_STUDENT, userId } };
  }
}

interface OnboardingPayload {
  area: StudyArea;
  targetConcurso: string;
  board: ExamBoard;
  level: StudentLevel;
  selectedSubjects?: string[];
}

interface LoginOptions {
  userId?: string;
  email: string;
  name?: string;
  skipOnboardingForDemo?: boolean;
  presetArea?: StudyArea;
}

interface StudentSessionContextValue {
  isAuthenticated: boolean;
  student: StudentProfile;
  login: (options: LoginOptions) => Promise<{ redirectTo: string }>;
  logout: () => void;
  completeOnboarding: (payload: OnboardingPayload) => void;
  switchArea: (area: StudyArea) => void;
  updateSelectedSubjects: (subjects: string[]) => void;
  updateProfileInfo: (
    patch: Partial<
      Pick<
        StudentProfile,
        'name' | 'area' | 'targetConcurso' | 'board' | 'level' | 'selectedSubjects'
      >
    >
  ) => void;
  recordExamSubmission: (result: ExamSubmissionResult, examKind?: ExamKind) => void;
  recordAbandonmentPenalty: (
    payload: Omit<AbandonmentPenaltyRecord, 'id' | 'abandonedAt' | 'penaltyPoints'>,
    examKind?: ExamKind
  ) => AbandonmentPenaltyRecord;
  resetOnboardingForTest: () => void;
}

const StudentSessionContext = createContext<StudentSessionContextValue | null>(null);

export function StudentSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<PersistedSession>(() => {
    const cloudSession = getCloudAuthSession();
    return loadSessionByUserId(cloudSession?.userId);
  });

  // Sincroniza o sistema de temas dinâmicos via atributo `data-theme` no root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', session.student.area);
  }, [session.student.area]);

  // Isola o cache local ESTRITAMENTE por user_id (trocar de conta nunca mistura dados!)
  useEffect(() => {
    try {
      const key = storageKeyForUser(session.student.userId);
      localStorage.setItem(key, JSON.stringify(session));
    } catch {
      // Ignora erro de cota em modo privado
    }
  }, [session]);

  // Quando há sessão real no Supabase, hidrata o perfil isolado da nuvem (RLS)
  useEffect(() => {
    const cloudSession = getCloudAuthSession();
    if (!cloudSession?.userId || !session.isAuthenticated) return;

    let cancelled = false;
    fetchStudentProfileFromCloud().then((remoteProfile) => {
      if (cancelled || !remoteProfile) return;
      setSession((prev) => ({
        ...prev,
        student: {
          ...prev.student,
          ...remoteProfile,
          userId: cloudSession.userId,
        },
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [session.isAuthenticated]);

  const login = useCallback(async (options: LoginOptions) => {
    const cleanEmail = options.email.trim() || 'aluno@1conc.com.br';
    const inferredName =
      options.name?.trim() ||
      cleanEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

    const storedForUser = loadSessionByUserId(options.userId);
    const remoteProfile = options.userId
      ? await fetchStudentProfileFromCloud()
      : null;

    const mergedStudent: StudentProfile = {
      ...storedForUser.student,
      ...(remoteProfile ?? {}),
      userId: options.userId,
      email: cleanEmail,
      name: remoteProfile?.name || storedForUser.student.name || inferredName,
      area: options.presetArea ?? remoteProfile?.area ?? storedForUser.student.area ?? 'direito',
      onboardingCompleted: options.skipOnboardingForDemo
        ? true
        : Boolean(remoteProfile?.onboardingCompleted ?? storedForUser.student.onboardingCompleted),
      diagnosticCompleted: options.skipOnboardingForDemo
        ? true
        : Boolean(remoteProfile?.diagnosticCompleted ?? storedForUser.student.diagnosticCompleted),
    };

    if (options.presetArea) {
      mergedStudent.targetConcurso = AREA_CATALOG[options.presetArea].targetConcursos[0];
    }

    setSession({
      isAuthenticated: true,
      student: mergedStudent,
    });

    if (options.userId) {
      void upsertStudentProfileToCloud(mergedStudent);
      prefetchInstantQuestionBank();
    }

    if (options.skipOnboardingForDemo) {
      return { redirectTo: '/evolucao' };
    }
    if (!mergedStudent.onboardingCompleted) {
      return { redirectTo: '/onboarding' };
    }
    if (!mergedStudent.diagnosticCompleted) {
      return { redirectTo: '/diagnostico' };
    }
    return { redirectTo: '/evolucao' };
  }, []);

  const logout = useCallback(() => {
    signOutCloudSession();
    setSession({
      isAuthenticated: false,
      student: DEFAULT_STUDENT,
    });
  }, []);

  const completeOnboarding = useCallback((payload: OnboardingPayload) => {
    setSession((prev) => {
      const updatedStudent: StudentProfile = {
        ...prev.student,
        area: payload.area,
        targetConcurso: payload.targetConcurso,
        board: payload.board,
        level: payload.level,
        selectedSubjects: payload.selectedSubjects ?? prev.student.selectedSubjects,
        onboardingCompleted: true,
      };
      if (updatedStudent.userId) {
        void upsertStudentProfileToCloud(updatedStudent);
      }
      return { ...prev, student: updatedStudent };
    });
  }, []);

  const switchArea = useCallback((area: StudyArea) => {
    setSession((prev) => {
      const updatedStudent: StudentProfile = {
        ...prev.student,
        area,
        targetConcurso: AREA_CATALOG[area].targetConcursos[0],
        board: AREA_CATALOG[area].recommendedBoards[0],
        // Limpa seleção de matérias ao trocar de área para nunca misturar disciplinas
        selectedSubjects: [],
      };
      if (updatedStudent.userId) {
        void upsertStudentProfileToCloud(updatedStudent);
      }
      return { ...prev, student: updatedStudent };
    });
  }, []);

  const updateSelectedSubjects = useCallback((subjects: string[]) => {
    setSession((prev) => {
      const clean = Array.from(new Set(subjects.map((s) => s.trim()).filter(Boolean)));
      const updatedStudent: StudentProfile = {
        ...prev.student,
        selectedSubjects: clean,
      };
      if (updatedStudent.userId) {
        void upsertStudentProfileToCloud(updatedStudent);
      }
      return { ...prev, student: updatedStudent };
    });
  }, []);

  const updateProfileInfo = useCallback(
    (
      patch: Partial<
        Pick<
          StudentProfile,
          'name' | 'area' | 'targetConcurso' | 'board' | 'level' | 'selectedSubjects'
        >
      >
    ) => {
      setSession((prev) => {
        const nextArea = patch.area ?? prev.student.area;
        const areaChanged = nextArea !== prev.student.area;
        const updatedStudent: StudentProfile = {
          ...prev.student,
          ...patch,
          name:
            patch.name !== undefined
              ? patch.name.trim() || prev.student.name
              : prev.student.name,
          area: nextArea,
          targetConcurso:
            patch.targetConcurso ??
            (areaChanged
              ? AREA_CATALOG[nextArea].targetConcursos[0]
              : prev.student.targetConcurso),
          board:
            patch.board ??
            (areaChanged
              ? AREA_CATALOG[nextArea].recommendedBoards[0]
              : prev.student.board),
          selectedSubjects:
            patch.selectedSubjects ??
            (areaChanged ? [] : prev.student.selectedSubjects),
        };
        if (updatedStudent.userId) {
          void upsertStudentProfileToCloud(updatedStudent);
        }
        return { ...prev, student: updatedStudent };
      });
    },
    []
  );

  const recordExamSubmission = useCallback(
    (result: ExamSubmissionResult, examKind?: ExamKind) => {
      const resolvedKind: ExamKind =
        examKind || (result.isDiagnostic ? 'diagnostico' : 'avaliativa_real');

      setSession((prev) => {
        const updatedStudent: StudentProfile = {
          ...prev.student,
          diagnosticCompleted: result.isDiagnostic
            ? true
            : prev.student.diagnosticCompleted,
          // Recupera +3 pontos de integridade ao concluir com sucesso uma Prova Avaliativa Real
          integrityScore:
            resolvedKind === 'avaliativa_real'
              ? Math.min(100, prev.student.integrityScore + 3)
              : prev.student.integrityScore,
          examResults: {
            ...prev.student.examResults,
            [result.examId]: result,
          },
        };
        if (updatedStudent.userId) {
          void upsertStudentProfileToCloud(updatedStudent);
          void recordExamCompletionToCloud(result, resolvedKind);
        }
        return { ...prev, student: updatedStudent };
      });
    },
    []
  );

  const recordAbandonmentPenalty = useCallback(
    (
      payload: Omit<AbandonmentPenaltyRecord, 'id' | 'abandonedAt' | 'penaltyPoints'>,
      examKind: ExamKind = 'avaliativa_real'
    ): AbandonmentPenaltyRecord => {
      const penaltyPoints = examKind === 'avaliativa_real' ? -15 : 0;
      const record: AbandonmentPenaltyRecord = {
        ...payload,
        id: `pen-${Date.now()}`,
        abandonedAt: new Date().toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        penaltyPoints,
      };

      setSession((prev) => {
        const updatedStudent: StudentProfile = {
          ...prev.student,
          integrityScore: Math.max(0, prev.student.integrityScore + penaltyPoints),
          penalties: [record, ...prev.student.penalties],
        };
        if (updatedStudent.userId && penaltyPoints < 0) {
          void upsertStudentProfileToCloud(updatedStudent);
          void recordExamAbandonmentToCloud(record, updatedStudent.board, examKind);
        }
        return { ...prev, student: updatedStudent };
      });

      return record;
    },
    []
  );

  const resetOnboardingForTest = useCallback(() => {
    setSession((prev) => {
      const updatedStudent: StudentProfile = {
        ...prev.student,
        onboardingCompleted: false,
        diagnosticCompleted: false,
      };
      if (updatedStudent.userId) {
        void upsertStudentProfileToCloud(updatedStudent);
      }
      return { ...prev, student: updatedStudent };
    });
  }, []);

  const value = useMemo<StudentSessionContextValue>(
    () => ({
      isAuthenticated: session.isAuthenticated,
      student: session.student,
      login,
      logout,
      completeOnboarding,
      switchArea,
      updateSelectedSubjects,
      updateProfileInfo,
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
      updateSelectedSubjects,
      updateProfileInfo,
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
