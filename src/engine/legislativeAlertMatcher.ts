import type { ExamBlueprint } from '../types/examBlueprint.ts';
import type { AttemptTelemetry } from '../types/telemetry.ts';

export interface LegislativeDailyAlert {
  id: string;
  normIdentifier: string; // Ex.: 'LEI-15340-2026'
  normTitle: string;
  officialUrl: string | null;
  affectedSubjectTags: string[];
  affectedTopics: string[];
  affectedKeywords: string[];
  changeSummaryPtBr: string;
  previousRuleSummary: string | null;
  newRuleSummary: string;
  publishedAtMs: number;
}

export interface PostStudyLegislativeNotification {
  alert: LegislativeDailyAlert;
  matchedSubjectId: string;
  matchedSubjectName: string;
  matchedTopics: string[];
  studentStudiedAtMs: number; // Quando o aluno estudou a regra antiga
  daysBetweenStudyAndLawChange: number;
  urgentHeadlinePtBr: string;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function hasSemanticOverlap(listA: string[], listB: string[]): boolean {
  if (listA.length === 0 || listB.length === 0) return false;
  const normA = listA.map(normalizeToken).filter((s) => s.length >= 3);
  const normB = listB.map(normalizeToken).filter((s) => s.length >= 3);

  for (const a of normA) {
    for (const b of normB) {
      if (a.includes(b) || b.includes(a)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Detector Temporal Cirúrgico de Atualização Legislativa Pós-Estudo:
 * Só dispara notificação prioritária quando duas condições simultâneas ocorrem:
 *   1) Interseção Temática: a nova norma afeta disciplina/tópico/conceito que o aluno JÁ ESTUDOU;
 *   2) Ordem Temporal Estrita: `alert.publishedAtMs > attempt.timestamp`
 *      (a lei mudou DEPOIS que o aluno estudou aquele conteúdo, exigindo atualização da memória!).
 */
export function matchPostStudyLegislativeUpdates(params: {
  blueprint: ExamBlueprint;
  attempts: AttemptTelemetry[];
  alerts: LegislativeDailyAlert[];
  dismissedAlertIds?: string[];
}): PostStudyLegislativeNotification[] {
  const { blueprint, attempts, alerts, dismissedAlertIds = [] } = params;
  if (attempts.length === 0 || alerts.length === 0) return [];

  const dismissedSet = new Set(dismissedAlertIds);
  const bpAttempts = attempts.filter((a) => a.blueprintId === blueprint.id);
  if (bpAttempts.length === 0) return [];

  const notifications: PostStudyLegislativeNotification[] = [];

  for (const alert of alerts) {
    if (dismissedSet.has(alert.id) || dismissedSet.has(alert.normIdentifier)) {
      continue;
    }

    // Procura tentativas ANTERIORES à publicação da lei nova (`att.timestamp < alert.publishedAtMs`)
    let matchedSubjId = '';
    let matchedSubjName = '';
    let earliestPriorStudyMs = Infinity;
    const matchedTopicsSet = new Set<string>();

    for (const att of bpAttempts) {
      if (att.timestamp >= alert.publishedAtMs) {
        // Se o aluno só estudou DEPOIS da lei nova, ele já aprendeu com o RAG atualizado!
        continue;
      }

      const subj = blueprint.subjects.find((s) => s.id === att.subjectId);
      const subjName = subj?.name || att.subjectId;

      const subjectHit = hasSemanticOverlap([subjName], alert.affectedSubjectTags);
      const topicHit = hasSemanticOverlap([att.topic], alert.affectedTopics);
      const keywordHit = hasSemanticOverlap(att.keywords || [], [
        ...alert.affectedKeywords,
        ...alert.affectedTopics,
      ]);

      // Exige batida de tópico/keyword ou batida direta da disciplina jurídica afetada
      if ((subjectHit && (topicHit || keywordHit)) || (topicHit && keywordHit) || subjectHit) {
        matchedSubjId = att.subjectId;
        matchedSubjName = subjName;
        matchedTopicsSet.add(att.topic);
        if (att.timestamp < earliestPriorStudyMs) {
          earliestPriorStudyMs = att.timestamp;
        }
      }
    }

    if (matchedSubjId && earliestPriorStudyMs < Infinity) {
      const daysDiff = Number(
        Math.max(0, (alert.publishedAtMs - earliestPriorStudyMs) / MS_PER_DAY).toFixed(1)
      );
      const studyDateStr = new Date(earliestPriorStudyMs).toLocaleDateString('pt-BR');

      notifications.push({
        alert,
        matchedSubjectId: matchedSubjId,
        matchedSubjectName: matchedSubjName,
        matchedTopics: Array.from(matchedTopicsSet),
        studentStudiedAtMs: earliestPriorStudyMs,
        daysBetweenStudyAndLawChange: daysDiff,
        urgentHeadlinePtBr: `Atenção: você estudou "${matchedSubjName}" em ${studyDateStr}, e a ${alert.normTitle} alterou essa matéria posteriormente!`,
      });
    }
  }

  return notifications.sort((a, b) => b.alert.publishedAtMs - a.alert.publishedAtMs);
}
