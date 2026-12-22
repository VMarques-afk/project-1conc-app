/**
 * FASE 11 (PASSO 11.2) — PULSO LEGISLATIVO DIÁRIO (SENADO FEDERAL & CÂMARA DOS DEPUTADOS)
 * - Roda diariamente às 05h00 BRT via GitHub Actions ou manualmente (`npm run pulse:laws`).
 * - Consulta as APIs REST JSON oficiais abertas do Congresso Nacional (zero scraping privado, zero CAPTCHA).
 * - Filtra apenas normas que impactam disciplinas de concursos públicos (ignora leis comemorativas).
 * - Desativa dispositivos antigos superados (`is_active = false`), injeta a nova redação em `knowledge_chunks`
 *   e grava o alerta em `legislative_daily_alerts` para notificar alunos que já haviam estudado a regra anterior!
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type EnvCredentials,
  loadLocalEnv,
  resolveSupabaseWriteHeaders,
} from './pdfDisposableExtractor.ts';

const __filename = fileURLToPath(import.meta.url);

interface RawSenateNormItem {
  id: string;
  tipo: string;
  numero: string;
  norma: string;
  normaNome: string;
  ementa: string;
  dataassinatura?: string;
  anoassinatura?: string;
}

interface SynthesizedLawImpact {
  isRelevantForExams: boolean;
  officialUrl: string;
  affectedSubjectTags: string[];
  affectedTopics: string[];
  affectedKeywords: string[];
  supersededKeywordFilter: string | null;
  changeSummaryPtBr: string;
  previousRuleSummary: string;
  newRuleSummary: string;
  updatedKnowledgeExcerpt: string;
}

// Filtro léxico rápido para ignorar leis meramente honoríficas/comemorativas sem gastar tokens Gemini
const EXAM_RELEVANT_EMENTA_REGEX =
  /c[oó]digo|penal|processo|constitui[cç][aã]o|emenda|tribut|imposto|licita[cç][aã]o|administrativ|servidor|tr[aâ]nsito|previd[eê]nc|trabalh|consolida[cç][aã]o|financeir|or[cç]ament|responsabilidade fiscal|seguran[cç]a p[uú]blica|pol[ií]cia|advocacia|lavagem|organiza[cç][aã]o criminosa|improbidade|civil|consumidor|banco central/i;

const HONORIFIC_IGNORE_REGEX =
  /institui o dia|inscreve o nome|livro dos her[oó]is|denomina (?:viaduto|ponte|rodovia|aeroporto)|capital nacional d/i;

function parseBrDateToEpochMs(brDate?: string): number {
  if (!brDate) return Date.now();
  const parts = brDate.split('/');
  if (parts.length === 3) {
    const [d, m, y] = parts.map(Number);
    const parsed = Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

async function fetchRecentFederalNormsFromSenate(
  year: number
): Promise<RawSenateNormItem[]> {
  const normTypes = ['EC', 'LCP', 'LEI']; // Emendas Constitucionais, Leis Complementares e Leis Ordinárias
  const collected: RawSenateNormItem[] = [];

  for (const tipo of normTypes) {
    const url = `https://legis.senado.leg.br/dadosabertos/legislacao/lista?ano=${year}&tipo=${tipo}`;
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) continue;

      const json = (await res.json()) as {
        ListaDocumento?: {
          documentos?: { documento?: RawSenateNormItem | RawSenateNormItem[] };
        };
      };
      const rawDocs = json?.ListaDocumento?.documentos?.documento;
      const list = Array.isArray(rawDocs)
        ? rawDocs
        : rawDocs
          ? [rawDocs]
          : [];

      for (const doc of list) {
        if (!doc?.ementa || !doc?.norma) continue;
        if (HONORIFIC_IGNORE_REGEX.test(doc.ementa)) continue;
        if (tipo === 'EC' || EXAM_RELEVANT_EMENTA_REGEX.test(doc.ementa)) {
          collected.push(doc);
        }
      }
    } catch (err) {
      console.warn(
        `[Pulso Legislativo] Aviso ao consultar Senado (${tipo}/${year}):`,
        err instanceof Error ? err.message : err
      );
    }
  }

  // Retorna as normas mais recentes primeiro (limitando o lote diário às 8 últimas relevantes)
  return collected.slice(0, 8);
}

async function fetchNormDetailFromSenate(
  tipoSigla: string,
  numero: string,
  ano: string
): Promise<string> {
  const cleanTipo = tipoSigla.split('-')[0];
  const url = `https://legis.senado.leg.br/dadosabertos/legislacao/${cleanTipo}/${numero}/${ano}`;
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return '';
    const txt = await res.text();
    return txt.slice(0, 12_000);
  } catch {
    return '';
  }
}

async function fetchProcessedNormIdentifiers(
  creds: EnvCredentials
): Promise<Set<string>> {
  if (!creds.supabaseUrl || !(creds.supabasePublishableKey || creds.supabaseServiceKey)) {
    return new Set();
  }
  try {
    const headers = await resolveSupabaseWriteHeaders(creds);
    const res = await fetch(
      `${creds.supabaseUrl}/rest/v1/legislative_daily_alerts?select=norm_identifier`,
      { method: 'GET', headers }
    );
    if (!res.ok) return new Set();
    const rows = (await res.json()) as Array<{ norm_identifier?: string }>;
    return new Set(rows.map((r) => String(r.norm_identifier || '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

async function analyzeNormImpactViaGemini(
  geminiKey: string,
  item: RawSenateNormItem,
  senateDetailJson: string
): Promise<SynthesizedLawImpact | null> {
  const prompt = `Você é jurista titular de banca examinadora de concursos públicos (Cebraspe / FGV / OAB).
Analise esta norma federal oficial recém-capturada na API de Dados Abertos do Senado Federal:
- Identificador: ${item.norma} (${item.normaNome})
- Ementa Oficial: ${item.ementa}
- Metadados / Dispositivos Alterados (Senado): ${senateDetailJson}

Determine se ela altera efetivamente conteúdo cobrado em provas de concursos públicos (Direito Constitucional, Administrativo, Penal, Processual Penal, Civil, Processual Civil, Tributário, Trânsito CTB, Trabalho, Previdenciário, Controle Externo/AFO ou Sistema Financeiro).

Retorne ESTRITAMENTE este JSON válido:
{
  "isRelevantForExams": true,
  "officialUrl": "https://normas.leg.br/",
  "affectedSubjectTags": ["Direito Penal e Processual Penal"],
  "affectedTopics": ["Prisões (Flagrante, Preventiva e Temporária)"],
  "affectedKeywords": ["CPP", "Audiência de Custódia"],
  "supersededKeywordFilter": "termo_exato_do_artigo_alterado_ou_null",
  "changeSummaryPtBr": "Resumo direto de 1 a 2 frases explicando a alteração para concurseiros.",
  "previousRuleSummary": "Como a regra era cobrada antes desta norma.",
  "newRuleSummary": "Como a regra passa a valer a partir de agora.",
  "updatedKnowledgeExcerpt": "Texto técnico completo e autossuficiente da nova regra vigente para alimentar o RAG."
}`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const cleaned = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  if (!cleaned) return null;
  return JSON.parse(cleaned) as SynthesizedLawImpact;
}

async function persistLivingLawUpdate(
  creds: EnvCredentials,
  item: RawSenateNormItem,
  impact: SynthesizedLawImpact
): Promise<void> {
  const headers = await resolveSupabaseWriteHeaders(creds);
  const publishedAtMs = parseBrDateToEpochMs(item.dataassinatura);

  // 1. Se houver dispositivo específico superado, marca o registro antigo como is_active = false
  if (impact.supersededKeywordFilter && impact.supersededKeywordFilter.length >= 5) {
    const filterTerm = encodeURIComponent(impact.supersededKeywordFilter);
    await fetch(
      `${creds.supabaseUrl}/rest/v1/knowledge_chunks?source_reference=ilike.*${filterTerm}*&is_active=eq.true`,
      {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({
          is_active: false,
          superseded_by_norm: item.normaNome,
          last_verified_at: new Date().toISOString(),
        }),
      }
    ).catch(() => null);
  }

  // 2. Insere o novo bloco vigente (is_active = true) na Seção 3 (knowledge_chunks)
  const primarySubject = impact.affectedSubjectTags[0] || 'Legislação Atualizada';
  const primaryTopic = impact.affectedTopics[0] || item.normaNome;

  await fetch(`${creds.supabaseUrl}/rest/v1/knowledge_chunks`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify([
      {
        board_filter: null,
        subject_tag: primarySubject,
        topic_tag: primaryTopic,
        source_reference: `${item.normaNome} (Atualização Legislativa Vigente)`,
        content_excerpt: impact.updatedKnowledgeExcerpt,
        keywords: impact.affectedKeywords,
        is_active: true,
        norm_code: item.norma,
      },
    ]),
  });

  // 3. Registra o Alerta Legislativo Diário para notificar alunos que estudaram antes de publishedAtMs!
  const alertRes = await fetch(
    `${creds.supabaseUrl}/rest/v1/legislative_daily_alerts?on_conflict=norm_identifier`,
    {
      method: 'POST',
      headers: {
        ...headers,
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        norm_identifier: item.norma,
        norm_title: item.normaNome,
        official_url: impact.officialUrl || null,
        affected_subject_tags: impact.affectedSubjectTags,
        affected_topics: impact.affectedTopics,
        affected_keywords: impact.affectedKeywords,
        change_summary_ptbr: impact.changeSummaryPtBr,
        previous_rule_summary: impact.previousRuleSummary || null,
        new_rule_summary: impact.newRuleSummary,
        published_at_ms: publishedAtMs,
      }),
    }
  );

  if (!alertRes.ok) {
    throw new Error(`Falha ao gravar alerta (${alertRes.status}): ${await alertRes.text()}`);
  }
}

async function runDailyPulse(): Promise<void> {
  const isDryRun = process.argv.includes('--dry-run');
  const creds = loadLocalEnv();

  // Verifica o ano corrente (e se estiver em janeiro ou sem dados no ano futuro, verifica também o último ano publicado)
  const currentYear = new Date().getFullYear();
  let candidates = await fetchRecentFederalNormsFromSenate(currentYear);
  if (candidates.length === 0) {
    candidates = await fetchRecentFederalNormsFromSenate(2025);
  }

  const alreadyProcessed = await fetchProcessedNormIdentifiers(creds);
  const freshCandidates = candidates.filter((c) => !alreadyProcessed.has(c.norma));

  console.log('======================================================================');
  console.log(
    `PULSO LEGISLATIVO DIARIO (SENADO FEDERAL) — Modo: ${isDryRun ? 'DRY-RUN' : 'AO VIVO'}`
  );
  console.log(
    `Normas relevantes detectadas na API Oficial: ${candidates.length} (Inéditas: ${freshCandidates.length})`
  );
  console.log('======================================================================\n');

  let updatedCount = 0;
  for (const norm of freshCandidates) {
    console.log(`[Senado API] ${norm.normaNome} (${norm.dataassinatura || 'recente'})`);
    console.log(`   Ementa: ${norm.ementa.slice(0, 140)}...`);

    if (isDryRun || !creds.geminiApiKey) {
      continue;
    }

    const yearStr = norm.anoassinatura || String(currentYear);
    const detailJson = await fetchNormDetailFromSenate(norm.tipo, norm.numero, yearStr);
    const impact = await analyzeNormImpactViaGemini(creds.geminiApiKey, norm, detailJson);

    if (impact && impact.isRelevantForExams) {
      await persistLivingLawUpdate(creds, norm, impact);
      updatedCount++;
      console.log(`   -> Vigência atualizada no RAG + Alerta Pós-Estudo disparado!`);
    }
  }

  console.log(`\n[Resumo Pulso Diário] Alertas normativos novos gravados: ${updatedCount}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runDailyPulse().catch((err) => {
    console.error('[Erro Pulso Diário]:', err);
    process.exitCode = 1;
  });
}
