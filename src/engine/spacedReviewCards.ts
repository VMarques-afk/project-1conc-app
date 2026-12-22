import type { ExamBlueprint } from '../types/examBlueprint.ts';
import type { AttemptTelemetry, QuestionItem } from '../types/telemetry.ts';
import {
  type BehavioralQuadrant,
  diagnoseSingleAttempt,
  evaluateSubjectBehaviorAndMemory,
} from './behavioralAndMemory.ts';
import {
  type CollectiveCalibrationMap,
  applyCollectiveCalibrationToAttempt,
} from './collectiveCalibrator.ts';

export type ReviewCardCategory =
  | 'error_recovery' // Erro real (pressa, pegadinha ou lacuna conceitual)
  | 'fragile_hit' // Acertou, mas com alta hesitação eta >= 0.6 (provável chute/eliminação)
  | 'strategic_blank' // Deixada em branco (ex.: Cebraspe PF) -> transformar branco em ponto líquido
  | 'ebbinghaus_decay'; // Assunto antigo cuja retenção R_k(Delta t) caiu abaixo de 75%

export interface AdaptiveReviewCard {
  id: string;
  category: ReviewCardCategory;
  urgencyScore: number; // Ordena os cards mais críticos primeiro
  subjectId: string;
  subjectName: string;
  topic: string;
  keywords: string[];
  quadrant: BehavioralQuadrant;
  badgeLabel: string;
  explainableMathHeadline: string; // Ex.: "Domínio Frágil: acertou, mas trocou de opção 2x e levou +42% do tempo..."
  retentionPercent: number;
  hoursUntilReviewDue: number;
  questionSnippet: string;
  correctAnswerText: string;
  successReinforcement: string;
  trapExplanation: string;
}

/**
 * Sintetiza os Cards Adaptativos de Repetição Espaçada (SRS) cruzando:
 * - Telemetria comportamental de cada tentativa (tempo t_i, trocas m_i, quadrante)
 * - Curva de esquecimento de Ebbinghaus R_k(Delta t) da disciplina
 * - Histórico recente de questões para exibir gabarito e radar de pegadinha da banca
 */
export function buildAdaptiveReviewCards(
  blueprint: ExamBlueprint,
  questionHistory: QuestionItem[],
  allAttempts: AttemptTelemetry[],
  maxCards: number = 12,
  nowTimestampMs: number = Date.now(),
  calibrationMap?: CollectiveCalibrationMap
): AdaptiveReviewCard[] {
  const bpAttempts = allAttempts.filter((a) => a.blueprintId === blueprint.id);
  if (bpAttempts.length === 0) return [];

  const questionMap = new Map<string, QuestionItem>();
  for (const q of questionHistory) {
    if (q.blueprintId === blueprint.id) {
      questionMap.set(q.id, q);
    }
  }

  // Pré-calcula métricas de Ebbinghaus R_k por disciplina (com multiplicador temporal coletivo)
  const subjectMemoryMap = new Map<
    string,
    ReturnType<typeof evaluateSubjectBehaviorAndMemory>
  >();
  for (const subj of blueprint.subjects) {
    const subjAtts = bpAttempts
      .filter((a) => a.subjectId === subj.id)
      .map((a) => applyCollectiveCalibrationToAttempt(a, calibrationMap).calibratedAttempt);

    subjectMemoryMap.set(
      subj.id,
      evaluateSubjectBehaviorAndMemory(
        subjAtts,
        nowTimestampMs,
        (att) => applyCollectiveCalibrationToAttempt(att, calibrationMap).timeMultiplierGamma
      )
    );
  }

  // Analisa da tentativa mais recente para a mais antiga, evitando cards duplicados da mesma questão
  const sortedDesc = [...bpAttempts].sort((a, b) => b.timestamp - a.timestamp);
  const seenQuestions = new Set<string>();
  const cards: AdaptiveReviewCard[] = [];

  for (const rawAtt of sortedDesc) {
    if (seenQuestions.has(rawAtt.questionId)) continue;
    seenQuestions.add(rawAtt.questionId);

    const { calibratedAttempt: att, timeMultiplierGamma } =
      applyCollectiveCalibrationToAttempt(rawAtt, calibrationMap);
    const diag = diagnoseSingleAttempt(att, timeMultiplierGamma);
    const subj = blueprint.subjects.find((s) => s.id === att.subjectId);
    const subjName = subj?.name || att.subjectId;
    const mem = subjectMemoryMap.get(att.subjectId);
    const retentionPercent = mem ? Math.round(mem.retentionR * 100) : 100;
    const hoursDue = mem ? mem.hoursUntilReviewDue : 24;

    let category: ReviewCardCategory | null = null;
    let badgeLabel = '';
    let urgencyScore = 0;
    let explainableMathHeadline = '';

    const timeDiffPct = Math.round((diag.tau - 1) * 100);
    const paceLabel =
      timeDiffPct > 0
        ? `${timeDiffPct}% acima do tempo esperado`
        : `${Math.abs(timeDiffPct)}% abaixo do tempo esperado`;

    if (att.isCorrect === false) {
      category = 'error_recovery';
      if (diag.quadrant === 'deep_conceptual_gap') {
        badgeLabel = 'Lacuna Conceitual';
        urgencyScore = 0.95;
        explainableMathHeadline = `Lacuna Conceitual: erro após ${att.timeSpentSeconds}s (${paceLabel}) — revisão imediata de base agendada.`;
      } else if (diag.quadrant === 'rushed_attention_error') {
        badgeLabel = 'Erro por Pressa';
        urgencyScore = 0.88;
        explainableMathHeadline = `Leitura Apressada: marcou em apenas ${att.timeSpentSeconds}s (${Math.round(diag.tau * 100)}% do tempo ideal) — atenção à literalidade da banca.`;
      } else {
        badgeLabel = 'Queda em Pegadinha';
        urgencyScore = 0.85;
        explainableMathHeadline = `Armadilha da Banca: ritmo normal (${att.timeSpentSeconds}s), mas houve inversão conceitual (${att.optionSwitches} troca(s)).`;
      }
    } else if (att.isCorrect === null) {
      category = 'strategic_blank';
      badgeLabel = 'Omissão Estratégica (Branco)';
      urgencyScore = 0.78;
      explainableMathHeadline = `Deixada em Branco após ${att.timeSpentSeconds}s: protegeu sua nota líquida, mas precisamos converter este tópico em ponto ganho.`;
    } else if (diag.quadrant === 'fragile_guess_or_elimination') {
      category = 'fragile_hit';
      badgeLabel = 'Domínio Frágil (Hesitação)';
      urgencyScore = 0.82;
      explainableMathHeadline = `Domínio Frágil: você acertou, mas hesitou (${att.optionSwitches} troca(s), ${paceLabel}, η=${diag.eta}) — revisão agendada para ~${Math.max(6, hoursDue)}h.`;
    } else if (mem && mem.needsSpacedReview) {
      category = 'ebbinghaus_decay';
      badgeLabel = 'Revisão Ebbinghaus (<75%)';
      urgencyScore = 0.75 + (0.75 - mem.retentionR);
      explainableMathHeadline = `Curva de Esquecimento: retenção estimada caiu para ${retentionPercent}% — hora de reativar a memória de longo prazo.`;
    }

    if (!category) continue;

    const matchedQuestion = questionMap.get(att.questionId);
    const correctAnswerText = matchedQuestion
      ? matchedQuestion.options
          .filter((o) => matchedQuestion.correctOptionIds.includes(o.id))
          .map((o) => `${o.id.toUpperCase()}: ${o.text}`)
          .join(' | ')
      : 'Consulte nova bateria adaptativa deste tópico';

    cards.push({
      id: `srs-${att.questionId}-${att.timestamp}`,
      category,
      urgencyScore,
      subjectId: att.subjectId,
      subjectName: subjName,
      topic: att.topic,
      keywords: att.keywords?.length ? att.keywords : [att.topic],
      quadrant: diag.quadrant,
      badgeLabel,
      explainableMathHeadline,
      retentionPercent,
      hoursUntilReviewDue: hoursDue,
      questionSnippet:
        matchedQuestion?.statement ||
        `Tópico auditado em telemetria: "${att.topic}" (${subjName}).`,
      correctAnswerText,
      successReinforcement:
        matchedQuestion?.feedback.successReinforcement ||
        `Reforce os conceitos-chave [${(att.keywords || [att.topic]).join(', ')}] na próxima bateria.`,
      trapExplanation:
        matchedQuestion?.feedback.trapExplanation ||
        `A banca ${blueprint.board} explora distinções finas neste tópico.`,
    });
  }

  return cards
    .sort((a, b) => b.urgencyScore - a.urgencyScore)
    .slice(0, maxCards);
}
