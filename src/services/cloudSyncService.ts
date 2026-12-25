import type {
  ExamBlueprint,
  StudyCategoryTrack,
} from '../types/examBlueprint.ts';
import type { AttemptTelemetry } from '../types/telemetry.ts';
import { validateBlueprint } from '../data/presets.ts';
import {
  type CollectiveCalibrationMap,
  type RawCollectiveTopicStats,
  buildCollectiveCalibrationMap,
} from '../engine/collectiveCalibrator.ts';
import type { LegislativeDailyAlert } from '../engine/legislativeAlertMatcher.ts';
import {
  LruTtlMemoryCache,
  normalizeCacheKey,
} from './memoryCache.ts';

const CLOUD_CONFIG_STORAGE = '1conc_supabase_config_v1';
const CLOUD_AUTH_STORAGE = '1conc_supabase_auth_session_v1';
const CALIBRATION_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos em RAM
const EMBEDDING_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas em RAM (vetor de tópico não muda todo minuto!)

// Cache LRU de embeddings 768d: máx 150 vetores (~450 KB em RAM) => corta ~85% das chamadas pagas!
export const embeddingMemoryCache = new LruTtlMemoryCache<number[] | null>(
  'gemini-embeddings-768d',
  150,
  EMBEDDING_CACHE_TTL_MS
);

const calibrationMemoryCache = new Map<
  string,
  { expiresAt: number; map: CollectiveCalibrationMap }
>();

let catalogBlueprintsCache: {
  expiresAt: number;
  items: ExamBlueprint[];
} | null = null;
const CATALOG_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos em RAM

let legislativeAlertsCache: {
  expiresAt: number;
  items: LegislativeDailyAlert[];
} | null = null;
const ALERTS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos em RAM

// Lê exclusivamente de variáveis de ambiente (.env.local no Vite ou process.env no Node), sem IDs fixos no Git
const viteEnv =
  typeof import.meta !== 'undefined'
    ? (import.meta as unknown as { env?: Record<string, string> }).env
    : undefined;
const nodeEnv =
  typeof globalThis !== 'undefined' &&
  'process' in globalThis &&
  typeof (globalThis as unknown as { process?: { env?: Record<string, string> } }).process
    ?.env === 'object'
    ? (globalThis as unknown as { process: { env: Record<string, string> } }).process.env
    : undefined;

const DEFAULT_SUPABASE_URL =
  viteEnv?.VITE_SUPABASE_URL || nodeEnv?.VITE_SUPABASE_URL || '';

const DEFAULT_SUPABASE_KEY =
  viteEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  nodeEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  '';

export interface CloudConnectionConfig {
  projectUrl: string;
  publishableKey: string;
}

export interface CloudAuthSession {
  accessToken: string;
  userId: string;
  email: string;
}

export interface LegislationChunkDraft {
  board_filter: string | null;
  subject_tag: string;
  topic_tag: string;
  source_reference: string;
  content_excerpt: string;
  keywords: string[];
  embedding?: number[] | null;
}

export function getCloudConfig(): CloudConnectionConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CLOUD_CONFIG_STORAGE);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CloudConnectionConfig>;
        if (parsed.projectUrl && parsed.publishableKey) {
          return {
            projectUrl: parsed.projectUrl.replace(/\/+$/, ''),
            publishableKey: parsed.publishableKey.trim(),
          };
        }
      }
    }
  } catch {
    // Usa fallback padrão
  }

  return {
    projectUrl: DEFAULT_SUPABASE_URL.replace(/\/+$/, ''),
    publishableKey: DEFAULT_SUPABASE_KEY.trim(),
  };
}

export function saveCloudConfig(config: CloudConnectionConfig): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(
      CLOUD_CONFIG_STORAGE,
      JSON.stringify({
        projectUrl: config.projectUrl.replace(/\/+$/, ''),
        publishableKey: config.publishableKey.trim(),
      })
    );
  }
}

export function getCloudAuthSession(): CloudAuthSession | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CLOUD_AUTH_STORAGE);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CloudAuthSession>;
      if (parsed.accessToken && parsed.userId) {
        return parsed as CloudAuthSession;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function signOutCloudSession(): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(CLOUD_AUTH_STORAGE);
  }
}

function buildRestHeaders(accessToken?: string): Record<string, string> {
  const { publishableKey } = getCloudConfig();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: publishableKey,
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  } else if (publishableKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${publishableKey}`;
  }
  return headers;
}

/**
 * Gera vetor semântico de 768 dimensões via Gateway Seguro (ou chave local)
 * com Cache LRU 24h + Deduplicação In-Flight para zerar gastos repetidos no mesmo tópico!
 */
export async function generateGeminiEmbedding768(
  geminiApiKey: string,
  text: string
): Promise<number[] | null> {
  const cleanText = text.trim();
  if (cleanText.length < 5) return null;

  const cacheKey = normalizeCacheKey(cleanText.slice(0, 600));

  return embeddingMemoryCache.getOrLoad(
    cacheKey,
    async () => {
      const session = getCloudAuthSession();
      const { projectUrl, publishableKey } = getCloudConfig();

      // 1) Rota Segura via Supabase Edge Function (esconde a chave Gemini do cliente)
      if (session?.accessToken && projectUrl && publishableKey) {
        const controller = new AbortController();
        const timer = globalThis.setTimeout(() => controller.abort(), 2200);
        try {
          const gwRes = await fetch(`${projectUrl}/functions/v1/gemini-gateway`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: publishableKey,
              Authorization: `Bearer ${session.accessToken}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              action: 'embed',
              text: cleanText.slice(0, 2500),
              outputDimensionality: 768,
            }),
          });
          if (gwRes.ok) {
            const gwData = (await gwRes.json()) as { embedding?: number[] | null };
            if (Array.isArray(gwData.embedding) && gwData.embedding.length === 768) {
              return gwData.embedding;
            }
          }
        } catch {
          // Fallback abaixo se houver chave local
        } finally {
          globalThis.clearTimeout(timer);
        }
      }

      // 2) Fallback local (se o usuário configurou chave própria)
      const cleanKey = geminiApiKey.trim();
      if (!cleanKey) return null;

      const controller = new AbortController();
      const timer = globalThis.setTimeout(() => controller.abort(), 1800);

      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${encodeURIComponent(cleanKey)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': cleanKey,
            },
            signal: controller.signal,
            body: JSON.stringify({
              model: 'models/gemini-embedding-001',
              content: { parts: [{ text: cleanText.slice(0, 2500) }] },
              outputDimensionality: 768,
            }),
          }
        );

        if (!res.ok) return null;
        const data = (await res.json()) as { embedding?: { values?: number[] } };
        const values = data?.embedding?.values;
        return Array.isArray(values) && values.length === 768 ? values : null;
      } catch {
        return null;
      } finally {
        globalThis.clearTimeout(timer);
      }
    },
    {
      // Só memoriza vetores válidos (evita cachear falha momentânea de rede)
      shouldCache: (val) => Array.isArray(val) && val.length === 768,
    }
  );
}

/**
 * Fatia automaticamente textos longos de leis secas, súmulas ou resumos técnicos
 * por dispositivo legal ("Art. 1º", "Art. 144", "Súmula...") sem manter o texto no código.
 */
export function chunkLegislationOrTechnicalText(params: {
  rawText: string;
  sourceTitle: string;
  subjectTag: string;
  topicTag: string;
  boardFilter?: string;
}): LegislationChunkDraft[] {
  const cleaned = params.rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  // Divide antes de "Art. X" ou "Súmula X" mantendo o cabeçalho junto do artigo
  const blocks = cleaned
    .split(/\n(?=(?:Art\.?\s*\d+|S[úu]mula(?:\s+Vinculante)?\s+\d+))/i)
    .map((b) => b.trim())
    .filter((b) => b.length >= 25);

  const normalizedBlocks: string[] = [];
  for (const block of blocks) {
    if (block.length <= 1200) {
      normalizedBlocks.push(block);
    } else {
      // Subdivide artigos muito extensos por parágrafos duplos ou fatias de ~1000 chars
      const paragraphs = block.split(/\n{2,}/);
      let buffer = '';
      for (const p of paragraphs) {
        if ((buffer + '\n' + p).length > 1100 && buffer.length >= 40) {
          normalizedBlocks.push(buffer.trim());
          buffer = p;
        } else {
          buffer = buffer ? `${buffer}\n${p}` : p;
        }
      }
      if (buffer.trim().length >= 25) {
        normalizedBlocks.push(buffer.trim());
      }
    }
  }

  return normalizedBlocks.map((excerpt, idx) => {
    const artMatch = excerpt.match(/^(Art\.?\s*\d+[º°A-Za-z-]*|S[úu]mula(?:\s+Vinculante)?\s+\d+)/i);
    const refSuffix = artMatch ? artMatch[1] : `Trecho ${idx + 1}`;

    return {
      board_filter: params.boardFilter?.trim() || null,
      subject_tag: params.subjectTag,
      topic_tag: params.topicTag,
      source_reference: `${params.sourceTitle.trim()} — ${refSuffix}`,
      content_excerpt: excerpt,
      keywords: [params.topicTag, refSuffix],
    };
  });
}

/**
 * Envia fatias de legislação/material direto para a tabela public.knowledge_chunks no Supabase.
 */
export async function ingestKnowledgeChunksToDatabase(
  chunks: LegislationChunkDraft[],
  geminiApiKey: string = ''
): Promise<{ insertedCount: number }> {
  if (chunks.length === 0) return { insertedCount: 0 };
  const { projectUrl } = getCloudConfig();
  const session = getCloudAuthSession();

  // Gera embeddings semânticos 768d quando a chave Gemini está disponível (em lotes leves)
  const enrichedChunks: LegislationChunkDraft[] = [];
  for (const c of chunks) {
    const emb = geminiApiKey
      ? await generateGeminiEmbedding768(
          geminiApiKey,
          `${c.source_reference} | ${c.topic_tag}: ${c.content_excerpt}`
        )
      : null;
    enrichedChunks.push({ ...c, embedding: emb });
  }

  const res = await fetch(`${projectUrl}/rest/v1/knowledge_chunks`, {
    method: 'POST',
    headers: {
      ...buildRestHeaders(session?.accessToken),
      Prefer: 'return=minimal',
    },
    body: JSON.stringify(enrichedChunks),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Erro ao gravar acervo no Supabase (${res.status}): ${errText}`);
  }

  return { insertedCount: enrichedChunks.length };
}

/**
 * Conta quantos dispositivos/artigos já estão indexados no banco em nuvem.
 */
export async function fetchKnowledgeChunksCount(): Promise<number | null> {
  const { projectUrl } = getCloudConfig();
  if (!projectUrl) return null;

  try {
    const res = await fetch(`${projectUrl}/rest/v1/knowledge_chunks?select=id`, {
      method: 'HEAD',
      headers: {
        ...buildRestHeaders(),
        Prefer: 'count=exact',
      },
    });
    if (!res.ok) return null;
    const range = res.headers.get('content-range') || '';
    const totalStr = range.split('/')[1];
    return totalStr ? Number(totalStr) : null;
  } catch {
    return null;
  }
}

export class EmailConfirmationRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailConfirmationRequiredError';
  }
}

function translateAuthError(rawMsg: string): string {
  const lower = rawMsg.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirme seu e-mail pelo link enviado antes de entrar.';
  }
  if (lower.includes('already registered') || lower.includes('user already exists')) {
    return 'Este e-mail já possui conta. Use a aba "Entrar".';
  }
  if (lower.includes('password should be at least')) {
    return 'A senha precisa ter pelo menos 6 caracteres.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Muitas tentativas em sequência. Aguarde alguns instantes e tente de novo.';
  }
  return rawMsg;
}

/**
 * Login ou Cadastro via Supabase Auth REST (com redirect_to correto e mensagens em PT-BR).
 */
export async function authenticateCloudCandidate(
  email: string,
  password: string,
  mode: 'signin' | 'signup'
): Promise<CloudAuthSession> {
  const { projectUrl, publishableKey } = getCloudConfig();
  const redirectOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/login`
      : '';

  const endpoint =
    mode === 'signup'
      ? `${projectUrl}/auth/v1/signup${
          redirectOrigin ? `?redirect_to=${encodeURIComponent(redirectOrigin)}` : ''
        }`
      : `${projectUrl}/auth/v1/token?grant_type=password`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: publishableKey,
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    id?: string;
    email?: string;
    user?: { id?: string; email?: string };
    msg?: string;
    error_description?: string;
    message?: string;
  };

  if (!res.ok) {
    const rawError =
      data.error_description ||
      data.msg ||
      data.message ||
      'Não foi possível autenticar agora.';
    throw new Error(translateAuthError(rawError));
  }

  // Quando a confirmação de e-mail está ativada no Supabase, /signup retorna 200 sem access_token
  if (mode === 'signup' && !data.access_token && (data.user?.id || data.id)) {
    throw new EmailConfirmationRequiredError(
      'Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme e volte aqui para entrar.'
    );
  }

  const userId = data.user?.id || data.id;
  if (!data.access_token || !userId) {
    throw new Error('E-mail ou senha incorretos.');
  }

  const session: CloudAuthSession = {
    accessToken: data.access_token,
    userId,
    email: data.user?.email || data.email || email.trim(),
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(CLOUD_AUTH_STORAGE, JSON.stringify(session));
  }

  return session;
}

/**
 * Solicita o envio de e-mail de redefinição de senha via Supabase Auth.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('Informe o e-mail da sua conta.');
  }

  const { projectUrl, publishableKey } = getCloudConfig();
  const redirectTo =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/redefinir-senha`
      : '';

  const endpoint = `${projectUrl}/auth/v1/recover${
    redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : ''
  }`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: publishableKey,
    },
    body: JSON.stringify({ email: cleanEmail }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      msg?: string;
      error_description?: string;
      message?: string;
    };
    const raw = data.error_description || data.msg || data.message || 'Não foi possível enviar o e-mail agora.';
    throw new Error(translateAuthError(raw));
  }
}

/**
 * Define uma nova senha usando o access_token recebido no link de recuperação.
 */
export async function updateUserPassword(
  recoveryAccessToken: string,
  newPassword: string
): Promise<void> {
  if (!recoveryAccessToken) {
    throw new Error('Link de recuperação inválido ou expirado. Solicite um novo.');
  }
  if (newPassword.length < 6) {
    throw new Error('A nova senha precisa ter pelo menos 6 caracteres.');
  }

  const { projectUrl, publishableKey } = getCloudConfig();
  const res = await fetch(`${projectUrl}/auth/v1/user`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      apikey: publishableKey,
      Authorization: `Bearer ${recoveryAccessToken}`,
    },
    body: JSON.stringify({ password: newPassword }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      msg?: string;
      error_description?: string;
      message?: string;
    };
    const raw = data.error_description || data.msg || data.message || 'Não foi possível atualizar a senha.';
    throw new Error(translateAuthError(raw));
  }
}

/**
 * Sincronização Bidirecional Idempotente Offline-First (Local <-> Supabase Cloud):
 * 1. Envia tentativas locais e editais customizados para o banco (sem duplicar graças ao client_sync_key).
 * 2. Baixa tentativas feitas em outros dispositivos e devolve a lista consolidada para o motor S_k.
 */
export async function syncProgressBidirectional(params: {
  localAttempts: AttemptTelemetry[];
  localCustomBlueprints: ExamBlueprint[];
}): Promise<{
  mergedAttempts: AttemptTelemetry[];
  pushedCount: number;
  pulledCount: number;
}> {
  const session = getCloudAuthSession();
  if (!session) {
    throw new Error('Autentique sua conta para sincronizar sua telemetria privada via RLS.');
  }

  const { projectUrl } = getCloudConfig();
  const headers = buildRestHeaders(session.accessToken);

  // 1. Sincroniza editais customizados (se houver)
  if (params.localCustomBlueprints.length > 0) {
    const bpRows = params.localCustomBlueprints.map((bp) => ({
      id: bp.id,
      user_id: session.userId,
      title: bp.title,
      board: bp.board,
      question_format: bp.questionFormat,
      penalty_factor: bp.penaltyFactor,
      scoring_scale: bp.scoringScale,
      has_essay: bp.hasEssay,
      essay_rubric: bp.essayRubric || null,
      subjects: bp.subjects,
    }));

    await fetch(`${projectUrl}/rest/v1/user_blueprints?on_conflict=user_id,id`, {
      method: 'POST',
      headers: {
        ...headers,
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(bpRows),
    });
  }

  // 2. Envia telemetria local (Upsert idempotente por client_sync_key)
  let pushedCount = 0;
  if (params.localAttempts.length > 0) {
    const rows = params.localAttempts.map((a) => ({
      user_id: session.userId,
      client_sync_key: `${a.questionId}::${a.timestamp}`,
      question_id: a.questionId,
      blueprint_id: a.blueprintId,
      subject_id: a.subjectId,
      topic: a.topic,
      keywords: a.keywords || [],
      difficulty_b: a.difficultyB,
      discrimination_a: a.discriminationA,
      guessing_c: a.guessingC,
      word_count: a.wordCount,
      time_spent_seconds: a.timeSpentSeconds,
      option_switches: a.optionSwitches,
      selected_option_ids: a.selectedOptionIds || [],
      is_correct: a.isCorrect,
      attempted_at_ms: a.timestamp,
    }));

    const pushRes = await fetch(
      `${projectUrl}/rest/v1/user_attempt_telemetry?on_conflict=user_id,client_sync_key`,
      {
        method: 'POST',
        headers: {
          ...headers,
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(rows),
      }
    );

    if (!pushRes.ok) {
      const txt = await pushRes.text().catch(() => '');
      throw new Error(`Falha no envio da telemetria (${pushRes.status}): ${txt}`);
    }
    pushedCount = rows.length;
  }

  // 3. Baixa série histórica da nuvem e mescla sem duplicação
  const pullRes = await fetch(
    `${projectUrl}/rest/v1/user_attempt_telemetry?select=*&order=attempted_at_ms.asc&limit=2000`,
    {
      method: 'GET',
      headers,
    }
  );

  if (!pullRes.ok) {
    throw new Error(`Falha ao ler histórico da nuvem (${pullRes.status}).`);
  }

  const remoteRows = (await pullRes.json()) as Array<Record<string, unknown>>;
  const mergedMap = new Map<string, AttemptTelemetry>();

  for (const local of params.localAttempts) {
    mergedMap.set(`${local.questionId}::${local.timestamp}`, local);
  }

  let pulledNew = 0;
  for (const r of remoteRows) {
    const key = String(r.client_sync_key || `${r.question_id}::${r.attempted_at_ms}`);
    if (!mergedMap.has(key)) {
      pulledNew++;
      mergedMap.set(key, {
        questionId: String(r.question_id),
        blueprintId: String(r.blueprint_id),
        subjectId: String(r.subject_id),
        topic: String(r.topic),
        keywords: Array.isArray(r.keywords) ? (r.keywords as string[]) : [],
        difficultyB: Number(r.difficulty_b),
        discriminationA: Number(r.discrimination_a),
        guessingC: Number(r.guessing_c),
        wordCount: Number(r.word_count),
        timeSpentSeconds: Number(r.time_spent_seconds),
        optionSwitches: Number(r.option_switches),
        selectedOptionIds: Array.isArray(r.selected_option_ids)
          ? (r.selected_option_ids as string[])
          : [],
        isCorrect:
          r.is_correct === true ? true : r.is_correct === false ? false : null,
        timestamp: Number(r.attempted_at_ms),
      });
    }
  }

  const mergedAttempts = Array.from(mergedMap.values()).sort(
    (a, b) => a.timestamp - b.timestamp
  );

  return {
    mergedAttempts,
    pushedCount,
    pulledCount: pulledNew,
  };
}

export function invalidateCollectiveCalibrationCache(blueprintId?: string): void {
  if (blueprintId) {
    calibrationMemoryCache.delete(blueprintId);
  } else {
    calibrationMemoryCache.clear();
  }
}

/**
 * Busca de forma assíncrona e k-anônima (total_attempts >= 3) os momentos estatísticos
 * agregados em O(1) no Supabase para auto-calibrar dificuldade (Delta b) e tempo esperado (gamma_t).
 */
export async function fetchCollectiveCalibrationForBlueprint(
  blueprintId: string,
  forceRefresh: boolean = false
): Promise<CollectiveCalibrationMap> {
  if (!blueprintId) return {};

  const now = Date.now();
  const cached = calibrationMemoryCache.get(blueprintId);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.map;
  }

  const { projectUrl, publishableKey } = getCloudConfig();
  if (!projectUrl || !publishableKey) return {};

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 3200);

  try {
    const res = await fetch(
      `${projectUrl}/rest/v1/rpc/get_collective_calibration_stats`,
      {
        method: 'POST',
        headers: buildRestHeaders(),
        signal: controller.signal,
        body: JSON.stringify({ p_blueprint_id: blueprintId }),
      }
    );

    if (!res.ok) return cached?.map || {};
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(rows) || rows.length === 0) {
      calibrationMemoryCache.set(blueprintId, {
        expiresAt: now + CALIBRATION_CACHE_TTL_MS,
        map: {},
      });
      return {};
    }

    const mappedStats: RawCollectiveTopicStats[] = rows.map((r) => ({
      subjectId: String(r.subject_id || ''),
      topic: String(r.topic || ''),
      totalAttempts: Number(r.total_attempts || 0),
      answeredAttempts: Number(r.answered_attempts || 0),
      empiricalAccuracy: Number(r.empirical_accuracy ?? 0.5),
      meanPriorB: Number(r.mean_prior_b ?? 0),
      meanDiscriminationA: Number(r.mean_discrimination_a ?? 1.2),
      meanGuessingC: Number(r.mean_guessing_c ?? 0.25),
      medianTimeSeconds: Number(r.median_time_seconds ?? 30),
      meanWordCount: Number(r.mean_word_count ?? 40),
      avgOptionSwitches: Number(r.avg_option_switches ?? 0),
    }));

    const calMap = buildCollectiveCalibrationMap(mappedStats);
    calibrationMemoryCache.set(blueprintId, {
      expiresAt: now + CALIBRATION_CACHE_TTL_MS,
      map: calMap,
    });
    return calMap;
  } catch {
    return cached?.map || {};
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Busca dinamicamente da Seção 1 do Supabase (`catalog_exam_editais`) todos os editais
 * multi-trilhas disponíveis (incluindo novos concursos descobertos pelo Agente Varredor Semanal!),
 * mantendo 0 KB de peso estático extra no bundle do frontend.
 */
export async function fetchCloudCatalogBlueprints(
  forceRefresh: boolean = false
): Promise<ExamBlueprint[]> {
  const now = Date.now();
  if (!forceRefresh && catalogBlueprintsCache && catalogBlueprintsCache.expiresAt > now) {
    return catalogBlueprintsCache.items;
  }

  const { projectUrl, publishableKey } = getCloudConfig();
  if (!projectUrl || !publishableKey) return [];

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(
      `${projectUrl}/rest/v1/catalog_exam_editais?select=slug,category_track,requirements_summary,blueprint_json&status=in.(aberto,previsto,historico)&order=category_track.asc,title.asc`,
      {
        method: 'GET',
        headers: buildRestHeaders(),
        signal: controller.signal,
      }
    );

    if (!res.ok) return catalogBlueprintsCache?.items || [];
    const rows = (await res.json()) as Array<{
      slug?: string;
      category_track?: StudyCategoryTrack;
      requirements_summary?: string | null;
      blueprint_json?: ExamBlueprint;
    }>;

    if (!Array.isArray(rows)) return [];

    const validBlueprints: ExamBlueprint[] = [];
    for (const r of rows) {
      if (!r.blueprint_json || typeof r.blueprint_json !== 'object') continue;
      const candidate: ExamBlueprint = {
        ...r.blueprint_json,
        id: r.blueprint_json.id || String(r.slug || ''),
        categoryTrack: r.category_track || r.blueprint_json.categoryTrack || 'outros',
        requirementsSummary:
          r.requirements_summary || r.blueprint_json.requirementsSummary || undefined,
      };
      if (validateBlueprint(candidate).valid) {
        validBlueprints.push(candidate);
      }
    }

    catalogBlueprintsCache = {
      expiresAt: now + CATALOG_CACHE_TTL_MS,
      items: validBlueprints,
    };
    return validBlueprints;
  } catch {
    return catalogBlueprintsCache?.items || [];
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Busca os alertas diários de atualização legislativa (capturados da API Oficial do Senado/Câmara)
 * para cruzar contra o histórico estudado pelo candidato (`published_at_ms > attempt.timestamp`).
 */
export async function fetchLegislativeDailyAlerts(
  limit: number = 25,
  forceRefresh: boolean = false
): Promise<LegislativeDailyAlert[]> {
  const now = Date.now();
  if (!forceRefresh && legislativeAlertsCache && legislativeAlertsCache.expiresAt > now) {
    return legislativeAlertsCache.items;
  }

  const { projectUrl, publishableKey } = getCloudConfig();
  if (!projectUrl || !publishableKey) return [];

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 3200);

  try {
    const res = await fetch(
      `${projectUrl}/rest/v1/legislative_daily_alerts?select=*&order=published_at_ms.desc&limit=${Math.max(1, Math.min(limit, 50))}`,
      {
        method: 'GET',
        headers: buildRestHeaders(),
        signal: controller.signal,
      }
    );

    if (!res.ok) return legislativeAlertsCache?.items || [];
    const rows = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(rows)) return [];

    const mapped: LegislativeDailyAlert[] = rows.map((r) => ({
      id: String(r.id || r.norm_identifier || ''),
      normIdentifier: String(r.norm_identifier || ''),
      normTitle: String(r.norm_title || ''),
      officialUrl: typeof r.official_url === 'string' ? r.official_url : null,
      affectedSubjectTags: Array.isArray(r.affected_subject_tags)
        ? (r.affected_subject_tags as string[])
        : [],
      affectedTopics: Array.isArray(r.affected_topics)
        ? (r.affected_topics as string[])
        : [],
      affectedKeywords: Array.isArray(r.affected_keywords)
        ? (r.affected_keywords as string[])
        : [],
      changeSummaryPtBr: String(r.change_summary_ptbr || ''),
      previousRuleSummary:
        typeof r.previous_rule_summary === 'string' ? r.previous_rule_summary : null,
      newRuleSummary: String(r.new_rule_summary || ''),
      publishedAtMs: Number(r.published_at_ms || 0),
    }));

    legislativeAlertsCache = {
      expiresAt: now + ALERTS_CACHE_TTL_MS,
      items: mapped,
    };
    return mapped;
  } catch {
    return legislativeAlertsCache?.items || [];
  } finally {
    globalThis.clearTimeout(timer);
  }
}
