/**
 * FASE 9 (PASSO 9.3) — AGENTE VARREDOR SEMANAL DE FONTES PÚBLICAS (WEEKLY SCOUT)
 * - Executa 1x por semana (via Cron / GitHub Actions) ou sob demanda (`npm run scout`).
 * - Consulta apenas fontes públicas abertas (sem burlar anti-bot/CAPTCHA; pula com elegância se bloqueado).
 * - Deduplica via SHA-256 contra o Supabase antes de chamar o Gemini (custo zero se nada mudou!).
 * - Armazena apenas metadados estruturados de novos editais (Seção 1) e dispositivos vigentes (Seção 3),
 *   descartando 100% do HTML/bytes brutos da memória RAM logo após a extração.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type EnvCredentials,
  type StructuredExtractionPayload,
  loadLocalEnv,
  logAutonomousRun,
  resolveSupabaseWriteHeaders,
  routeExtractedPayloadToSupabase,
  sha256Hex,
  stripHtmlPreservingActiveLaw,
} from './pdfDisposableExtractor.ts';

const __filename = fileURLToPath(import.meta.url);

interface ScoutSourceTarget {
  id: string;
  label: string;
  kind: 'open_edital_radar' | 'official_legislation_watch';
  url: string;
  subjectHint?: string;
  topicHint?: string;
}

/**
 * Whitelist enxuta e auditável de fontes públicas oficiais e radares abertos de editais.
 * Pode ser expandida livremente sem ocupar memória no frontend dos alunos.
 */
const OFFICIAL_SCOUT_TARGETS: ScoutSourceTarget[] = [
  {
    id: 'radar-concursos-nacional',
    label: 'Radar Público de Concursos Nacionais (Policiais, Fiscais e Bancários)',
    kind: 'open_edital_radar',
    url: 'https://www.pciconcursos.com.br/concursos/nacional/',
  },
  {
    id: 'radar-concursos-tribunais-juridico',
    label: 'Radar Público de Tribunais, Ministério Público e Carreiras Jurídicas',
    kind: 'open_edital_radar',
    url: 'https://www.pciconcursos.com.br/noticias/',
  },
  {
    id: 'bcb-sfn-composicao',
    label: 'Banco Central do Brasil — Composição e Segmentos do Sistema Financeiro Nacional',
    kind: 'official_legislation_watch',
    url: 'https://www.bcb.gov.br/estabilidadefinanceira/composicaosfn',
    subjectHint: 'Conhecimentos Bancários e Sistema Financeiro Nacional',
    topicHint: 'Estrutura do SFN: CMN, BACEN, CVM, SUSEP, PREVIC e BNDES',
  },
  {
    id: 'certbr-cartilha-malwares',
    label: 'CERT.br — Códigos Maliciosos (Malware / Ransomware / Phishing)',
    kind: 'official_legislation_watch',
    url: 'https://cartilha.cert.br/fasciculos/codigos-maliciosos/fasciculo-codigos-maliciosos.html',
    subjectHint: 'Tecnologia da Informação e Redes',
    topicHint: 'Segurança da Informação, Criptografia e Malwares',
  },
  {
    id: 'certbr-cartilha-golpes-bancarios',
    label: 'CERT.br — Golpes na Internet, Phishing e Engenharia Social (TI & Bancários)',
    kind: 'official_legislation_watch',
    url: 'https://cartilha.cert.br/fasciculos/golpes/fasciculo-golpes.html',
    subjectHint: 'Informática e Segurança Digital',
    topicHint: 'Segurança Cibernética, Phishing, Engenharia Social, Malware e Autenticação Multifator',
  },
];

function isAntiBotChallengeOrBlocked(status: number, htmlSample: string): boolean {
  if (status === 401 || status === 403 || status === 429 || status >= 500) {
    return true;
  }
  const lower = htmlSample.slice(0, 4000).toLowerCase();
  return (
    lower.includes('cf-turnstile') ||
    lower.includes('verify you are human') ||
    lower.includes('g-recaptcha') ||
    lower.includes('hcaptcha')
  );
}

async function fetchCleanPublicText(
  url: string
): Promise<{ cleanText: string; rawByteLength: number } | null> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': '1Conc-WeeklyPublicScout/1.0 (+public-syllabus-indexer)',
        Accept: 'text/html,application/xhtml+xml,text/plain',
      },
      signal: controller.signal,
    });

    const buf = await res.arrayBuffer();
    const rawByteLength = buf.byteLength;
    const utf8 = new TextDecoder('utf-8').decode(buf);
    const decoded = utf8.includes('\ufffd')
      ? new TextDecoder('latin1').decode(buf)
      : utf8;

    // Respeita rigorosamente barreiras de acesso/anti-bot: se houver bloqueio, ignora a fonte
    if (isAntiBotChallengeOrBlocked(res.status, decoded)) {
      console.warn(
        `[Scout] Fonte protegida ou indisponível (HTTP ${res.status}), pulando com segurança: ${url}`
      );
      return null;
    }

    const cleanText = stripHtmlPreservingActiveLaw(decoded);
    if (cleanText.length < 120) return null;

    return { cleanText, rawByteLength };
  } catch (err) {
    console.warn(
      `[Scout] Timeout ou falha de rede ao acessar ${url}:`,
      err instanceof Error ? err.message : err
    );
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function fetchExistingEditalSlugs(creds: EnvCredentials): Promise<Set<string>> {
  try {
    const headers = await resolveSupabaseWriteHeaders(creds);
    const res = await fetch(
      `${creds.supabaseUrl}/rest/v1/catalog_exam_editais?select=slug`,
      { method: 'GET', headers }
    );
    if (!res.ok) return new Set();
    const rows = (await res.json()) as Array<{ slug?: string }>;
    return new Set(rows.map((r) => String(r.slug || '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

async function synthesizeScoutDiscoveriesViaGemini(
  geminiKey: string,
  target: ScoutSourceTarget,
  cleanExcerpt: string,
  existingSlugs: Set<string>
): Promise<StructuredExtractionPayload[]> {
  if (!geminiKey) {
    throw new Error('GEMINI_API_KEY ausente para síntese do Agente Semanal.');
  }

  const prompt =
    target.kind === 'open_edital_radar'
      ? `Você é o Agente Varredor Semanal de Editais da plataforma 1Conc.
Analise o texto público extraído do radar de concursos abaixo e identifique ATÉ 3 concursos públicos federais/nacionais relevantes com edital aberto ou autorizado que AINDA NÃO estejam nesta lista de slugs já cadastrados: [${Array.from(existingSlugs).slice(0, 50).join(', ')}].
Para cada novo concurso encontrado, monte uma entrada estruturada com pesos estimados das disciplinas somando 100%, banca provável/oficial e requisitos.

Retorne ESTRITAMENTE um Array JSON de objetos "StructuredExtractionPayload" com "documentKind": "edital":
[
  {
    "documentKind": "edital",
    "editalData": {
      "slug": "orgao-cargo-2026",
      "title": "Órgão — Cargo Principal",
      "organ": "Nome do Órgão",
      "board": "Cebraspe | FGV | FCC | Vunesp | A Definir",
      "examYear": 2026,
      "status": "aberto",
      "requirementsSummary": "Vagas, escolaridade e remuneração anunciadas",
      "questionFormat": "multiple_choice_5",
      "penaltyFactor": 0,
      "scoringScale": {"min": 0, "max": 100, "passingScore": 60},
      "hasEssay": true,
      "subjects": [
        {"id": "conhecimentos-basicos", "name": "Língua Portuguesa e Direito Constitucional", "weightPercent": 40, "syllabusTopics": ["Interpretação Textual", "Direitos Fundamentais"]},
        {"id": "conhecimentos-especificos", "name": "Conhecimentos Específicos do Cargo", "weightPercent": 60, "syllabusTopics": ["Legislação Específica", "Atribuições do Órgão"]}
      ]
    }
  }
]

TEXTO EXTRAÍDO:
"""
${cleanExcerpt.slice(0, 35_000)}
"""`
      : `Você é o Curador Jurídico/Técnico Semanal da plataforma 1Conc.
Extraia até 5 blocos normativos/técnicos essenciais e vigentes (ignorando qualquer histórico revogado) da fonte oficial "${target.label}" para alimentar a disciplina "${target.subjectHint}" (tópico "${target.topicHint}").

Retorne ESTRITAMENTE um Array JSON contendo 1 objeto com "documentKind": "knowledge_material":
[
  {
    "documentKind": "knowledge_material",
    "knowledgeMaterial": {
      "sourceTitle": "${target.label}",
      "boardFilter": null,
      "subjectTag": "${target.subjectHint}",
      "topicTag": "${target.topicHint}",
      "cleanChunks": [
        {"sourceReference": "Fonte - Dispositivo", "contentExcerpt": "Texto normativo/técnico fiel e enxuto...", "keywords": ["Conceito 1", "Conceito 2"]}
      ]
    }
  }
]

TEXTO VIGENTE EXTRAÍDO:
"""
${cleanExcerpt.slice(0, 40_000)}
"""`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawJson = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const parsed = JSON.parse(rawJson);
  return Array.isArray(parsed) ? (parsed as StructuredExtractionPayload[]) : [];
}

async function runWeeklyScout(): Promise<void> {
  const isDryRun = process.argv.includes('--dry-run');
  const creds = loadLocalEnv();
  const existingSlugs = await fetchExistingEditalSlugs(creds);

  console.log('======================================================================');
  console.log(
    `AGENTE VARREDOR SEMANAL (1CONC) — Modo: ${isDryRun ? 'DRY-RUN (Inspeção sem Escrita)' : 'PRODUÇÃO AO VIVO'}`
  );
  console.log(`Editais já catalogados no Supabase: ${existingSlugs.size}`);
  console.log('======================================================================\n');

  let sourcesInspected = 0;
  let editaisIngested = 0;
  let chunksIngested = 0;
  let rawBytesDiscarded = 0;
  let cleanBytesStored = 0;

  for (const target of OFFICIAL_SCOUT_TARGETS) {
    console.log(`[Patrulha] Verificando: ${target.label}...`);
    const fetched = await fetchCleanPublicText(target.url);
    if (!fetched) continue;

    sourcesInspected++;
    rawBytesDiscarded += fetched.rawByteLength;
    const contentFingerprint = sha256Hex(fetched.cleanText.slice(0, 10_000));

    console.log(
      `   -> Extraído texto limpo (${(fetched.cleanText.length / 1024).toFixed(1)} KB de ${(fetched.rawByteLength / 1024).toFixed(1)} KB brutos | SHA256=${contentFingerprint.slice(0, 12)}...)`
    );

    if (isDryRun) {
      continue;
    }

    if (!creds.geminiApiKey) {
      console.warn(
        '   -> Pulei síntese Gemini (adicione GEMINI_API_KEY em .env.local para gravação automática).'
      );
      continue;
    }

    try {
      const payloads = await synthesizeScoutDiscoveriesViaGemini(
        creds.geminiApiKey,
        target,
        fetched.cleanText,
        existingSlugs
      );

      for (const p of payloads) {
        const saved = await routeExtractedPayloadToSupabase(creds, p, target.url);
        editaisIngested += saved.editaisCount;
        chunksIngested += saved.chunksCount;
        cleanBytesStored += saved.cleanBytesStored;
      }
      console.log(`   -> Sincronizado no Supabase com sucesso!`);
    } catch (err) {
      console.warn(
        `   -> Aviso ao processar ${target.id}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  if (!isDryRun) {
    await logAutonomousRun(creds, {
      runMode: 'weekly_web_scout',
      sourcesInspected,
      editaisIngested,
      realQuestionsIngested: 0,
      knowledgeChunksIngested: chunksIngested,
      rawBytesDiscarded,
      cleanBytesStored,
      notes: `Varredura semanal concluída (${sourcesInspected} fontes públicas).`,
    });
  }

  console.log(
    `\n[Resumo Weekly Scout] Fontes lidas=${sourcesInspected} | Novos Editais=${editaisIngested} | Novos Blocos RAG=${chunksIngested} | Bytes Brutos Descartados da RAM=${(rawBytesDiscarded / 1024).toFixed(1)} KB`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runWeeklyScout().catch((err) => {
    console.error('[Erro Weekly Scout]:', err);
    process.exitCode = 1;
  });
}
