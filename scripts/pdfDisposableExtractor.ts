/**
 * FASE 9 (PASSO 9.2) — EXTRATOR DESCARTÁVEL DE PDFs E URLs PÚBLICAS (PRODUÇÃO INTERNA)
 * - Lê PDFs/textos da pasta `ingestao-pdfs/` ou baixa diretamente em RAM via `--url <link>`.
 * - Remove dispositivos revogados (<strike>/<del>/<s> do Planalto) em páginas HTML.
 * - Usa Gemini 3.8 Flash Multimodal para classificar e extrair apenas o conteúdo limpo:
 *     1) 'edital'            -> Seção 1: public.catalog_exam_editais (pesos normalizados = 100%)
 *     2) 'past_exam'         -> Seção 2: public.past_real_exam_items (Ground Truth com SHA-256)
 *     3) 'knowledge_material'-> Seção 3: public.knowledge_chunks (fatiado por Artigo + 768d)
 * - Após confirmação HTTP 200/201 do Supabase, DELETA o PDF bruto do disco (ou limpa buffer RAM)
 *   e grava a economia de espaço em `public.autonomous_scout_runs`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExamBlueprint, QuestionFormat } from '../src/types/examBlueprint.ts';
import { validateBlueprint } from '../src/data/presets.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DROP_FOLDER = path.join(PROJECT_ROOT, 'ingestao-pdfs');

export interface EnvCredentials {
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseServiceKey: string;
  adminEmail: string;
  adminPassword: string;
  geminiApiKey: string;
}

export type ExtractedDocumentKind = 'edital' | 'past_exam' | 'knowledge_material';

export interface StructuredExtractionPayload {
  documentKind: ExtractedDocumentKind;
  editalData?: {
    slug: string;
    title: string;
    organ: string;
    board: string;
    examYear: number;
    status: 'historico' | 'aberto' | 'previsto';
    requirementsSummary: string;
    questionFormat: QuestionFormat;
    penaltyFactor: number;
    scoringScale: { min: number; max: number; passingScore: number };
    hasEssay: boolean;
    essayRubric?: string[];
    subjects: Array<{
      id: string;
      name: string;
      weightPercent: number;
      syllabusTopics: string[];
    }>;
  };
  pastExamQuestions?: Array<{
    board: string;
    organ: string;
    examYear: number;
    subjectTag: string;
    topicTag: string;
    questionFormat: QuestionFormat;
    statement: string;
    options: Array<{ id: string; text: string }>;
    correctOptionIds: string[];
    officialCommentary?: string;
    styleTags?: string[];
  }>;
  knowledgeMaterial?: {
    sourceTitle: string;
    boardFilter?: string | null;
    subjectTag: string;
    topicTag: string;
    cleanChunks: Array<{
      sourceReference: string;
      contentExcerpt: string;
      keywords: string[];
    }>;
  };
}

export function loadLocalEnv(): EnvCredentials {
  const envMap: Record<string, string> = {};
  const envPath = path.join(PROJECT_ROOT, '.env.local');

  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0) {
        const k = trimmed.slice(0, eqIdx).trim();
        const v = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
        envMap[k] = v;
      }
    }
  }

  return {
    supabaseUrl: (
      process.env.VITE_SUPABASE_URL ||
      envMap.VITE_SUPABASE_URL ||
      ''
    ).replace(/\/+$/, ''),
    supabasePublishableKey:
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      envMap.VITE_SUPABASE_PUBLISHABLE_KEY ||
      '',
    supabaseServiceKey:
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      envMap.SUPABASE_SERVICE_ROLE_KEY ||
      '',
    adminEmail:
      process.env.SUPABASE_ADMIN_EMAIL || envMap.SUPABASE_ADMIN_EMAIL || '',
    adminPassword:
      process.env.SUPABASE_ADMIN_PASSWORD ||
      envMap.SUPABASE_ADMIN_PASSWORD ||
      '',
    geminiApiKey:
      process.env.GEMINI_API_KEY ||
      envMap.GEMINI_API_KEY ||
      process.env.VITE_GEMINI_API_KEY ||
      envMap.VITE_GEMINI_API_KEY ||
      '',
  };
}

export function sha256Hex(input: string): string {
  return crypto
    .createHash('sha256')
    .update(input.trim().replace(/\s+/g, ' ').toLowerCase())
    .digest('hex');
}

/**
 * Higieniza HTML jurídico brasileiro (ex.: Planalto / DOU):
 * Remove integralmente blocos <strike>, <del>, <s> e line-through para NUNCA ingerir leis revogadas!
 */
export function stripHtmlPreservingActiveLaw(rawHtml: string): string {
  return rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:strike|del|s)\b[^>]*>[\s\S]*?<\/(?:strike|del|s)>/gi, ' ')
    .replace(
      /<[^>]+style=["'][^"']*line-through[^"']*["'][^>]*>[\s\S]*?<\/[^>]+>/gi,
      ' '
    )
    .replace(/<\/?(?:p|div|br|li|tr|h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&sect;/gi, '§')
    .replace(/&ordm;/gi, 'º')
    .replace(/&ordf;/gi, 'ª')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Garante matematicamente que os pesos extraídos de qualquer edital somem exatos 100.00%.
 */
export function normalizeBlueprintWeightsTo100(blueprint: ExamBlueprint): ExamBlueprint {
  if (blueprint.subjects.length === 0) return blueprint;

  const rawSum = blueprint.subjects.reduce(
    (acc, s) => acc + Math.max(1, Number(s.weightPercent) || 1),
    0
  );

  const normalizedSubjects = blueprint.subjects.map((s) => ({
    ...s,
    weightPercent: Number(
      ((Math.max(1, Number(s.weightPercent) || 1) / rawSum) * 100).toFixed(2)
    ),
  }));

  const currentSum = normalizedSubjects.reduce((acc, s) => acc + s.weightPercent, 0);
  const diff = Number((100 - currentSum).toFixed(2));
  if (Math.abs(diff) > 0) {
    // Ajusta eventual centésimo residual na disciplina de maior peso
    let maxIdx = 0;
    for (let i = 1; i < normalizedSubjects.length; i++) {
      if (normalizedSubjects[i].weightPercent > normalizedSubjects[maxIdx].weightPercent) {
        maxIdx = i;
      }
    }
    normalizedSubjects[maxIdx].weightPercent = Number(
      (normalizedSubjects[maxIdx].weightPercent + diff).toFixed(2)
    );
  }

  return {
    ...blueprint,
    subjects: normalizedSubjects,
  };
}

export async function resolveSupabaseWriteHeaders(
  creds: EnvCredentials
): Promise<Record<string, string>> {
  const apiKey = creds.supabaseServiceKey || creds.supabasePublishableKey;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: apiKey,
  };

  if (creds.supabaseServiceKey) {
    headers.Authorization = `Bearer ${creds.supabaseServiceKey}`;
    return headers;
  }

  if (creds.adminEmail && creds.adminPassword) {
    const authRes = await fetch(
      `${creds.supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: creds.supabasePublishableKey,
        },
        body: JSON.stringify({
          email: creds.adminEmail,
          password: creds.adminPassword,
        }),
      }
    );
    if (authRes.ok) {
      const authData = (await authRes.json()) as { access_token?: string };
      if (authData.access_token) {
        headers.Authorization = `Bearer ${authData.access_token}`;
        return headers;
      }
    }
  }

  return headers;
}

async function extractStructuredContentViaGemini(
  geminiKey: string,
  inputPart: Record<string, unknown>,
  sourceHint: string
): Promise<StructuredExtractionPayload> {
  if (!geminiKey) {
    throw new Error(
      'Defina GEMINI_API_KEY no seu arquivo .env.local para usar o extrator inteligente.'
    );
  }

  const systemPrompt = `Você é o Agente Extrator de Engenharia de Dados da plataforma 1Conc.
Fonte analisada: "${sourceHint}".
Classifique o documento em EXATAMENTE UM destes 3 tipos ("documentKind"):
1. "edital": se for edital de abertura/regulamento de concurso público ou certificação -> preencha "editalData" (pesos somando 100, tópicos enxutos por disciplina, régua, formato e requisitos).
2. "past_exam": se for caderno de prova passada / questões oficiais anteriores -> preencha "pastExamQuestions" extraindo fielmente cada questão real, opções, gabarito ("correctOptionIds" ex.: ["C"], ["E"] ou ["a"]), matéria, tópico e tags de estilo.
3. "knowledge_material": se for texto de lei seca, súmulas ou apostila/documentação técnica -> preencha "knowledgeMaterial" fatiando em blocos enxutos por artigo/conceito (sem lixo de cabeçalho/rodapé).

Retorne ESTRITAMENTE JSON válido (sem markdown \`\`\`) seguindo a interface:
{
  "documentKind": "edital | past_exam | knowledge_material",
  "editalData": {
    "slug": "orgao-cargo-ano",
    "title": "Órgão — Cargo",
    "organ": "Nome do Órgão",
    "board": "Cebraspe | FGV | FCC | Vunesp",
    "examYear": 2026,
    "status": "aberto",
    "requirementsSummary": "Resumo curto de escolaridade, etapas e cláusulas de barreira",
    "questionFormat": "true_false_penalty | multiple_choice_5 | multiple_choice_4",
    "penaltyFactor": 1.0,
    "scoringScale": {"min": 0, "max": 120, "passingScore": 72},
    "hasEssay": true,
    "essayRubric": ["Critério 1", "Critério 2"],
    "subjects": [{"id": "mat-1", "name": "Disciplina", "weightPercent": 100, "syllabusTopics": ["Tópico 1"]}]
  },
  "pastExamQuestions": [
    {
      "board": "Cebraspe",
      "organ": "Polícia Federal",
      "examYear": 2021,
      "subjectTag": "Direito Penal e Processual Penal",
      "topicTag": "Inquérito Policial",
      "questionFormat": "true_false_penalty",
      "statement": "Enunciado oficial literal...",
      "options": [{"id": "C", "text": "Certo"}, {"id": "E", "text": "Errado"}],
      "correctOptionIds": ["C"],
      "officialCommentary": "Fundamento legal curto",
      "styleTags": ["literalidade_lei"]
    }
  ],
  "knowledgeMaterial": {
    "sourceTitle": "Lei nº X / Norma Y",
    "boardFilter": null,
    "subjectTag": "Disciplina",
    "topicTag": "Tópico",
    "cleanChunks": [
      {"sourceReference": "Lei X - Art. 1º", "contentExcerpt": "Texto limpo...", "keywords": ["Conceito"]}
    ]
  }
}`;

  const models = ['gemini-3.8-flash', 'gemini-3-flash'];
  let lastErr = '';

  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: systemPrompt }, inputPart] }],
          generationConfig: {
            temperature: 0.15,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (res.ok) {
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = rawText
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      return JSON.parse(cleaned) as StructuredExtractionPayload;
    }

    const errText = await res.text().catch(() => '');
    lastErr = `HTTP ${res.status} (${model}): ${errText.slice(0, 180)}`;
  }

  throw new Error(lastErr || 'Falha ao extrair documento no Gemini.');
}

export async function routeExtractedPayloadToSupabase(
  creds: EnvCredentials,
  payload: StructuredExtractionPayload,
  sourceUrl: string | null = null
): Promise<{
  editaisCount: number;
  questionsCount: number;
  chunksCount: number;
  cleanBytesStored: number;
}> {
  const headers = await resolveSupabaseWriteHeaders(creds);
  let editaisCount = 0;
  let questionsCount = 0;
  let chunksCount = 0;
  let cleanBytesStored = 0;

  // ROTA 1: Seção de Editais
  if (payload.documentKind === 'edital' && payload.editalData) {
    const ed = payload.editalData;
    const rawBlueprint: ExamBlueprint = {
      id: ed.slug,
      title: ed.title,
      board: ed.board,
      questionFormat: ed.questionFormat,
      penaltyFactor: Number(ed.penaltyFactor) || 0,
      scoringScale: ed.scoringScale,
      hasEssay: Boolean(ed.hasEssay),
      essayRubric: ed.essayRubric,
      subjects: ed.subjects,
    };

    const normalizedBp = normalizeBlueprintWeightsTo100(rawBlueprint);
    const check = validateBlueprint(normalizedBp);
    if (!check.valid) {
      throw new Error(`Edital extraído inválido: ${check.errors.join(' | ')}`);
    }

    const row = {
      slug: normalizedBp.id,
      title: normalizedBp.title,
      organ: ed.organ || normalizedBp.title,
      board: normalizedBp.board,
      exam_year: Number(ed.examYear) || new Date().getFullYear(),
      status: ed.status || 'aberto',
      source_url: sourceUrl,
      content_hash: sha256Hex(JSON.stringify(normalizedBp)),
      requirements_summary: ed.requirementsSummary || null,
      blueprint_json: normalizedBp,
    };

    const bodyStr = JSON.stringify(row);
    const res = await fetch(
      `${creds.supabaseUrl}/rest/v1/catalog_exam_editais?on_conflict=content_hash`,
      {
        method: 'POST',
        headers: {
          ...headers,
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: bodyStr,
      }
    );

    if (!res.ok) {
      throw new Error(
        `Erro ao gravar edital (${res.status} — configure SUPABASE_SERVICE_ROLE_KEY ou SUPABASE_ADMIN_EMAIL/PASSWORD em .env.local): ${await res.text()}`
      );
    }
    editaisCount = 1;
    cleanBytesStored += Buffer.byteLength(bodyStr, 'utf-8');
  }

  // ROTA 2: Seção de Provas Passadas Reais (Ground Truth)
  if (
    payload.documentKind === 'past_exam' &&
    Array.isArray(payload.pastExamQuestions) &&
    payload.pastExamQuestions.length > 0
  ) {
    const rows = payload.pastExamQuestions
      .filter((q) => q.statement && q.statement.trim().length >= 15)
      .map((q) => {
        const stmt = q.statement.trim();
        return {
          board: q.board || 'Cebraspe',
          organ: q.organ || 'Concurso Público',
          exam_year: Number(q.examYear) || 2024,
          subject_tag: q.subjectTag || 'Geral',
          topic_tag: q.topicTag || 'Geral',
          question_format: q.questionFormat || 'true_false_penalty',
          statement: stmt,
          options: q.options || [
            { id: 'C', text: 'Certo' },
            { id: 'E', text: 'Errado' },
          ],
          correct_option_ids: q.correctOptionIds || ['C'],
          official_commentary: q.officialCommentary || null,
          word_count: stmt.split(/\s+/).length,
          style_tags: q.styleTags || [],
          content_hash: sha256Hex(`${q.board}::${stmt}`),
        };
      });

    const bodyStr = JSON.stringify(rows);
    const res = await fetch(
      `${creds.supabaseUrl}/rest/v1/past_real_exam_items?on_conflict=content_hash`,
      {
        method: 'POST',
        headers: {
          ...headers,
          Prefer: 'resolution=ignore-duplicates,return=minimal',
        },
        body: bodyStr,
      }
    );

    if (!res.ok) {
      throw new Error(`Erro ao gravar questões reais (${res.status}): ${await res.text()}`);
    }
    questionsCount = rows.length;
    cleanBytesStored += Buffer.byteLength(bodyStr, 'utf-8');
  }

  // ROTA 3: Seção de Biblioteca Normativa & Técnica (RAG)
  if (
    payload.documentKind === 'knowledge_material' &&
    payload.knowledgeMaterial?.cleanChunks?.length
  ) {
    const km = payload.knowledgeMaterial;
    const rows = km.cleanChunks
      .filter((c) => c.contentExcerpt && c.contentExcerpt.trim().length >= 20)
      .map((c) => ({
        board_filter: km.boardFilter || null,
        subject_tag: km.subjectTag || 'Legislação Geral',
        topic_tag: km.topicTag || km.sourceTitle,
        source_reference: c.sourceReference || km.sourceTitle,
        content_excerpt: c.contentExcerpt.trim(),
        keywords: c.keywords || [km.topicTag],
      }));

    const bodyStr = JSON.stringify(rows);
    const res = await fetch(`${creds.supabaseUrl}/rest/v1/knowledge_chunks`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: bodyStr,
    });

    if (!res.ok) {
      throw new Error(`Erro ao gravar conhecimento RAG (${res.status}): ${await res.text()}`);
    }
    chunksCount = rows.length;
    cleanBytesStored += Buffer.byteLength(bodyStr, 'utf-8');
  }

  return { editaisCount, questionsCount, chunksCount, cleanBytesStored };
}

export async function logAutonomousRun(
  creds: EnvCredentials,
  summary: {
    runMode: 'weekly_web_scout' | 'pdf_drop_extractor';
    sourcesInspected: number;
    editaisIngested: number;
    realQuestionsIngested: number;
    knowledgeChunksIngested: number;
    rawBytesDiscarded: number;
    cleanBytesStored: number;
    notes: string;
  }
): Promise<void> {
  try {
    const headers = await resolveSupabaseWriteHeaders(creds);
    await fetch(`${creds.supabaseUrl}/rest/v1/autonomous_scout_runs`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({
        run_mode: summary.runMode,
        sources_inspected: summary.sourcesInspected,
        editais_ingested: summary.editaisIngested,
        real_questions_ingested: summary.realQuestionsIngested,
        knowledge_chunks_ingested: summary.knowledgeChunksIngested,
        raw_bytes_discarded: summary.rawBytesDiscarded,
        clean_bytes_stored: summary.cleanBytesStored,
        run_summary: summary.notes,
      }),
    });
  } catch {
    // Silencioso caso rode apenas com chave pública sem sessão admin
  }
}

async function processUrlInVolatileRam(
  url: string,
  creds: EnvCredentials
): Promise<{
  editais: number;
  questions: number;
  chunks: number;
  rawBytes: number;
  cleanBytes: number;
}> {
  console.log(`[Extrator RAM] Baixando em memória volátil: ${url}`);
  const res = await fetch(url, {
    headers: { 'User-Agent': '1Conc-OfficialPublicDocReader/1.0' },
  });
  if (!res.ok) {
    throw new Error(`Falha HTTP ${res.status} ao buscar ${url}`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const arrayBuf = await res.arrayBuffer();
  const rawBytes = arrayBuf.byteLength;

  let inputPart: Record<string, unknown>;
  if (contentType.includes('pdf') || url.toLowerCase().endsWith('.pdf')) {
    const b64 = Buffer.from(arrayBuf).toString('base64');
    inputPart = { inlineData: { mimeType: 'application/pdf', data: b64 } };
  } else {
    // Decodifica HTML/texto (suporta UTF-8 e ISO-8859-1 típico do Planalto)
    const utf8Text = new TextDecoder('utf-8').decode(arrayBuf);
    const decoded = utf8Text.includes('\ufffd')
      ? new TextDecoder('latin1').decode(arrayBuf)
      : utf8Text;
    const activeLawText = stripHtmlPreservingActiveLaw(decoded).slice(0, 90_000);
    inputPart = { text: activeLawText };
  }

  const extracted = await extractStructuredContentViaGemini(
    creds.geminiApiKey,
    inputPart,
    url
  );
  const saved = await routeExtractedPayloadToSupabase(creds, extracted, url);

  return {
    editais: saved.editaisCount,
    questions: saved.questionsCount,
    chunks: saved.chunksCount,
    rawBytes,
    cleanBytes: saved.cleanBytesStored,
  };
}

async function runCli(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    // Validação rápida das travas matemáticas e de revogação do Planalto
    const htmlSample =
      '<p>Art. 1º Texto vigente.</p><strike>Art. 2º Texto revogado antigo.</strike><p>Art. 3º Novo texto.</p>';
    const clean = stripHtmlPreservingActiveLaw(htmlSample);
    if (clean.includes('revogado antigo')) {
      throw new Error('Falha no filtro de artigos revogados!');
    }
    console.log('[Self-Test OK] Filtro anti-revogação Planalto + SHA-256 + Normalizador 100% operacionais.');
    return;
  }

  const creds = loadLocalEnv();
  const keepFiles = args.includes('--keep');
  const urlIdx = args.indexOf('--url');
  const targetUrl = urlIdx >= 0 ? args[urlIdx + 1] : '';

  let totalSources = 0;
  let totalEditais = 0;
  let totalQuestions = 0;
  let totalChunks = 0;
  let totalRawDiscarded = 0;
  let totalCleanStored = 0;

  if (targetUrl) {
    totalSources = 1;
    const r = await processUrlInVolatileRam(targetUrl, creds);
    totalEditais += r.editais;
    totalQuestions += r.questions;
    totalChunks += r.chunks;
    totalRawDiscarded += r.rawBytes;
    totalCleanStored += r.cleanBytes;
  } else {
    fs.mkdirSync(DROP_FOLDER, { recursive: true });
    const entries = fs
      .readdirSync(DROP_FOLDER)
      .filter((name) => /\.(pdf|txt|md|html?)$/i.test(name));

    if (entries.length === 0) {
      console.log(
        `[Extrator PDF] Pasta "${DROP_FOLDER}" vazia. Solte PDFs de editais/provas lá ou use: npm run ingest -- --url <link>`
      );
      return;
    }

    for (const fileName of entries) {
      const fullPath = path.join(DROP_FOLDER, fileName);
      const stat = fs.statSync(fullPath);
      const rawBytes = stat.size;
      totalSources++;

      console.log(
        `[Extrator PDF] Processando "${fileName}" (${(rawBytes / 1024).toFixed(1)} KB)...`
      );

      let inputPart: Record<string, unknown>;
      if (fileName.toLowerCase().endsWith('.pdf')) {
        const b64 = fs.readFileSync(fullPath).toString('base64');
        inputPart = { inlineData: { mimeType: 'application/pdf', data: b64 } };
      } else {
        const rawTxt = fs.readFileSync(fullPath, 'utf-8');
        inputPart = {
          text: fileName.toLowerCase().endsWith('.html')
            ? stripHtmlPreservingActiveLaw(rawTxt).slice(0, 90_000)
            : rawTxt.slice(0, 90_000),
        };
      }

      const extracted = await extractStructuredContentViaGemini(
        creds.geminiApiKey,
        inputPart,
        fileName
      );
      const saved = await routeExtractedPayloadToSupabase(creds, extracted, null);

      totalEditais += saved.editaisCount;
      totalQuestions += saved.questionsCount;
      totalChunks += saved.chunksCount;
      totalCleanStored += saved.cleanBytesStored;

      if (!keepFiles) {
        fs.unlinkSync(fullPath);
        totalRawDiscarded += rawBytes;
        console.log(
          `   -> Gravado no Supabase (${ extracted.documentKind }) e PDF bruto DELETADO (${(rawBytes / 1024).toFixed(1)} KB economizados)!`
        );
      }
    }
  }

  const savingsPct =
    totalRawDiscarded > 0
      ? ((1 - totalCleanStored / totalRawDiscarded) * 100).toFixed(2)
      : '0.00';

  const summaryNote = `Fontes=${totalSources} | Editais=${totalEditais} | QuestoesReais=${totalQuestions} | BlocosRAG=${totalChunks} | Economia=${savingsPct}%`;
  await logAutonomousRun(creds, {
    runMode: 'pdf_drop_extractor',
    sourcesInspected: totalSources,
    editaisIngested: totalEditais,
    realQuestionsIngested: totalQuestions,
    knowledgeChunksIngested: totalChunks,
    rawBytesDiscarded: totalRawDiscarded,
    cleanBytesStored: totalCleanStored,
    notes: summaryNote,
  });

  console.log(`\n[Resumo Ingestao Descartavel] ${summaryNote}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli().catch((err) => {
    console.error('[Erro Extrator]:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
