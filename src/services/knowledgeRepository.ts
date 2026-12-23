import type { QuestionFormat } from '../types/examBlueprint.ts';
import type { QuestionItem } from '../types/telemetry.ts';
import type {
  ApexFidelityEvaluation,
  BoardStatisticalDna,
} from '../engine/examApexEvaluator.ts';
import {
  embeddingMemoryCache,
  generateGeminiEmbedding768,
  getCloudAuthSession,
  getCloudConfig,
} from './cloudSyncService.ts';
import {
  LruTtlMemoryCache,
  type MemoryCacheStats,
  normalizeCacheKey,
} from './memoryCache.ts';

export interface KnowledgeQueryRequest {
  blueprintId: string;
  board: string;
  subjectName: string;
  topic: string;
  keywords?: string[];
  geminiApiKey?: string;
}

export interface PastExamFewShotExample {
  examYear: number;
  organ: string;
  statement: string;
  correctOptionIds: string[];
  wordCount: number;
  styleTags: string[];
}

export interface KnowledgeQueryResult {
  excerpts: string[]; // Seção 3: Artigos/trechos normativos vindos de knowledge_chunks
  realExamExamples: PastExamFewShotExample[]; // Seção 2: Provas reais passadas da mesma banca
  sourceTag?: string;
}

interface HybridRpcRow {
  id: string;
  source_reference: string;
  content_excerpt: string;
  hybrid_score: number;
}

interface FewShotRpcRow {
  exam_year: number;
  organ: string;
  statement: string;
  correct_option_ids: string[];
  word_count: number;
  style_tags: string[];
}

const DNA_CACHE_TTL_MS = 10 * 60 * 1000; // 10 min
const RAG_SLOT_CACHE_TTL_MS = 30 * 60 * 1000; // 30 min por (banca + matéria + tópico + keywords)

const boardDnaCache = new LruTtlMemoryCache<BoardStatisticalDna | null>(
  'board-statistical-dna',
  30,
  DNA_CACHE_TTL_MS
);

const slotContextCache = new LruTtlMemoryCache<KnowledgeQueryResult | null>(
  'rag-and-fewshot-context',
  80,
  RAG_SLOT_CACHE_TTL_MS
);

function buildPublicHeaders(publishableKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: publishableKey,
  };
  if (publishableKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${publishableKey}`;
  }
  return headers;
}

/**
 * Conector Unificado das Seções 1, 2 e 3 do Supabase PostgreSQL (sa-east-1):
 * - Zero leis ou provas antigas estáticas no código do frontend.
 * - Busca em paralelo:
 *     (Seção 1) DNA estatístico real da banca (`board_style_profiles`);
 *     (Seção 2) Questões reais de provas passadas (`fetch_real_exam_few_shot`);
 *     (Seção 3) Dispositivos legais/técnicos vigentes (`search_knowledge_hybrid`).
 */
export const KnowledgeRepository = {
  enabled: true,

  async fetchBoardStatisticalDna(
    boardName: string
  ): Promise<BoardStatisticalDna | null> {
    if (!this.enabled || !boardName.trim()) return null;

    const cacheKey = normalizeCacheKey(boardName);

    return boardDnaCache.getOrLoad(
      cacheKey,
      async () => {
        const { projectUrl, publishableKey } = getCloudConfig();
        if (!projectUrl || !publishableKey) return null;

        const controller = new AbortController();
        const timer = globalThis.setTimeout(() => controller.abort(), 2500);

        try {
          const res = await fetch(
            `${projectUrl}/rest/v1/board_style_profiles?board_display_name=ilike.*${encodeURIComponent(
              boardName.split('/')[0].trim()
            )}*&limit=1`,
            {
              method: 'GET',
              headers: buildPublicHeaders(publishableKey),
              signal: controller.signal,
            }
          );

          if (!res.ok) return null;
          const rows = (await res.json()) as Array<Record<string, unknown>>;
          if (!Array.isArray(rows) || rows.length === 0) {
            return null;
          }

          const r = rows[0];
          return {
            boardSlug: String(r.board_slug || cacheKey),
            boardDisplayName: String(r.board_display_name || boardName),
            questionFormat: (r.question_format as QuestionFormat) || 'multiple_choice_5',
            avgStatementWords: Number(r.avg_statement_words || 38),
            stdStatementWords: Number(r.std_statement_words || 14),
            classicTrapPatterns: Array.isArray(r.classic_trap_patterns)
              ? (r.classic_trap_patterns as string[])
              : [],
          };
        } catch {
          return null;
        } finally {
          globalThis.clearTimeout(timer);
        }
      },
      { shouldCache: (dna) => dna !== null }
    );
  },

  async fetchContextForSlot(
    query: KnowledgeQueryRequest
  ): Promise<KnowledgeQueryResult | null> {
    if (!this.enabled) return null;

    const { projectUrl, publishableKey } = getCloudConfig();
    if (!projectUrl || !publishableKey) return null;

    const sortedKw = (query.keywords || []).slice(0, 3).map(normalizeCacheKey).sort();
    const cacheKey = normalizeCacheKey(
      `${query.board.split('/')[0]}::${query.subjectName}::${query.topic}::${sortedKw.join('|')}`
    );

    return slotContextCache.getOrLoad(
      cacheKey,
      async () => {
        const searchTerms = [
          query.topic,
          ...(query.keywords || []).slice(0, 3),
        ].join(' ');

        const queryEmbedding = query.geminiApiKey
          ? await generateGeminiEmbedding768(query.geminiApiKey, searchTerms)
          : null;

        const controller = new AbortController();
        const timeoutId = globalThis.setTimeout(() => controller.abort(), 3500);
        const headers = buildPublicHeaders(publishableKey);

        try {
          const [ragRes, fewShotRes] = await Promise.all([
            fetch(`${projectUrl}/rest/v1/rpc/search_knowledge_hybrid`, {
              method: 'POST',
              headers,
              signal: controller.signal,
              body: JSON.stringify({
                p_subject_name: query.subjectName,
                p_topic: query.topic,
                p_query_text: searchTerms,
                p_query_embedding: queryEmbedding,
                p_match_count: 3,
              }),
            }).catch(() => null),
            fetch(`${projectUrl}/rest/v1/rpc/fetch_real_exam_few_shot`, {
              method: 'POST',
              headers,
              signal: controller.signal,
              body: JSON.stringify({
                p_board: query.board.split('/')[0].trim(),
                p_subject_name: query.subjectName,
                p_topic: query.topic,
                p_limit: 2,
              }),
            }).catch(() => null),
          ]);

          const ragRows =
            ragRes && ragRes.ok ? ((await ragRes.json()) as HybridRpcRow[]) : [];
          const fewShotRows =
            fewShotRes && fewShotRes.ok
              ? ((await fewShotRes.json()) as FewShotRpcRow[])
              : [];

          const excerpts = Array.isArray(ragRows)
            ? ragRows.map((r) => `[${r.source_reference}] ${r.content_excerpt}`)
            : [];

          const realExamExamples: PastExamFewShotExample[] = Array.isArray(fewShotRows)
            ? fewShotRows.map((f) => ({
                examYear: Number(f.exam_year),
                organ: String(f.organ),
                statement: String(f.statement),
                correctOptionIds: Array.isArray(f.correct_option_ids)
                  ? f.correct_option_ids
                  : [],
                wordCount: Number(f.word_count || 30),
                styleTags: Array.isArray(f.style_tags) ? f.style_tags : [],
              }))
            : [];

          if (excerpts.length === 0 && realExamExamples.length === 0) {
            return null;
          }

          return {
            excerpts,
            realExamExamples,
            sourceTag: 'supabase-sections-2-and-3',
          };
        } catch {
          return null;
        } finally {
          globalThis.clearTimeout(timeoutId);
        }
      },
      { shouldCache: (result) => result !== null }
    );
  },

  /**
   * Retorna métricas em tempo real dos caches em RAM (hits, misses, deduped, evictions)
   */
  getCacheStats(): MemoryCacheStats[] {
    return [
      slotContextCache.getStats(),
      boardDnaCache.getStats(),
      embeddingMemoryCache.getStats(),
    ];
  },

  /**
   * Invalida o cache RAG em memória (útil logo após indexar novas leis ou receber alerta legislativo).
   */
  clearMemoryCaches(): void {
    slotContextCache.clear();
    boardDnaCache.clear();
  },

  /**
   * Registra assincronamente (fire-and-forget quando autenticado) questões que atingiram
   * alta fidelidade no laboratório evolutivo `apex_synthetic_benchmarks` (Seção 2B).
   */
  async recordApexBenchmarksAsync(
    board: string,
    items: Array<{
      question: QuestionItem;
      subjectName: string;
      evaluation: ApexFidelityEvaluation;
    }>
  ): Promise<void> {
    const session = getCloudAuthSession();
    if (!session || items.length === 0) return;

    const { projectUrl, publishableKey } = getCloudConfig();
    if (!projectUrl || !publishableKey) return;

    const rows = items.map(({ question, subjectName, evaluation }) => ({
      blueprint_id: question.blueprintId,
      board,
      subject_tag: subjectName,
      topic_tag: question.topic,
      question_json: question,
      length_z_score: evaluation.lengthZScore,
      style_alignment_score: evaluation.styleAlignmentScore,
      distractor_quality_score: evaluation.distractorQualityScore,
      legal_precision_score: evaluation.legalPrecisionScore,
      fidelity_apex_score: evaluation.fidelityApexScore,
      critique_notes: evaluation.critiqueNotes.join(' | ') || null,
      source_model: question.sourceModel || null,
    }));

    try {
      await fetch(`${projectUrl}/rest/v1/apex_synthetic_benchmarks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: publishableKey,
          Authorization: `Bearer ${session.accessToken}`,
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(rows),
      });
    } catch {
      // Silencioso para nunca impactar o aluno
    }
  },
};
