/**
 * FERRAMENTA INTERNA DE PRODUÇÃO / ENGENHARIA (INVISÍVEL PARA OS ALUNOS)
 * Escaneia o código-fonte real do Project-1Conc (arquivos, linhas, funções exportadas e SQL)
 * e atualiza automaticamente a documentação viva, o Grafo ([[wikilinks]]), o Mapa (.canvas)
 * e a Base (.base) no Vault Obsidian local configurado em OBSIDIAN_VAULT_DIR (.env.local).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

function resolveLocalEnvVar(key: string): string {
  if (process.env[key]) return String(process.env[key]).trim();
  const envPath = path.join(PROJECT_ROOT, '.env.local');
  if (!fs.existsSync(envPath)) return '';
  const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0 && trimmed.slice(0, idx).trim() === key) {
      return trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
    }
  }
  return '';
}

// Destino no Vault Obsidian interno lido exclusivamente do .env.local (zero caminhos pessoais no GitHub)
const VAULT_ROOT = resolveLocalEnvVar('OBSIDIAN_VAULT_DIR');
const TARGET_PROJECT_DIR = VAULT_ROOT
  ? path.join(VAULT_ROOT, '01-projetos', 'Project-1Conc')
  : '';
const TARGET_MODULES_DIR = TARGET_PROJECT_DIR
  ? path.join(TARGET_PROJECT_DIR, 'Modulos')
  : '';

interface ScannedFileInfo {
  relPath: string;
  linesCount: number;
  exportedSymbols: string[];
}

interface SubsystemSpec {
  id: string;
  noteName: string;
  title: string;
  phaseNumber: number;
  layer: 'dados' | 'motor-matematico' | 'ia-multimodal' | 'interface-telemetria' | 'nuvem-rag';
  canvasColor: string; // "1".."6"
  canvasPos: { x: number; y: number };
  summary: string;
  files: string[];
  knowledgeLinks: string[]; // Conexões [[wikilinks]] com 02-conhecimento do Vault Brain!
  codeHighlight?: { lang: string; snippet: string };
}

function deterministicHex16(seed: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

function scanSourceFile(relPath: string): ScannedFileInfo {
  const fullPath = path.join(PROJECT_ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    return { relPath, linesCount: 0, exportedSymbols: [] };
  }

  const raw = fs.readFileSync(fullPath, 'utf-8');
  const linesCount = raw.split(/\r?\n/).length;
  const exportedSymbols: string[] = [];

  if (relPath.endsWith('.sql')) {
    const sqlRegex =
      /create\s+(?:or\s+replace\s+)?(?:table|function|view)\s+(?:if\s+not\s+exists\s+)?public\.([a-zA-Z0-9_]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = sqlRegex.exec(raw)) !== null) {
      if (!exportedSymbols.includes(m[1])) exportedSymbols.push(m[1]);
    }
  } else {
    const tsRegex =
      /export\s+(?:async\s+)?(?:function|const|interface|type)\s+([a-zA-Z0-9_]+)/g;
    let m: RegExpExecArray | null;
    while ((m = tsRegex.exec(raw)) !== null) {
      if (!exportedSymbols.includes(m[1])) exportedSymbols.push(m[1]);
    }
    if (/export\s+default\s+function\s+([a-zA-Z0-9_]+)/.test(raw)) {
      const defMatch = raw.match(/export\s+default\s+function\s+([a-zA-Z0-9_]+)/);
      if (defMatch && !exportedSymbols.includes(defMatch[1])) {
        exportedSymbols.push(defMatch[1]);
      }
    }
  }

  return { relPath, linesCount, exportedSymbols };
}

const SUBSYSTEMS: SubsystemSpec[] = [
  {
    id: 'mod-f1',
    noteName: '01 - Fundacao de Dados e Edital',
    title: 'Fase 1 — Fundação de Dados, Contratos e Persistência Local',
    phaseNumber: 1,
    layer: 'dados',
    canvasColor: '5',
    canvasPos: { x: -520, y: 0 },
    summary:
      'Parametrização universal de editais (ExamBlueprint), fator de chute psicométrico c_i, telemetria bruta com suporte a itens em branco (Cebraspe) e StorageAdapter com teto rígido de memória.',
    files: [
      'src/types/examBlueprint.ts',
      'src/types/telemetry.ts',
      'src/data/presets.ts',
      'src/storage/storageAdapter.ts',
    ],
    knowledgeLinks: [
      'Normalização e Modelagem Relacional',
      'Microsserviços e Bounded Contexts',
    ],
    codeHighlight: {
      lang: 'typescript',
      snippet: `export function getGuessingParameterC(format: QuestionFormat): number {
  switch (format) {
    case 'multiple_choice_5': return 0.20;
    case 'multiple_choice_4': return 0.25;
    case 'true_false_penalty': return 0.50;
  }
}`,
    },
  },
  {
    id: 'mod-f2',
    noteName: '02 - Motor Matematico TRI e Ebbinghaus',
    title: 'Fase 2 — Motor Matemático Autônomo (TRI 3PL, Fisher, Hesitação e Ω_k)',
    phaseNumber: 2,
    layer: 'motor-matematico',
    canvasColor: '6',
    canvasPos: { x: 40, y: -140 },
    summary:
      'Cérebro psicométrico puro: estima proficiência θ_k via MAP Newton-Raphson, mede incerteza epistêmica σ_k pela Informação de Fisher, diagnostica hesitação temporal em 7 perfis, calcula retenção de Ebbinghaus R_k(Δt) e aloca lotes via prioridade auto-adaptativa Ω_k.',
    files: [
      'src/engine/irtEstimator.ts',
      'src/engine/behavioralAndMemory.ts',
      'src/engine/collectiveCalibrator.ts',
      'src/engine/examApexEvaluator.ts',
      'src/engine/legislativeAlertMatcher.ts',
      'src/engine/decisionEngine.ts',
      'teste/simularMotor.ts',
      'teste/simularCalibracaoColetiva.ts',
      'teste/simularJuizApice.ts',
    ],
    knowledgeLinks: [
      'Microsserviços e Bounded Contexts',
      'Arquitetura Orientada a Eventos',
    ],
    codeHighlight: {
      lang: 'typescript',
      snippet: `// Função de Utilidade Autônoma Omega_k (Seção 3.5)
const priorityOmega =
  weights.w1Syllabus * syllabusWeightP +
  weights.w2ProficiencyGap * (1 - irt.normalizedMastery) +
  weights.w3ErrorRecurrence * mem.errorRecurrenceRho +
  weights.w4ForgettingCurve * (1 - mem.retentionR) +
  weights.w5EpistemicUncertainty * normalizedUncertainty;`,
    },
  },
  {
    id: 'mod-f3',
    noteName: '03 - Coleta Invisivel de Telemetria e Prova',
    title: 'Fase 3 — Sensor Invisível de Telemetria e Ambiente Universal de Prova',
    phaseNumber: 3,
    layer: 'interface-telemetria',
    canvasColor: '4',
    canvasPos: { x: 40, y: 180 },
    summary:
      'Cronometragem silenciosa por questão via useRef + performance.now() (zero re-renders, pausa ao trocar aba ou ao confirmar gabarito), contagem de trocas m_i e interface camaleão para Certo/Errado/Branco (Cebraspe PF) ou Múltipla Escolha com feedback em 3 camadas.',
    files: [
      'src/hooks/useQuestionTelemetry.ts',
      'src/components/QuizSessionView.tsx',
      'src/App.tsx',
    ],
    knowledgeLinks: ['Arquitetura Orientada a Eventos'],
  },
  {
    id: 'mod-f4',
    noteName: '04 - Orquestrador de Streaming Gemini AI',
    title: 'Fase 4 — Orquestrador de Streaming Assíncrono em Lotes e Anti-Repetição',
    phaseNumber: 4,
    layer: 'ia-multimodal',
    canvasColor: '2',
    canvasPos: { x: 620, y: -140 },
    summary:
      'Abre o simulado em poucos segundos com lote ágil de 4 questões no gemini-3.8-flash, pré-carrega lotes de 6 em 2º plano protegido por trava síncrona (fetchingBatchRef), aplica índice compacto anti-repetição e traduz diretivas matemáticas em prompts cirúrgicos.',
    files: [
      'src/services/aiStreamingOrchestrator.ts',
      'src/hooks/useAdaptiveStreamingQuiz.ts',
    ],
    knowledgeLinks: [
      'Arquitetura Orientada a Eventos',
      'Idempotência em Sistemas Distribuídos',
    ],
  },
  {
    id: 'mod-f5',
    noteName: '05 - Deck SRS e Criador Livre de Concursos',
    title: 'Fase 5 — Cards de Repetição Espaçada Explicáveis e Concursos Ilimitados',
    phaseNumber: 5,
    layer: 'interface-telemetria',
    canvasColor: '3',
    canvasPos: { x: 620, y: 180 },
    summary:
      'Gera cards pós-prova diagnosticando não apenas erros, mas também acertos frágeis por hesitação/chute (η >= 0.6), brancos estratégicos e queda na curva de Ebbinghaus (<75%), além de modal para cadastro ilimitado de novos editais validados em 100%.',
    files: [
      'src/engine/spacedReviewCards.ts',
      'src/components/SpacedReviewDeck.tsx',
      'src/components/CustomBlueprintModal.tsx',
      'src/components/LegislativeUpdateBanner.tsx',
      'src/components/StudentAnalyticsPanel.tsx',
      'src/components/QuickFlashcardReviewView.tsx',
      'src/components/mvp/SubjectInterestSelector.tsx',
    ],
    knowledgeLinks: ['Normalização e Modelagem Relacional'],
  },
  {
    id: 'mod-f6',
    noteName: '06 - Estudio Multimodal de Redacao OCR',
    title: 'Fase 6 — Módulo de Redação Manuscrita com Visão Multimodal e Loop S_k',
    phaseNumber: 6,
    layer: 'ia-multimodal',
    canvasColor: '6',
    canvasPos: { x: 1180, y: -140 },
    summary:
      'Comprime foto da folha manuscrita em RAM (<canvas> 1600px), realiza perícia óptica com índice de incerteza σ_OCR sem mascarar erros ortográficos, corrige pela rubrica da banca e converte falhas gramaticais/jurídicas em AttemptTelemetry para retroalimentar o vetor S_k.',
    files: [
      'src/services/essayMultimodalService.ts',
      'src/components/EssayStudioView.tsx',
      'src/pages/app/EssayStudioPage.tsx',
    ],
    knowledgeLinks: ['Microsserviços e Bounded Contexts'],
  },
  {
    id: 'mod-f7',
    noteName: '07 - Supabase PostgreSQL e RAG Juridico Hibrido',
    title: 'Fase 7 — Banco PostgreSQL (sa-east-1), Busca Híbrida pgvector/FTS e Sync RLS',
    phaseNumber: 7,
    layer: 'nuvem-rag',
    canvasColor: '4',
    canvasPos: { x: 1180, y: 180 },
    summary:
      'Zero leis estáticas no código: fatiador automático por Artigo/Súmula indexado no Supabase com busca híbrida (45% tsvector Português GIN + 55% pgvector HNSW 768d), sincronização multi-dispositivo idempotente (client_sync_key) e isolamento RLS.',
    files: [
      'supabase/migrations/001_adaptive_platform_schema.sql',
      'supabase/migrations/002_collective_calibration_rpc.sql',
      'supabase/migrations/003_autonomous_sections_and_apex_schema.sql',
      'supabase/migrations/004_multitrack_catalog_schema.sql',
      'supabase/migrations/005_living_legislation_and_alerts_schema.sql',
      'supabase/migrations/006_student_profiles_exam_sessions_and_isolation.sql',
      'supabase/functions/gemini-gateway/index.ts',
      'scripts/pdfDisposableExtractor.ts',
      'scripts/weeklyAutonomousScout.ts',
      'scripts/dailyLegislativePulse.ts',
      'src/services/geminiGatewayClient.ts',
      'src/services/memoryCache.ts',
      'src/services/studentProfileSync.ts',
      'src/services/knowledgeRepository.ts',
      'src/services/cloudSyncService.ts',
      'src/components/CloudDatabaseModal.tsx',
    ],
    knowledgeLinks: [
      'Idempotência em Sistemas Distribuídos',
      'Índices B-Tree e Otimização SQL',
      'Normalização e Modelagem Relacional',
      'Transações ACID e Níveis de Isolamento',
      'Transactional Outbox Pattern',
      'Amazon RDS e Alta Disponibilidade Multi-AZ',
      'AWS Lambda e Computação Serverless',
    ],
    codeHighlight: {
      lang: 'sql',
      snippet: `-- Busca Híbrida Jurídica (Léxica Português + Cosseno Vetorial 768d)
select
  s.id,
  s.source_reference,
  s.content_excerpt,
  (0.45 * s.lexical_score + 0.55 * s.semantic_score + s.taxonomy_bonus)::float as hybrid_score
from scored s
order by hybrid_score desc
limit greatest(1, least(p_match_count, 8));`,
    },
  },
];

function runSync(): void {
  if (!VAULT_ROOT || !fs.existsSync(VAULT_ROOT)) {
    return;
  }

  fs.mkdirSync(TARGET_MODULES_DIR, { recursive: true });

  const todayIso = new Date().toISOString().slice(0, 10);
  const nowPtBr = new Date().toLocaleString('pt-BR');

  let totalProjectLoc = 0;
  let totalExportedSymbols = 0;

  const subsystemStats = new Map<
    string,
    { loc: number; symbolCount: number; scannedFiles: ScannedFileInfo[] }
  >();

  // 1. Escaneia todos os arquivos reais do projeto e gera as notas de cada módulo seguindo .antigravityrules
  for (const sub of SUBSYSTEMS) {
    const scannedFiles = sub.files.map(scanSourceFile);
    const loc = scannedFiles.reduce((acc, f) => acc + f.linesCount, 0);
    const symbolCount = scannedFiles.reduce(
      (acc, f) => acc + f.exportedSymbols.length,
      0
    );

    totalProjectLoc += loc;
    totalExportedSymbols += symbolCount;
    subsystemStats.set(sub.id, { loc, symbolCount, scannedFiles });

    const filesSection = scannedFiles
      .map((f) => {
        const syms =
          f.exportedSymbols.length > 0
            ? f.exportedSymbols.map((s) => `\`${s}\``).join(', ')
            : '*Módulo interno*';
        return `- \`${f.relPath}\` (**${f.linesCount} linhas**) → Exporta: ${syms}`;
      })
      .join('\n');

    const codeSection = sub.codeHighlight
      ? [
          '',
          '### Trecho-Chave de Engenharia',
          '',
          `\`\`\`${sub.codeHighlight.lang}`,
          sub.codeHighlight.snippet,
          '```',
        ].join('\n')
      : '';

    const relatedKnowledge = sub.knowledgeLinks
      .map((k) => `- [[${k}]]`)
      .join('\n');

    const noteMd = [
      '---',
      `title: "${sub.title}"`,
      'created: 2026-12-12',
      `updated: "${todayIso}"`,
      `fase: ${sub.phaseNumber}`,
      `camada: "${sub.layer}"`,
      `arquivos_count: ${scannedFiles.length}`,
      `linhas_codigo: ${loc}`,
      `funcoes_exportadas: ${symbolCount}`,
      'status: concluido',
      'tags:',
      '  - project-1conc',
      '  - modulo-engenharia',
      `  - camada/${sub.layer}`,
      '---',
      '',
      `# ${sub.title}`,
      '',
      '⬅️ Hub Central do Projeto: [[Project-1Conc — Hub de Engenharia]] | 🗺️ Mapa Visual: [[Mapa Arquitetural — Project-1Conc.canvas]]',
      '',
      '## Contexto / Problema',
      '',
      sub.summary,
      '',
      '## Solução / Notas de Implementação',
      '',
      '### Arquivos e Contratos Reais no Repositório (`Project-1Conc`)',
      filesSection,
      codeSection,
      '',
      '## Relacionados (`02-conhecimento`)',
      '',
      relatedKnowledge,
      '',
    ].join('\n');

    fs.writeFileSync(
      path.join(TARGET_MODULES_DIR, `${sub.noteName}.md`),
      noteMd,
      'utf-8'
    );
  }

  // 2. Gera o arquivo Obsidian Base (.base) para gestão visual dos módulos em Tabela, Kanban e Cards
  const baseYaml = [
    'filters:',
    '  and:',
    '    - \'file.hasTag("project-1conc")\'',
    '    - \'file.hasTag("modulo-engenharia")\'',
    '',
    'formulas:',
    '  densidade_simbolos: \'funcoes_exportadas.toString() + " exports (" + linhas_codigo.toString() + " LOC)"\'',
    '  fase_badge: \'"Fase " + fase.toString()\'',
    '',
    'properties:',
    '  formula.fase_badge:',
    '    displayName: "Fase"',
    '  note.camada:',
    '    displayName: "Camada Arquitetural"',
    '  note.arquivos_count:',
    '    displayName: "Arquivos"',
    '  note.linhas_codigo:',
    '    displayName: "Linhas (LOC)"',
    '  note.funcoes_exportadas:',
    '    displayName: "Símbolos Exportados"',
    '  note.status:',
    '    displayName: "Status"',
    '  note.updated:',
    '    displayName: "Último Sync"',
    '',
    'views:',
    '  - type: table',
    '    name: "Módulos por Fase"',
    '    sort:',
    '      - property: fase',
    '        direction: ASC',
    '    order:',
    '      - formula.fase_badge',
    '      - file.name',
    '      - camada',
    '      - arquivos_count',
    '      - linhas_codigo',
    '      - funcoes_exportadas',
    '      - status',
    '    summaries:',
    '      arquivos_count: Sum',
    '      linhas_codigo: Sum',
    '      funcoes_exportadas: Sum',
    '',
    '  - type: kanban',
    '    name: "Kanban por Camada"',
    '    groupBy:',
    '      property: note.camada',
    '      direction: ASC',
    '    groupOrder:',
    '      - dados',
    '      - motor-matematico',
    '      - interface-telemetria',
    '      - ia-multimodal',
    '      - nuvem-rag',
    '    order:',
    '      - file.name',
    '      - formula.fase_badge',
    '      - formula.densidade_simbolos',
    '',
    '  - type: cards',
    '    name: "Galeria Arquitetural"',
    '    sort:',
    '      - property: fase',
    '        direction: ASC',
    '    order:',
    '      - file.name',
    '      - formula.fase_badge',
    '      - camada',
    '      - formula.densidade_simbolos',
    '',
  ].join('\n');

  fs.writeFileSync(
    path.join(TARGET_PROJECT_DIR, 'Modulos de Engenharia — Project-1Conc.base'),
    baseYaml,
    'utf-8'
  );

  // 3. Gera o Mapa Visual Interativo de Arquitetura (.canvas — JSON Canvas Spec 1.0)
  const canvasNodes: Array<Record<string, unknown>> = [];
  const canvasEdges: Array<Record<string, unknown>> = [];

  canvasNodes.push({
    id: deterministicHex16('p1conc-group-main'),
    type: 'group',
    x: -560,
    y: -220,
    width: 2260,
    height: 700,
    label: `Arquitetura de Produção — Project-1Conc (${totalProjectLoc} LOC • ${totalExportedSymbols} exports)`,
    color: '5',
  });

  for (const sub of SUBSYSTEMS) {
    const stat = subsystemStats.get(sub.id)!;
    const fileBullets = stat.scannedFiles
      .map((f) => `- \`${path.basename(f.relPath)}\` (${f.linesCount}L)`)
      .join('\n');

    canvasNodes.push({
      id: deterministicHex16(sub.id),
      type: 'text',
      x: sub.canvasPos.x,
      y: sub.canvasPos.y,
      width: 460,
      height: 250,
      color: sub.canvasColor,
      text: [
        `### [[${sub.noteName}|Fase ${sub.phaseNumber}: ${sub.noteName.slice(5)}]]`,
        `**Camada:** \`${sub.layer}\` | **${stat.loc} LOC** | **${stat.symbolCount} exports**`,
        '',
        fileBullets,
      ].join('\n'),
    });
  }

  const flowConnections: Array<[string, string, string]> = [
    ['mod-f1', 'mod-f2', 'ExamBlueprint + AttemptTelemetry'],
    ['mod-f1', 'mod-f3', 'StorageAdapter'],
    ['mod-f3', 'mod-f2', 'Tempo t_i + Trocas m_i'],
    ['mod-f2', 'mod-f4', 'Plano Autônomo Ω_k'],
    ['mod-f2', 'mod-f5', 'Diagnóstico 4 Quadrantes + Ebbinghaus'],
    ['mod-f4', 'mod-f6', 'gemini-3.8-flash Multimodal'],
    ['mod-f6', 'mod-f2', 'Retroalimenta Lacunas S_k'],
    ['mod-f7', 'mod-f4', 'RAG Híbrido pgvector + FTS'],
    ['mod-f3', 'mod-f7', 'Sync Idempotente RLS'],
  ];

  flowConnections.forEach(([fromId, toId, label], idx) => {
    canvasEdges.push({
      id: deterministicHex16(`edge-${idx}-${fromId}-${toId}`),
      fromNode: deterministicHex16(fromId),
      fromSide: 'right',
      toNode: deterministicHex16(toId),
      toSide: 'left',
      toEnd: 'arrow',
      label,
    });
  });

  fs.writeFileSync(
    path.join(TARGET_PROJECT_DIR, 'Mapa Arquitetural — Project-1Conc.canvas'),
    JSON.stringify({ nodes: canvasNodes, edges: canvasEdges }, null, 2),
    'utf-8'
  );

  // 4. Gera o Hub Central de Engenharia com Mermaid e links para o Graph View
  const allKnowledgeSet = new Set<string>();
  SUBSYSTEMS.forEach((s) => s.knowledgeLinks.forEach((k) => allKnowledgeSet.add(k)));

  const hubMd = [
    '---',
    'title: "Project-1Conc — Hub de Engenharia e Arquitetura"',
    'created: 2026-12-12',
    `updated: "${todayIso}"`,
    'status: ativo',
    `total_loc: ${totalProjectLoc}`,
    `total_exports: ${totalExportedSymbols}`,
    'supabase_region: "sa-east-1"',
    'tags:',
    '  - project-1conc',
    '  - arquitetura',
    '  - producao-interna',
    '---',
    '',
    '# 🧠 Project-1Conc — Hub Interno de Engenharia e Produto',
    '',
    `> [!important] Painel Exclusivo de Produção (Último Sync Automático: ${nowPtBr})`,
    `> - **Código Monitorado:** \`Project-1Conc\` (**${totalProjectLoc} linhas de código** • **${totalExportedSymbols} contratos/funções exportadas**)`,
    '> - **Banco em Produção:** Supabase PostgreSQL `1conc-adaptativo` (`sa-east-1`, São Paulo — `pgvector` + FTS Português + RLS)',
    '> - 🗺️ **Mapa Visual Interativo:** [[Mapa Arquitetural — Project-1Conc.canvas]]',
    '> - 🗃️ **Base Kanban & Tabela de Módulos:** [[Modulos de Engenharia — Project-1Conc.base]]',
    '',
    '## 1. Topologia de Dados e Decisão Autônoma',
    '',
    '```mermaid',
    'flowchart LR',
    '    F1["Fase 1: Contratos & Storage"] --> F2["Fase 2: Motor TRI 3PL + Ebbinghaus"]',
    '    F3["Fase 3: Prova & Sensor Invisível"] -->|"t_i, m_i, brancos"| F2',
    '    F2 -->|"Plano Autônomo Ω_k"| F4["Fase 4: Streaming gemini-3.8-flash"]',
    '    F2 --> F5["Fase 5: Cards SRS Explicáveis"]',
    '    F6["Fase 6: Redação OCR σ_OCR"] -->|"Lacunas -> Telemetria"| F2',
    '    F7["Fase 7: Supabase RAG Híbrido"] -->|"Top-3 Artigos Lei"| F4',
    '    F3 <-->|"client_sync_key RLS"| F7',
    '```',
    '',
    '## 2. Visão Viva dos Sub-Sistemas (Obsidian Base)',
    '',
    '![[Modulos de Engenharia — Project-1Conc.base]]',
    '',
    '## 3. Módulos de Engenharia do Sistema',
    '',
    ...SUBSYSTEMS.map((s) => {
      const st = subsystemStats.get(s.id)!;
      return `- [[${s.noteName}|${s.title}]] — **${st.loc} LOC** (${st.symbolCount} exports)`;
    }),
    '',
    '## 4. Ligações Teóricas com `02-conhecimento` (Graph View)',
    '',
    ...Array.from(allKnowledgeSet).map((k) => `- [[${k}]]`),
    '',
  ].join('\n');

  fs.writeFileSync(
    path.join(TARGET_PROJECT_DIR, 'Project-1Conc — Hub de Engenharia.md'),
    hubMd,
    'utf-8'
  );

  console.log(
    `[Obsidian Dev Sync] Sucesso! Vault atualizado em "${TARGET_PROJECT_DIR}" (${totalProjectLoc} LOC, ${SUBSYSTEMS.length} subsistemas).`
  );
}

runSync();
