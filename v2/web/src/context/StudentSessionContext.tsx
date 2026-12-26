import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { StudentProfile, StudyArea } from '../types/mvp.ts';
import { AREA_CATALOG } from '../mocks/areas.ts';
import { api, errorMessage, type ProfilePatch } from '../services/api.ts';
import { supabase } from '../services/auth.ts';

type SessionStatus = 'loading' | 'anonymous' | 'authenticated' | 'error';

interface StudentSessionContextValue {
  isAuthenticated: boolean;
  /** Disponível em todas as rotas protegidas; os guardas de rota garantem isso. */
  student: StudentProfile;
  /** Recarrega perfil, resultados e penalidades do servidor. */
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (patch: ProfilePatch) => Promise<boolean>;
  switchArea: (area: StudyArea) => Promise<boolean>;
  toggleMark: (kind: 'material' | 'erro', itemId: string) => Promise<void>;
  /** Último erro de gravação, para o aluno nunca achar que algo foi salvo sem ter sido. */
  saveError: string;
  clearSaveError: () => void;
}

const StudentSessionContext = createContext<StudentSessionContextValue | null>(null);

export function StudentSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const userIdRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStudent(await api.me());
      setStatus('authenticated');
    } catch (error) {
      setLoadError(errorMessage(error));
      setStatus((prev) => (prev === 'loading' ? 'error' : prev));
    }
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      if (userId === userIdRef.current && userId !== null) return; // só renovou o token
      userIdRef.current = userId;

      if (!userId) {
        setStudent(null);
        setStatus('anonymous');
        return;
      }
      setStatus('loading');
      // Fora do callback: chamar o cliente do Supabase dentro dele causa travamento.
      setTimeout(() => void load(), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', student?.area ?? 'direito');
  }, [student?.area]);

  const refresh = useCallback(async () => {
    setStudent(await api.me());
  }, []);

  const logout = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  const updateProfile = useCallback(async (patch: ProfilePatch) => {
    try {
      setStudent(await api.updateProfile(patch));
      setSaveError('');
      return true;
    } catch (error) {
      setSaveError(`Suas alterações não foram salvas. ${errorMessage(error)}`);
      return false;
    }
  }, []);

  const switchArea = useCallback(
    (area: StudyArea) =>
      updateProfile({
        area,
        targetConcurso: AREA_CATALOG[area].targetConcursos[0],
        board: AREA_CATALOG[area].recommendedBoards[0],
        selectedSubjects: [],
      }),
    [updateProfile]
  );

  const toggleMark = useCallback(
    async (kind: 'material' | 'erro', itemId: string) => {
      if (!student) return;
      const field = kind === 'material' ? 'completedMaterialIds' : 'reviewedErrorIds';
      const marked = !student[field].includes(itemId);
      const apply = (add: boolean) =>
        setStudent(
          (prev) =>
            prev && {
              ...prev,
              [field]: add
                ? [...prev[field].filter((id) => id !== itemId), itemId]
                : prev[field].filter((id) => id !== itemId),
            }
        );

      apply(marked);
      try {
        await api.setMark(kind, itemId, marked);
      } catch (error) {
        apply(!marked);
        setSaveError(`A marcação não foi salva. ${errorMessage(error)}`);
      }
    },
    [student]
  );

  const value = useMemo<StudentSessionContextValue>(
    () => ({
      isAuthenticated: status === 'authenticated',
      student: student as StudentProfile,
      refresh,
      logout,
      updateProfile,
      switchArea,
      toggleMark,
      saveError,
      clearSaveError: () => setSaveError(''),
    }),
    [status, student, refresh, logout, updateProfile, switchArea, toggleMark, saveError]
  );

  if (status === 'loading') {
    return (
      <p className="flex min-h-screen items-center justify-center text-sm text-[var(--ink-muted)]">
        Carregando…
      </p>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-[var(--ink-primary)]">{loadError}</p>
        <button
          type="button"
          onClick={() => {
            setStatus('loading');
            void load();
          }}
          className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <StudentSessionContext.Provider value={value}>
      {children}
      {saveError && (
        <div
          role="alert"
          className="fixed inset-x-4 bottom-5 z-50 mx-auto flex max-w-lg items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 shadow-lg"
        >
          <span>{saveError}</span>
          <button type="button" onClick={value.clearSaveError} className="font-semibold">
            Fechar
          </button>
        </div>
      )}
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
