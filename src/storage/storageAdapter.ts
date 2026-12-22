import type { ExamBlueprint } from '../types/examBlueprint.ts';
import type {
  AttemptTelemetry,
  QuestionItem,
  UserProgressSnapshot,
} from '../types/telemetry.ts';
import { DEFAULT_BLUEPRINT_ID, validateBlueprint } from '../data/presets.ts';

const STORAGE_KEY = 'plataforma_adaptativa_snapshot_v1';
const CURRENT_SCHEMA_VERSION = '1.0.0';

// Limites rígidos para proteger memória e cota de localStorage no navegador
const MAX_QUESTION_HISTORY = 300;
const MAX_ATTEMPTS_HISTORY = 2000;

// Fallback em memória para permitir testes automatizados em Node (sem window.localStorage)
let memoryFallbackStore: string | null = null;

function hasValidLocalStorage(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.localStorage !== 'undefined' &&
      window.localStorage !== null &&
      typeof window.localStorage.getItem === 'function'
    );
  } catch {
    return false;
  }
}

function readRawStorage(): string | null {
  if (hasValidLocalStorage()) {
    return localStorage.getItem(STORAGE_KEY);
  }
  return memoryFallbackStore;
}

function writeRawStorage(value: string): void {
  if (hasValidLocalStorage()) {
    localStorage.setItem(STORAGE_KEY, value);
    return;
  }
  memoryFallbackStore = value;
}

function removeRawStorage(): void {
  if (hasValidLocalStorage()) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  memoryFallbackStore = null;
}

export function createEmptySnapshot(): UserProgressSnapshot {
  return {
    version: CURRENT_SCHEMA_VERSION,
    exportedAt: Date.now(),
    activeBlueprintId: DEFAULT_BLUEPRINT_ID,
    customBlueprints: [],
    questionHistory: [],
    attempts: [],
  };
}

function sanitizeSnapshot(candidate: Partial<UserProgressSnapshot> | null | undefined): UserProgressSnapshot {
  const base = createEmptySnapshot();
  if (!candidate || typeof candidate !== 'object') {
    return base;
  }

  return {
    version: typeof candidate.version === 'string' ? candidate.version : CURRENT_SCHEMA_VERSION,
    exportedAt: typeof candidate.exportedAt === 'number' ? candidate.exportedAt : Date.now(),
    activeBlueprintId:
      typeof candidate.activeBlueprintId === 'string' && candidate.activeBlueprintId.trim()
        ? candidate.activeBlueprintId
        : DEFAULT_BLUEPRINT_ID,
    customBlueprints: Array.isArray(candidate.customBlueprints) ? candidate.customBlueprints : [],
    questionHistory: Array.isArray(candidate.questionHistory)
      ? candidate.questionHistory.slice(0, MAX_QUESTION_HISTORY)
      : [],
    attempts: Array.isArray(candidate.attempts)
      ? candidate.attempts.slice(-MAX_ATTEMPTS_HISTORY)
      : [],
  };
}

export const StorageAdapter = {
  loadSnapshot(): UserProgressSnapshot {
    try {
      const raw = readRawStorage();
      if (!raw) return createEmptySnapshot();
      return sanitizeSnapshot(JSON.parse(raw) as Partial<UserProgressSnapshot>);
    } catch {
      return createEmptySnapshot();
    }
  },

  saveSnapshot(snapshot: UserProgressSnapshot): UserProgressSnapshot {
    const normalized: UserProgressSnapshot = {
      ...sanitizeSnapshot(snapshot),
      version: CURRENT_SCHEMA_VERSION,
      exportedAt: Date.now(),
    };
    writeRawStorage(JSON.stringify(normalized));
    return normalized;
  },

  setActiveBlueprint(blueprintId: string): UserProgressSnapshot {
    const current = this.loadSnapshot();
    return this.saveSnapshot({
      ...current,
      activeBlueprintId: blueprintId,
    });
  },

  upsertCustomBlueprint(blueprint: ExamBlueprint): {
    ok: boolean;
    errors: string[];
    snapshot: UserProgressSnapshot;
  } {
    const current = this.loadSnapshot();
    const validation = validateBlueprint(blueprint);
    if (!validation.valid) {
      return { ok: false, errors: validation.errors, snapshot: current };
    }

    const filtered = current.customBlueprints.filter((b) => b.id !== blueprint.id);
    const updated = this.saveSnapshot({
      ...current,
      customBlueprints: [blueprint, ...filtered],
    });

    return { ok: true, errors: [], snapshot: updated };
  },

  appendQuestionsToHistory(newQuestions: QuestionItem[]): UserProgressSnapshot {
    const current = this.loadSnapshot();
    const seenIds = new Set(newQuestions.map((q) => q.id));
    const deduplicatedPrev = current.questionHistory.filter((q) => !seenIds.has(q.id));

    return this.saveSnapshot({
      ...current,
      questionHistory: [...newQuestions, ...deduplicatedPrev].slice(0, MAX_QUESTION_HISTORY),
    });
  },

  recordAttempts(newAttempts: AttemptTelemetry[]): UserProgressSnapshot {
    const current = this.loadSnapshot();
    return this.saveSnapshot({
      ...current,
      attempts: [...current.attempts, ...newAttempts].slice(-MAX_ATTEMPTS_HISTORY),
    });
  },

  exportToJson(): string {
    const current = this.loadSnapshot();
    return JSON.stringify({ ...current, exportedAt: Date.now() }, null, 2);
  },

  importFromJson(rawJson: string): UserProgressSnapshot {
    const parsed = JSON.parse(rawJson) as Partial<UserProgressSnapshot>;
    return this.saveSnapshot(sanitizeSnapshot(parsed));
  },

  clearAll(): UserProgressSnapshot {
    removeRawStorage();
    return createEmptySnapshot();
  },
};
