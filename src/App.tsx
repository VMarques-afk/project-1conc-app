import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Award,
  Bell,
  Brain,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  Flame,
  Key,
  Layers,
  PenTool,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Sliders,
  Sparkles,
  Target,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  ExamBlueprint,
  StudyCategoryTrack,
} from './types/examBlueprint.ts';
import type { AttemptTelemetry, QuestionItem, QuestionOption } from './types/telemetry.ts';
import { PRESET_BLUEPRINTS, resolveBlueprintById } from './data/presets.ts';
import { StorageAdapter } from './storage/storageAdapter.ts';
import {
  type OfficialScoreSummary,
  type PlannedBatchSlot,
  computeOfficialExamScore,
  evaluateCognitiveProfileAndPlanBatch,
} from './engine/decisionEngine.ts';
import { diagnoseSingleAttempt } from './engine/behavioralAndMemory.ts';
import {
  type CollectiveCalibrationMap,
  applyCollectiveCalibrationToAttempt,
} from './engine/collectiveCalibrator.ts';
import {
  type LegislativeDailyAlert,
  matchPostStudyLegislativeUpdates,
} from './engine/legislativeAlertMatcher.ts';
import { buildAdaptiveReviewCards } from './engine/spacedReviewCards.ts';
import {
  fetchCloudCatalogBlueprints,
  fetchCollectiveCalibrationForBlueprint,
  fetchLegislativeDailyAlerts,
  getCloudAuthSession,
  invalidateCollectiveCalibrationCache,
} from './services/cloudSyncService.ts';
import { QuizSessionView, type SessionMode } from './components/QuizSessionView.tsx';
import { SpacedReviewDeck } from './components/SpacedReviewDeck.tsx';
import { CustomBlueprintModal } from './components/CustomBlueprintModal.tsx';
import { EssayStudioView } from './components/EssayStudioView.tsx';
import { CloudDatabaseModal } from './components/CloudDatabaseModal.tsx';
import { LegislativeUpdateBanner } from './components/LegislativeUpdateBanner.tsx';
import { StudentAnalyticsPanel } from './components/StudentAnalyticsPanel.tsx';
import { QuickFlashcardReviewView } from './components/QuickFlashcardReviewView.tsx';
import { useAdaptiveStreamingQuiz } from './hooks/useAdaptiveStreamingQuiz.ts';

type AppView = 'home' | 'quiz' | 'result' | 'essay' | 'flashcards';

const TRACK_GROUP_LABELS: Record<StudyCategoryTrack, string> = {
  policial: 'Carreiras Policiais & Segurança',
  tribunais_juridico: 'Tribunais, Jurídico & OAB',
  fiscal_bancario: 'Fiscais, Controle & Bancárias',
  administrativo_previdenciario: 'Administrativos & Previdenciário',
  enem_vestibular: 'ENEM & Vestibulares',
  certificacoes_ti: 'Certificações de TI & Cloud',
  outros: 'Meus Estudos & Outros Editais',
};

function getOfficialFullExamSpec(blueprint: ExamBlueprint): {
  questionCount: number;
  durationSeconds: number;
  label: string;
} {
  if (blueprint.id.includes('oab')) {
    return { questionCount: 80, durationSeconds: 5 * 3600, label: '80 qst • 5h00' };
  }
  if (blueprint.id.includes('aws')) {
    return { questionCount: 65, durationSeconds: 90 * 60, label: '65 qst • 1h30' };
  }
  if (blueprint.scoringScale.max === 120 && blueprint.questionFormat === 'true_false_penalty') {
    return { questionCount: 120, durationSeconds: 210 * 60, label: '120 qst • 3h30' };
  }
  if (blueprint.scoringScale.max === 140) {
    return { questionCount: 140, durationSeconds: 240 * 60, label: '140 qst • 4h00' };
  }
  const qCount = Math.max(40, Math.min(120, Math.round(blueprint.scoringScale.max)));
  const minutes = Math.round(qCount * 2);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return {
    questionCount: qCount,
    durationSeconds: minutes * 60,
    label: `${qCount} qst • ${h}h${String(m).padStart(2, '0')}`,
  };
}

const API_KEY_STORAGE = '1conc_gemini_api_key_v1';
const LEGACY_TURBO_KEY_STORAGE = 'clf_c02_turbo_key_v4';
const DISMISSED_LAW_ALERTS_STORAGE = '1conc_dismissed_law_alerts_v1';

function loadDismissedLawAlertIds(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_LAW_ALERTS_STORAGE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function loadInitialApiKey(): string {
  try {
    return (
      localStorage.getItem(API_KEY_STORAGE) ||
      localStorage.getItem(LEGACY_TURBO_KEY_STORAGE) ||
      ''
    );
  } catch {
    return '';
  }
}

function buildOptionsForFormat(
  format: ExamBlueprint['questionFormat'],
  topic: string
): {
  options: QuestionOption[];
  correctIds: string[];
  distractors: Record<string, string>;
} {
  if (format === 'true_false_penalty') {
    return {
      options: [
        { id: 'C', text: 'Certo' },
        { id: 'E', text: 'Errado' },
      ],
      correctIds: ['C'],
      distractors: {
        E: `A assertiva respeita os parâmetros técnicos/legais aplicáveis a "${topic}".`,
      },
    };
  }

  const count = format === 'multiple_choice_5' ? 5 : 4;
  const letters = ['a', 'b', 'c', 'd', 'e'].slice(0, count);
  const distractors: Record<string, string> = {};
  const options = letters.map((id, idx) => {
    if (idx > 0) {
      distractors[id] = `Distrator de calibração (${id.toUpperCase()}): extrapola ou restringe indevidamente o escopo de "${topic}".`;
    }
    return {
      id,
      text:
        idx === 0
          ? `Aplicação técnica correta dos fundamentos de ${topic} conforme diretriz oficial.`
          : `Hipótese incorreta ${id.toUpperCase()} com inversão conceitual sobre ${topic}.`,
    };
  });

  return { options, correctIds: ['a'], distractors };
}

function synthesizeCalibrationQuestionsFromPlan(
  blueprint: ExamBlueprint,
  plan: PlannedBatchSlot[]
): QuestionItem[] {
  const items: QuestionItem[] = [];
  let seq = 1;

  for (const slot of plan) {
    for (let i = 0; i < slot.questionCount; i++) {
      const statement = `[Calibração Offline • ${blueprint.board} • Diretiva: ${slot.pedagogicalDirective}] No âmbito de ${slot.subjectName}, julgue a proposição aplicada ao tópico "${slot.topic}" calibrada para dificuldade alvo b = ${slot.targetDifficultyB}.`;
      const { options, correctIds, distractors } = buildOptionsForFormat(
        blueprint.questionFormat,
        slot.topic
      );
      const totalWords =
        statement.split(/\s+/).length +
        options.reduce((acc, o) => acc + o.text.split(/\s+/).length, 0);

      items.push({
        id: `calib-${Date.now()}-${seq++}`,
        blueprintId: blueprint.id,
        subjectId: slot.subjectId,
        topic: slot.topic,
        keywords: [slot.topic],
        level: slot.recommendedLevel,
        statement,
        wordCount: totalWords,
        options,
        correctOptionIds: correctIds,
        feedback: {
          successReinforcement: `Item sintetizado pelo plano autônomo (Ω = ${slot.priorityOmega.toFixed(3)}) para validar captura silenciosa de tempo e hesitação.`,
          distractorExplanations: distractors,
          trapExplanation:
            blueprint.penaltyFactor > 0
              ? `Na banca ${blueprint.board}, evite chutar com alta hesitação: 1 erro anula ${blueprint.penaltyFactor} acerto.`
              : 'Observe os termos restritivos antes de confirmar sua alternativa.',
        },
        difficultyB: slot.targetDifficultyB,
        discriminationA: 1.25,
        sourceModel: 'calibration-offline',
      });
    }
  }

  return items;
}

export default function App() {
  const [snapshot, setSnapshot] = useState(() => StorageAdapter.loadSnapshot());
  const [view, setView] = useState<AppView>('home');
  const [sessionMode, setSessionMode] = useState<SessionMode>('study');
  const [desiredQuestionCount, setDesiredQuestionCount] = useState<number>(12);
  const [sessionInitialDurationSeconds, setSessionInitialDurationSeconds] = useState<number | undefined>(undefined);

  // Chave API Gemini e Modal de Novo Concurso
  const [apiKey, setApiKey] = useState<string>(loadInitialApiKey);
  const [tempApiKey, setTempApiKey] = useState<string>(apiKey);
  const [showApiModal, setShowApiModal] = useState<boolean>(false);
  const [showKeyText, setShowKeyText] = useState<boolean>(false);
  const [showNewBlueprintModal, setShowNewBlueprintModal] = useState<boolean>(false);
  const [showCloudModal, setShowCloudModal] = useState<boolean>(false);
  const [collectiveCalibrationMap, setCollectiveCalibrationMap] =
    useState<CollectiveCalibrationMap>({});
  const [cloudCatalogBlueprints, setCloudCatalogBlueprints] = useState<
    ExamBlueprint[]
  >([]);
  const [legislativeAlerts, setLegislativeAlerts] = useState<
    LegislativeDailyAlert[]
  >([]);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>(
    loadDismissedLawAlertIds
  );

  // Carrega o Catálogo Vivo Multi-Trilhas e os Alertas Legislativos Diários (Senado/Câmara)
  useEffect(() => {
    fetchCloudCatalogBlueprints().then((items) => {
      if (items.length > 0) {
        setCloudCatalogBlueprints(items);
      }
    });
    fetchLegislativeDailyAlerts().then((alerts) => {
      if (alerts.length > 0) {
        setLegislativeAlerts(alerts);
      }
    });
  }, []);

  // Resultado da última bateria
  const [lastSessionAttempts, setLastSessionAttempts] = useState<AttemptTelemetry[]>([]);
  const [lastScoreSummary, setLastScoreSummary] = useState<OfficialScoreSummary | null>(null);

  // Orquestrador de Streaming Assíncrono (Fase 4)
  const {
    quizQuestions,
    targetTotalQuestions,
    isGeneratingFirstBatch,
    isFetchingBackground,
    generationStatus,
    activeModelUsed,
    apiError,
    setApiError,
    setCurrentQuestionIndex,
    startAdaptiveStreamingSession,
    startManualQuestionsSession,
    stopSession,
  } = useAdaptiveStreamingQuiz();

  const activeBlueprint = useMemo(
    () =>
      resolveBlueprintById(
        snapshot.activeBlueprintId,
        snapshot.customBlueprints,
        cloudCatalogBlueprints
      ),
    [snapshot.activeBlueprintId, snapshot.customBlueprints, cloudCatalogBlueprints]
  );

  // Carrega assincronamente em cache de 5 min os momentos empíricos da multidão no Supabase
  useEffect(() => {
    let cancelled = false;
    fetchCollectiveCalibrationForBlueprint(activeBlueprint.id).then((calMap) => {
      if (!cancelled) {
        setCollectiveCalibrationMap(calMap);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeBlueprint.id]);

  // Mescla editais customizados + Catálogo Cloud + Presets offline deduplicando por id
  const groupedBlueprints = useMemo(() => {
    const mergedMap = new Map<string, ExamBlueprint>();
    for (const bp of [
      ...snapshot.customBlueprints,
      ...cloudCatalogBlueprints,
      ...PRESET_BLUEPRINTS,
    ]) {
      if (!mergedMap.has(bp.id)) {
        mergedMap.set(bp.id, bp);
      }
    }

    const groups = new Map<StudyCategoryTrack, ExamBlueprint[]>();
    const trackOrder: StudyCategoryTrack[] = [
      'policial',
      'tribunais_juridico',
      'fiscal_bancario',
      'administrativo_previdenciario',
      'enem_vestibular',
      'certificacoes_ti',
      'outros',
    ];
    for (const t of trackOrder) groups.set(t, []);

    for (const bp of mergedMap.values()) {
      const track = bp.categoryTrack || 'outros';
      const arr = groups.get(track) || groups.get('outros')!;
      arr.push(bp);
    }

    return Array.from(groups.entries()).filter(([, list]) => list.length > 0);
  }, [snapshot.customBlueprints, cloudCatalogBlueprints]);

  const decisionReport = useMemo(
    () =>
      evaluateCognitiveProfileAndPlanBatch(
        activeBlueprint,
        snapshot.attempts,
        6,
        Date.now(),
        collectiveCalibrationMap
      ),
    [activeBlueprint, snapshot.attempts, collectiveCalibrationMap]
  );

  const activeBlueprintQuestionHistoryCount = useMemo(
    () =>
      snapshot.questionHistory.filter((q) => q.blueprintId === activeBlueprint.id).length,
    [snapshot.questionHistory, activeBlueprint.id]
  );

  const globalScore = useMemo(() => {
    const bpAttempts = snapshot.attempts.filter((a) => a.blueprintId === activeBlueprint.id);
    return computeOfficialExamScore(activeBlueprint, bpAttempts);
  }, [activeBlueprint, snapshot.attempts]);

  const srsReviewCards = useMemo(
    () =>
      buildAdaptiveReviewCards(
        activeBlueprint,
        snapshot.questionHistory,
        snapshot.attempts,
        12,
        Date.now(),
        collectiveCalibrationMap
      ),
    [activeBlueprint, snapshot.questionHistory, snapshot.attempts, collectiveCalibrationMap]
  );

  // Notificações cirúrgicas de leis que mudaram DEPOIS que o aluno estudou a matéria!
  const postStudyLawNotifications = useMemo(
    () =>
      matchPostStudyLegislativeUpdates({
        blueprint: activeBlueprint,
        attempts: snapshot.attempts,
        alerts: legislativeAlerts,
        dismissedAlertIds,
      }),
    [activeBlueprint, snapshot.attempts, legislativeAlerts, dismissedAlertIds]
  );

  const handleDismissLawAlert = (alertId: string) => {
    setDismissedAlertIds((prev) => {
      const next = Array.from(new Set([...prev, alertId]));
      try {
        localStorage.setItem(DISMISSED_LAW_ALERTS_STORAGE, JSON.stringify(next));
      } catch {
        // Silencioso
      }
      return next;
    });
  };

  const hasCloudGatewayAuth = Boolean(getCloudAuthSession()?.accessToken);
  const isValidKey = apiKey.trim().length > 12;
  const canGenerateAi = hasCloudGatewayAuth || isValidKey;

  const handleSaveApiKey = () => {
    const cleaned = tempApiKey.trim();
    setApiKey(cleaned);
    localStorage.setItem(API_KEY_STORAGE, cleaned);
    setShowApiModal(false);
    setApiError('');
  };

  const handleSelectBlueprint = (blueprintId: string) => {
    const next = StorageAdapter.setActiveBlueprint(blueprintId);
    setSnapshot(next);
  };

  const handleLaunchAiSession = async (
    count: number,
    forcedSubjectId?: string,
    overrideMode?: SessionMode,
    overrideDurationSeconds?: number
  ) => {
    if (!canGenerateAi) {
      setShowCloudModal(true);
      setApiError('Faça login em "BD & RAG" para usar o Gateway Seguro do servidor (sem chave própria) ou configure uma chave local.');
      return;
    }

    if (overrideMode) {
      setSessionMode(overrideMode);
    }
    setSessionInitialDurationSeconds(overrideDurationSeconds);

    const ok = await startAdaptiveStreamingSession({
      apiKey,
      blueprint: activeBlueprint,
      attemptsHistory: snapshot.attempts,
      questionHistory: snapshot.questionHistory,
      totalTargetCount: count,
      forcedSubjectId,
      calibrationMap: collectiveCalibrationMap,
      onQuestionsPersisted: () => {
        setSnapshot(StorageAdapter.loadSnapshot());
      },
    });

    if (ok) {
      setView('quiz');
    }
  };

  const handleStartOfflineCalibration = () => {
    const synthesized = synthesizeCalibrationQuestionsFromPlan(
      activeBlueprint,
      decisionReport.nextBatchPlan
    );
    const updated = StorageAdapter.appendQuestionsToHistory(synthesized);
    setSnapshot(updated);
    setSessionInitialDurationSeconds(undefined);
    startManualQuestionsSession(synthesized);
    setView('quiz');
  };

  const handleSaveCustomBlueprint = (newBp: ExamBlueprint) => {
    const res = StorageAdapter.upsertCustomBlueprint(newBp);
    if (res.ok) {
      const activated = StorageAdapter.setActiveBlueprint(newBp.id);
      setSnapshot(activated);
    }
    return { ok: res.ok, errors: res.errors };
  };

  const handleFinishSession = (attempts: AttemptTelemetry[]) => {
    stopSession();
    const updatedSnapshot = StorageAdapter.recordAttempts(attempts);
    setSnapshot(updatedSnapshot);
    setLastSessionAttempts(attempts);
    setLastScoreSummary(computeOfficialExamScore(activeBlueprint, attempts));
    setView('result');
  };

  const handleExportBackup = () => {
    const json = StorageAdapter.exportToJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `1conc-progresso-${activeBlueprint.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const next = StorageAdapter.importFromJson(String(ev.target?.result || ''));
        setSnapshot(next);
      } catch {
        alert('Arquivo JSON inválido.');
      }
    };
    reader.readAsText(file);
  };

  const handleResetProgress = () => {
    if (!window.confirm('Deseja zerar o histórico local de telemetria e questões?')) return;
    const fresh = StorageAdapter.clearAll();
    setSnapshot(fresh);
  };

  if (view === 'flashcards') {
    return (
      <QuickFlashcardReviewView
        blueprint={activeBlueprint}
        cards={srsReviewCards}
        onCompleteReview={(telemetryUpdates) => {
          const updated = StorageAdapter.recordAttempts(telemetryUpdates);
          setSnapshot(updated);
        }}
        onExit={() => setView('home')}
      />
    );
  }

  if (view === 'essay') {
    return (
      <EssayStudioView
        apiKey={apiKey}
        blueprint={activeBlueprint}
        prioritySubjectId={decisionReport.subjectStates[0]?.subjectId}
        onRequestApiKeySetup={() => {
          setTempApiKey(apiKey);
          setShowApiModal(true);
        }}
        onRecordEssayTelemetry={(items) => {
          const updated = StorageAdapter.recordAttempts(items);
          setSnapshot(updated);
        }}
        onBackHome={() => setView('home')}
      />
    );
  }

  if (view === 'quiz') {
    return (
      <QuizSessionView
        blueprint={activeBlueprint}
        questions={quizQuestions}
        targetTotalQuestions={targetTotalQuestions}
        isFetchingBackground={isFetchingBackground}
        mode={sessionMode}
        initialDurationSeconds={sessionInitialDurationSeconds}
        onQuestionIndexChange={setCurrentQuestionIndex}
        onFinishSession={(attempts) => handleFinishSession(attempts)}
        onExitSession={() => {
          stopSession();
          setView('home');
        }}
      />
    );
  }

  if (view === 'result' && lastScoreSummary) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        <header className="bg-[#161F30] border border-[#24324D] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-xs font-black uppercase tracking-wider text-amber-400">
              Diagnóstico Psicométrico da Bateria • {activeBlueprint.board}
            </span>
            <h1 className="text-xl font-black text-white">{activeBlueprint.title}</h1>
            <p className="text-xs text-slate-400">
              Certas: <strong className="text-emerald-400">{lastScoreSummary.correctCount}</strong> •{' '}
              Erradas: <strong className="text-red-400">{lastScoreSummary.wrongCount}</strong>
              {activeBlueprint.penaltyFactor > 0 && (
                <span> (Penalidade -{lastScoreSummary.penaltyAppliedPoints})</span>
              )}{' '}
              • Em Branco: <strong className="text-slate-200">{lastScoreSummary.blankCount}</strong>
            </p>
          </div>

          <div className="text-right">
            <div className="text-3xl font-black text-white">
              {lastScoreSummary.scaledScore}{' '}
              <span className="text-sm font-normal text-slate-400">
                / {activeBlueprint.scoringScale.max}
              </span>
            </div>
            <div
              className={`text-xs font-bold ${
                lastScoreSummary.passed ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              Nota de Corte: {lastScoreSummary.passingScore} (Pontos Líquidos:{' '}
              {lastScoreSummary.netRawPoints}/{lastScoreSummary.totalQuestions})
            </div>
          </div>
        </header>

        <section className="bg-[#161F30] border border-[#24324D] rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-amber-400" />
            <span>Auditoria da Telemetria Invisível Capturada (Tempo t_i e Hesitação m_i)</span>
          </h2>

          <div className="space-y-2.5">
            {lastSessionAttempts.map((rawAtt, idx) => {
              const { calibratedAttempt: att, timeMultiplierGamma } =
                applyCollectiveCalibrationToAttempt(rawAtt, collectiveCalibrationMap);
              const diag = diagnoseSingleAttempt(att, timeMultiplierGamma);
              const subj = activeBlueprint.subjects.find((s) => s.id === att.subjectId);

              return (
                <div
                  key={`${att.questionId}-${idx}`}
                  className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-black text-white">#{idx + 1}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-bold">
                        {subj?.name || att.subjectId}
                      </span>
                      <span
                        className={`font-bold ${
                          att.isCorrect === true
                            ? 'text-emerald-400'
                            : att.isCorrect === false
                              ? 'text-red-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {att.isCorrect === true
                          ? 'ACERTO'
                          : att.isCorrect === false
                            ? 'ERRO'
                            : 'EM BRANCO'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">{diag.summaryPtBr}</p>
                  </div>

                  <div className="text-right font-mono text-xs text-slate-400 space-y-0.5">
                    <div>
                      Tempo: <strong className="text-white">{att.timeSpentSeconds}s</strong> / esp.{' '}
                      {diag.expectedTimeSeconds}s (τ={diag.tau})
                    </div>
                    <div>
                      Trocas (m_i): <strong className="text-amber-300">{att.optionSwitches}</strong>{' '}
                      • Hesitação η=<strong className="text-white">{diag.eta}</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="flex justify-end gap-3">
          <button
            onClick={() => setView('home')}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B0F17] text-xs font-black cursor-pointer"
          >
            Voltar ao Painel Cognitivo Atualizado
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      {/* CABEÇALHO PRINCIPAL */}
      <header className="flex flex-wrap items-center justify-between gap-4 bg-[#161F30] border border-[#24324D] rounded-2xl p-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/20">
            <Zap className="w-6 h-6 text-[#0B0F17] fill-[#0B0F17]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-black tracking-tight text-white">
                1CONC • STREAMING ADAPTATIVO
              </h1>
              <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                V3.0 • SUPABASE RAG + IA
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Lotes ágeis sob demanda • Decisão autônoma S_k e Ω_k • Anti-repetição ativo
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeBlueprint.id}
            onChange={(e) => handleSelectBlueprint(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs font-bold text-white cursor-pointer max-w-xs sm:max-w-sm"
          >
            {groupedBlueprints.map(([track, list]) => (
              <optgroup key={track} label={TRACK_GROUP_LABELS[track]}>
                {list.map((bp) => (
                  <option key={bp.id} value={bp.id}>
                    {bp.title} ({bp.board})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          <button
            onClick={() => setShowNewBlueprintModal(true)}
            title="Cadastrar novo concurso ou certificação"
            className="px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] hover:border-amber-500/50 text-xs font-bold text-amber-300 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Concurso</span>
          </button>

          <button
            onClick={() => setShowCloudModal(true)}
            title="Gerenciar Acervo Jurídico RAG e Sincronização Supabase"
            className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/40 hover:bg-emerald-500/20 text-xs font-bold text-emerald-300 flex items-center gap-1.5 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span>BD & RAG</span>
          </button>

          <div
            title={
              postStudyLawNotifications.length > 0
                ? `${postStudyLawNotifications.length} atualização(ões) de lei após o seu estudo!`
                : `Base jurídica viva sincronizada diariamente com a API Oficial do Senado (${legislativeAlerts.length} alertas monitorados)`
            }
            className={`hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold ${
              postStudyLawNotifications.length > 0
                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300 animate-pulse'
                : 'bg-[#0B0F17] border-[#24324D] text-emerald-300'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>
              {postStudyLawNotifications.length > 0
                ? `${postStudyLawNotifications.length} Lei(s) Atualizada(s)`
                : 'Leis Vivas'}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-slate-400">Anti-Repetição:</span>
            <span className="font-bold text-white">{activeBlueprintQuestionHistoryCount} qst</span>
          </div>

          <button
            onClick={() => {
              setTempApiKey(apiKey);
              setShowApiModal(true);
            }}
            title={
              hasCloudGatewayAuth
                ? 'Gateway Seguro Supabase Edge Function ativo (chave Gemini protegida no servidor)'
                : 'Configurar chave Gemini local (opcional se logado em BD & RAG)'
            }
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              hasCloudGatewayAuth
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 hover:bg-emerald-500/25'
                : isValidKey
                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20'
                  : 'bg-red-500/15 border-red-500/50 text-red-300 hover:bg-red-500/25 animate-pulse'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>
              {hasCloudGatewayAuth
                ? 'Gateway Seguro Ativo'
                : isValidKey
                  ? 'API Local Conectada'
                  : 'Entrar / Chave API'}
            </span>
          </button>

          <button
            onClick={handleExportBackup}
            title="Exportar Snapshot JSON"
            className="p-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-slate-300 hover:text-white cursor-pointer"
          >
            <Download className="w-4 h-4" />
          </button>

          <label
            title="Importar Snapshot JSON"
            className="p-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-slate-300 hover:text-white cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <input type="file" accept=".json" onChange={handleImportBackup} className="hidden" />
          </label>

          <button
            onClick={handleResetProgress}
            title="Zerar Telemetria Local"
            className="p-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-slate-400 hover:text-red-400 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* ALERTA DE ERRO DA API */}
      {apiError && (
        <div className="bg-red-500/15 border border-red-500/50 rounded-2xl p-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h3 className="text-xs font-black text-red-300 uppercase">Atenção na Geração AI</h3>
              <p className="text-xs text-slate-200">{apiError}</p>
            </div>
          </div>
          <button
            onClick={() => setApiError('')}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* BARRA DE CARREGAMENTO DO 1º LOTE ÁGIL */}
      {isGeneratingFirstBatch && (
        <div className="bg-[#161F30] border border-amber-500/60 rounded-2xl p-5 shadow-2xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm font-bold text-amber-400">
            <Sparkles className="w-5 h-5 animate-spin shrink-0" />
            <span>{generationStatus}</span>
          </div>
          <span className="text-xs font-mono text-slate-300">Lote inicial &le; 6 itens</span>
        </div>
      )}

      {/* INDICADORES GLOBAIS DO EDITAL ATIVO */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#161F30] border border-[#24324D] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Projeção na Régua ({activeBlueprint.board})</span>
            <Award className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-white">
            {globalScore.totalQuestions > 0 ? globalScore.scaledScore : '---'}{' '}
            <span className="text-xs font-normal text-slate-400">
              / {activeBlueprint.scoringScale.max} (Corte: {activeBlueprint.scoringScale.passingScore})
            </span>
          </div>
        </div>

        <div className="bg-[#161F30] border border-[#24324D] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Itens Auditados no Edital</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-white">
            {globalScore.totalQuestions}{' '}
            <span className="text-xs font-normal text-slate-400">
              ({globalScore.correctCount} C • {globalScore.wrongCount} E • {globalScore.blankCount}{' '}
              Brancos)
            </span>
          </div>
          {activeModelUsed && (
            <div className="text-[10px] text-emerald-400/80 font-mono mt-1">
              Último motor: {activeModelUsed}
            </div>
          )}
        </div>

        <div className="bg-[#161F30] border border-[#24324D] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Perfil Auto-Adaptado de Pesos (Ω_k)</span>
            <Sliders className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xs font-bold text-purple-300 leading-snug">
            {decisionReport.weightsUsed.adaptationProfile}
          </div>
          <div className="text-[11px] text-slate-400 font-mono mt-1">
            w1={decisionReport.weightsUsed.w1Syllabus} w2={decisionReport.weightsUsed.w2ProficiencyGap}{' '}
            w3={decisionReport.weightsUsed.w3ErrorRecurrence} w5=
            {decisionReport.weightsUsed.w5EpistemicUncertainty}
          </div>
        </div>
      </div>

      {/* NOTIFICAÇÃO AUTOMÁTICA DE LEIS ATUALIZADAS APÓS O ESTUDO DO ALUNO */}
      <LegislativeUpdateBanner
        notifications={postStudyLawNotifications}
        isGeneratingQuiz={isGeneratingFirstBatch}
        onDismissAlert={handleDismissLawAlert}
        onRetrainUpdatedSubject={(subjectId, alertId) => {
          handleDismissLawAlert(alertId);
          void handleLaunchAiSession(6, subjectId);
        }}
      />

      {/* PAINEL GRÁFICO VISUAL DE EVOLUÇÃO, RADAR TRI vs. EBBINGHAUS E PERFIL COMPORTAMENTAL */}
      <StudentAnalyticsPanel
        blueprint={activeBlueprint}
        attempts={snapshot.attempts}
        subjectStates={decisionReport.subjectStates}
        calibrationMap={collectiveCalibrationMap}
      />

      {/* DECK DE REPETIÇÃO ESPAÇADA (SRS) E DIAGNÓSTICO MATEMÁTICO PÓS-PROVA */}
      <SpacedReviewDeck
        cards={srsReviewCards}
        boardName={activeBlueprint.board}
        isGenerating={isGeneratingFirstBatch}
        onTriggerSurgicalReview={(subjectId) => handleLaunchAiSession(6, subjectId)}
        onStartQuickFlashcardSession={() => setView('flashcards')}
      />

      {/* CENTRAL DE DISPARO DO STREAMING ADAPTATIVO */}
      <section className="bg-[#161F30] border border-amber-500/40 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <Target className="w-4 h-4 text-amber-400" />
            <span>Bateria Autônoma Guiada pelo Motor Matemático</span>
          </h2>
          <p className="text-xs text-slate-300">
            Plano do próximo lote (6 itens):{' '}
            {decisionReport.nextBatchPlan
              .map((s) => `${s.questionCount}x ${s.subjectName} [${s.recommendedLevel}]`)
              .join(' • ')}
          </p>
          <p className="text-[11px] text-slate-400">
            Baterias de 12 ou 24 questões abrem imediatamente com 6 itens e pré-carregam os demais silenciosamente em 2º plano.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Tamanho total da prova (Streaming) */}
          <select
            value={desiredQuestionCount}
            onChange={(e) => setDesiredQuestionCount(Number(e.target.value))}
            className="px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs font-bold text-white cursor-pointer"
          >
            <option value={6}>6 Questões (1 lote rápido)</option>
            <option value={12}>12 Questões (Streaming 2 lotes)</option>
            <option value={24}>24 Questões (Streaming 4 lotes)</option>
          </select>

          {/* Modo Estudo vs Exame */}
          <div className="flex bg-[#0B0F17] p-1 rounded-xl border border-[#24324D] text-xs font-bold">
            <button
              onClick={() => setSessionMode('study')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                sessionMode === 'study' ? 'bg-amber-500 text-[#0B0F17]' : 'text-slate-400'
              }`}
            >
              Estudo
            </button>
            <button
              onClick={() => setSessionMode('exam')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                sessionMode === 'exam' ? 'bg-amber-500 text-[#0B0F17]' : 'text-slate-400'
              }`}
            >
              Exame
            </button>
          </div>

          <button
            disabled={isGeneratingFirstBatch}
            onClick={() => handleLaunchAiSession(desiredQuestionCount)}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-lg shadow-amber-500/20"
          >
            <Play className="w-4 h-4 fill-[#0B0F17]" />
            <span>Gerar com Gemini AI</span>
          </button>

          {(() => {
            const officialSpec = getOfficialFullExamSpec(activeBlueprint);
            return (
              <button
                type="button"
                disabled={isGeneratingFirstBatch}
                onClick={() =>
                  void handleLaunchAiSession(
                    officialSpec.questionCount,
                    undefined,
                    'exam',
                    officialSpec.durationSeconds
                  )
                }
                title={`Simulado Oficial Completo em Modo Exame (${officialSpec.label}) com streaming contínuo em 2º plano`}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 disabled:opacity-40 text-emerald-200 text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Simulado Oficial ({officialSpec.label})</span>
              </button>
            );
          })()}

          <button
            disabled={isGeneratingFirstBatch}
            onClick={handleStartOfflineCalibration}
            title="Testar interface e telemetria sem consumir cota da API"
            className="px-3 py-2.5 rounded-xl bg-[#0B0F17] border border-[#24324D] hover:border-slate-500 text-slate-300 text-xs font-bold cursor-pointer"
          >
            Offline
          </button>

          {activeBlueprint.hasEssay && (
            <button
              type="button"
              onClick={() => setView('essay')}
              className="px-3.5 py-2.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Prova Discursiva (PC / Foto)</span>
            </button>
          )}

          {srsReviewCards.length > 0 && (
            <button
              type="button"
              onClick={() => setView('flashcards')}
              title="Revisão rápida em Flashcards (zero latência, offline, atualiza curva de Ebbinghaus)"
              className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5 fill-amber-400" />
              <span>Revisão Rápida ({srsReviewCards.length})</span>
            </button>
          )}
        </div>
      </section>

      {/* RANKING COGNITIVO S_K POR DISCIPLINA COM ATAQUE CIRÚRGICO */}
      <section className="bg-[#161F30] border border-[#24324D] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <Brain className="w-4 h-4 text-amber-400" />
            <span>Ranking Cognitivo das Disciplinas (Ordenado por Urgência Ω_k)</span>
          </h2>
          {activeBlueprint.penaltyFactor > 0 && (
            <span className="text-[11px] font-bold text-red-300 flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" />
              Fator Cebraspe Ativo (-{activeBlueprint.penaltyFactor})
            </span>
          )}
        </div>

        <div className="space-y-3">
          {decisionReport.subjectStates.map((st, idx) => (
            <div
              key={st.subjectId}
              className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-black flex items-center justify-center">
                    {idx + 1}º
                  </span>
                  <h3 className="text-sm font-bold text-white">{st.subjectName}</h3>
                  <span className="text-xs text-slate-400">
                    (Peso Edital: {Math.round(st.syllabusWeightP * 100)}%)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {st.collectiveSampleSize > 0 && (
                    <span
                      title="Recalibrado automaticamente pelos dados agregados k-anônimos da multidão no Supabase"
                      className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono font-bold flex items-center gap-1"
                    >
                      <Users className="w-3 h-3" />
                      <span>
                        n={st.collectiveSampleSize} ({st.meanCollectiveTimeGamma}x t)
                      </span>
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 font-mono font-bold">
                    Ω = {st.priorityOmega.toFixed(3)}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 font-mono font-bold uppercase">
                    {st.recommendedLevel} (b={st.targetDifficultyB})
                  </span>
                  <button
                    disabled={isGeneratingFirstBatch}
                    onClick={() => handleLaunchAiSession(6, st.subjectId)}
                    className="px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <Flame className="w-3 h-3" />
                    <span>Focar IA (+6)</span>
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {st.explainableDiagnosisPtBr}
              </p>
            </div>
          ))}
        </div>
      </section>

      {showCloudModal && (
        <CloudDatabaseModal
          blueprint={activeBlueprint}
          geminiApiKey={apiKey}
          localAttempts={snapshot.attempts}
          localCustomBlueprints={snapshot.customBlueprints}
          onMergedAttemptsFromCloud={(merged) => {
            const next = StorageAdapter.saveSnapshot({
              ...snapshot,
              attempts: merged,
            });
            setSnapshot(next);
            invalidateCollectiveCalibrationCache(activeBlueprint.id);
            fetchCollectiveCalibrationForBlueprint(activeBlueprint.id, true).then(
              setCollectiveCalibrationMap
            );
          }}
          onClose={() => setShowCloudModal(false)}
        />
      )}

      {showNewBlueprintModal && (
        <CustomBlueprintModal
          geminiApiKey={apiKey}
          onRequestApiKeySetup={() => {
            setShowNewBlueprintModal(false);
            setTempApiKey(apiKey);
            setShowApiModal(true);
          }}
          onClose={() => setShowNewBlueprintModal(false)}
          onSaveBlueprint={handleSaveCustomBlueprint}
        />
      )}

      {/* MODAL DE CONFIGURAÇÃO DA CHAVE GEMINI API */}
      {showApiModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#161F30] border border-[#24324D] rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Key className="w-4 h-4 text-amber-400" />
                <span>Chave da API Google Gemini</span>
              </h3>
              <button
                onClick={() => setShowApiModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Sua chave fica salva exclusivamente no <code className="text-amber-300">localStorage</code>{' '}
              do seu navegador para disparar os lotes adaptativos em tempo real.
            </p>

            <div className="relative">
              <input
                type={showKeyText ? 'text' : 'password'}
                value={tempApiKey}
                onChange={(e) => setTempApiKey(e.target.value)}
                placeholder="Cole sua chave AIzaSy..."
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs font-mono text-white focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowKeyText((s) => !s)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-white cursor-pointer"
              >
                {showKeyText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowApiModal(false)}
                className="px-3.5 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs font-bold text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveApiKey}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B0F17] text-xs font-black cursor-pointer"
              >
                Salvar Chave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
