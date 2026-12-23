/**
 * FERRAMENTA INTERNA DE PRODUÇÃO / ENGENHARIA (INVISÍVEL PARA OS ALUNOS)
 * Escaneia dinamicamente toda a estrutura de pastas e arquivos reais do Project-1Conc
 * (arquivos, linhas, funções exportadas, imports internos e SQL) e atualiza automaticamente:
 * - Todas as pastas espelhadas do projeto no Obsidian (com índice por pasta e nota por arquivo)
 * - Notas de módulos arquiteturais em `Modulos/` (Fases 1 a 9)
 * - Bases interativas (.base) de módulos e estrutura completa de código
 * - Mapa Visual Interativo (.canvas) e Hub Central de Engenharia com árvore navegável
 * Destino configurado em OBSIDIAN_VAULT_DIR (.env.local).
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

type ArchitectureLayer =
  | 'dados'
  | 'motor-matematico'
  | 'ia-multimodal'
  | 'interface-telemetria'
  | 'interface-mvp'
  | 'nuvem-rag'
  | 'operacao-ci';

interface ScannedFileInfo {
  relPath: string;
  vaultFolderRel: string;
  noteFileName: string;
  noteBasename: string;
  ext: string;
  linesCount: number;
  exportedSymbols: string[];
  internalImports: string[];
  headerSummary: string;
  previewLang: string;
  previewSnippet: string;
}

interface SubsystemSpec {
  id: string;
  noteName: string;
  title: string;
  phaseNumber: number;
  layer: ArchitectureLayer;
  canvasColor: string; // "1".."6"
  canvasPos: { x: number; y: number };
  summary: string;
  files: string[];
  knowledgeLinks: string[]; // Conexões [[wikilinks]] com 02-conhecimento do Vault Brain!
  codeHighlight?: { lang: string; snippet: string };
}

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'dist-ssr',
  '.vscode',
  'ingestao-pdfs',
]);

const IGNORED_REL_PREFIXES = ['.github/modernize'];

const IGNORED_FILES = new Set([
  'package-lock.json',
  '.DS_Store',
  'Thumbs.db',
  '.gitkeep',
]);

const FOLDER_DESCRIPTIONS: Record<string, string> = {
  raiz: 'Arquivos de configuração raiz do projeto (Vite, TypeScript, Vercel, dependências npm, regras do agente e modelo de variáveis de ambiente).',
  src: 'Ponto de entrada da aplicação React + Vite (`main.tsx`, `App.tsx`, CSS global).',
  'src/components': 'Componentes reutilizáveis de prova, revisão espaçada, redação, analytics e sincronização em nuvem.',
  'src/components/mvp': 'Componentes exclusivos do fluxo MVP (tutor de IA, diagnóstico de erro, modal de abandono e seletor de interesses).',
  'src/context': 'Contextos React globais de estado do aluno, autenticação, tema dinâmico e sessões de prova.',
  'src/data': 'Presets e catálogos iniciais de editais e concursos.',
  'src/engine': 'Motor matemático puro: TRI 3PL, Informação de Fisher, Curva de Ebbinghaus, calibração coletiva, avaliador de ápice e priorização Ω_k.',
  'src/hooks': 'Hooks customizados para telemetria invisível de tempo/trocas e streaming adaptativo de questões.',
  'src/layouts': 'Shells visuais da aplicação: layout público (landing/login), app logado (navbar/sidebar) e modo foco de prova.',
  'src/mocks': 'Bases simuladas locais para áreas de concurso, provas, jornal da área, frases motivacionais e hub de estudo.',
  'src/pages': 'Páginas roteadas da plataforma organizadas por contexto de navegação.',
  'src/pages/app': 'Páginas principais da área logada do aluno (Dashboard, Simulados, Editais, Materiais, Caderno de Erros, Redação e Jornal).',
  'src/pages/exam': 'Fluxo imersivo de execução da prova e relatório detalhado de resultado pós-prova.',
  'src/pages/onboarding': 'Wizard de configuração inicial do perfil, carreira/área e metas do aluno.',
  'src/pages/public': 'Páginas públicas de entrada e autenticação (Landing Page e Login).',
  'src/routes': 'Definição do React Router e guardas de proteção de rotas autenticadas/onboarding.',
  'src/services': 'Camada de serviços: gateway Gemini, orquestrador de streaming, RAG jurídico, sync Supabase, perfil do aluno, redação multimodal e cache em memória.',
  'src/storage': 'Adaptador de persistência local com controle de memória e serialização segura.',
  'src/styles': 'Tokens CSS e temas visuais dinâmicos por carreira/área de concurso.',
  'src/types': 'Contratos TypeScript centrais (editais, telemetria cognitiva e modelos do MVP).',
  scripts: 'Scripts internos de engenharia, ingestão descartável de PDFs, robôs autônomos de editais/leis e sync com este Vault Obsidian.',
  supabase: 'Infraestrutura de backend PostgreSQL + Edge Functions no Supabase.',
  'supabase/functions': 'Edge Functions serverless executadas no Supabase.',
  'supabase/functions/gemini-gateway': 'Proxy seguro de chamadas à API Gemini com proteção de chave no servidor.',
  'supabase/migrations': 'Migrações SQL versionadas (tabelas, índices pgvector/FTS, RPCs de calibração coletiva e isolamento RLS por aluno).',
  teste: 'Simulações automatizadas de validação do motor matemático TRI, calibração coletiva e avaliador de ápice.',
  workflows: 'Automações CI/CD do GitHub Actions (`.github/workflows`) para pulso legislativo diário e busca semanal de novos editais.',
};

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

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function isSecretOrIgnoredFile(fileName: string): boolean {
  if (IGNORED_FILES.has(fileName)) return true;
  if (fileName === '.env') return true;
  if (fileName.startsWith('.env.') && fileName !== '.env.example') return true;
  if (fileName.endsWith('.local') || fileName.endsWith('.pem') || fileName.endsWith('.key')) {
    return true;
  }
  return false;
}

function mapRepoDirToVaultFolder(relDir: string): string {
  const posix = toPosix(relDir);
  if (!posix || posix === '.') return 'raiz';
  if (posix === '.github/workflows') return 'workflows';
  if (posix.startsWith('.github/workflows/')) {
    return `workflows/${posix.slice('.github/workflows/'.length)}`;
  }
  // Evita pastas ocultas iniciadas por ponto no Obsidian
  return posix
    .split('/')
    .map((seg) => (seg.startsWith('.') ? seg.slice(1) : seg))
    .join('/');
}

function inferCodeLang(relPath: string): string {
  const ext = path.extname(relPath).toLowerCase();
  switch (ext) {
    case '.ts':
      return 'typescript';
    case '.tsx':
      return 'tsx';
    case '.js':
    case '.mjs':
    case '.cjs':
      return 'javascript';
    case '.sql':
      return 'sql';
    case '.css':
      return 'css';
    case '.html':
      return 'html';
    case '.json':
      return 'json';
    case '.yml':
    case '.yaml':
      return 'yaml';
    case '.md':
      return 'markdown';
    default:
      return 'text';
  }
}

function inferLayerFromPath(relPath: string): ArchitectureLayer {
  if (relPath.startsWith('src/engine/') || relPath.startsWith('teste/')) {
    return 'motor-matematico';
  }
  if (
    relPath.startsWith('src/types/examBlueprint') ||
    relPath.startsWith('src/types/telemetry') ||
    relPath.startsWith('src/data/') ||
    relPath.startsWith('src/storage/')
  ) {
    return 'dados';
  }
  if (
    relPath.includes('essay') ||
    relPath.includes('Essay') ||
    relPath.includes('Streaming') ||
    relPath.includes('gemini')
  ) {
    return 'ia-multimodal';
  }
  if (
    relPath.startsWith('supabase/') ||
    relPath.includes('knowledgeRepository') ||
    relPath.includes('cloudSync') ||
    relPath.includes('CloudDatabase') ||
    relPath.includes('studentProfileSync') ||
    relPath.includes('memoryCache') ||
    relPath.startsWith('scripts/pdf') ||
    relPath.startsWith('scripts/weekly') ||
    relPath.startsWith('scripts/daily')
  ) {
    return 'nuvem-rag';
  }
  if (
    relPath.startsWith('src/pages/') ||
    relPath.startsWith('src/layouts/') ||
    relPath.startsWith('src/routes/') ||
    relPath.startsWith('src/styles/') ||
    relPath.startsWith('src/components/mvp/') ||
    relPath === 'src/types/mvp.ts' ||
    relPath === 'src/main.tsx' ||
    relPath === 'src/index.css'
  ) {
    return 'interface-mvp';
  }
  if (
    relPath.startsWith('src/hooks/') ||
    relPath.startsWith('src/components/') ||
    relPath === 'src/App.tsx'
  ) {
    return 'interface-telemetria';
  }
  return 'operacao-ci';
}

function extractHeaderSummary(raw: string, ext: string): string {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith('/**')) {
    const endIdx = trimmed.indexOf('*/');
    if (endIdx > 0) {
      const cleaned = trimmed
        .slice(3, endIdx)
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*\*\s?/, '').trim())
        .filter(Boolean)
        .join(' ');
      if (cleaned) return cleaned.slice(0, 320);
    }
  }
  if (ext === '.sql') {
    const commentLines: string[] = [];
    for (const line of trimmed.split(/\r?\n/).slice(0, 12)) {
      if (line.trim().startsWith('--')) {
        const cleaned = line.replace(/^\s*--+\s?/, '').trim();
        if (cleaned && !/^=+$/.test(cleaned) && !/^-+$/.test(cleaned)) {
          commentLines.push(cleaned);
        }
      } else if (commentLines.length > 0) {
        break;
      }
    }
    if (commentLines.length > 0) return commentLines.join(' ').slice(0, 320);
  }
  if (ext === '.yml' || ext === '.yaml') {
    const nameMatch = raw.match(/^name:\s*['"]?(.+?)['"]?\s*$/m);
    if (nameMatch) return `Workflow automatizado do GitHub Actions: ${nameMatch[1]}.`;
  }
  return '';
}

function extractExportedSymbols(raw: string, relPath: string): string[] {
  const exportedSymbols: string[] = [];
  const ext = path.extname(relPath).toLowerCase();

  if (ext === '.sql') {
    const sqlRegex =
      /create\s+(?:or\s+replace\s+)?(?:table|function|view|policy|trigger)\s+(?:if\s+not\s+exists\s+)?(?:"([^"]+)"|(?:public\.)?([a-zA-Z0-9_]+))/gi;
    let m: RegExpExecArray | null;
    while ((m = sqlRegex.exec(raw)) !== null) {
      const sym = m[1] || m[2];
      if (sym && !exportedSymbols.includes(sym)) exportedSymbols.push(sym);
    }
  } else if (ext === '.json' && path.basename(relPath) === 'package.json') {
    try {
      const parsed = JSON.parse(raw) as { scripts?: Record<string, string> };
      if (parsed.scripts) {
        for (const k of Object.keys(parsed.scripts)) {
          exportedSymbols.push(`npm run ${k}`);
        }
      }
    } catch {
      // ignora JSON inválido
    }
  } else if (ext === '.yml' || ext === '.yaml') {
    const jobMatches = raw.matchAll(/^\s{2}([a-zA-Z0-9_-]+):\s*$/gm);
    for (const m of jobMatches) {
      if (!['on', 'jobs', 'permissions', 'env'].includes(m[1]) && !exportedSymbols.includes(m[1])) {
        exportedSymbols.push(m[1]);
      }
    }
  } else if (['.ts', '.tsx', '.js', '.mjs', '.cjs'].includes(ext)) {
    const tsRegex =
      /export\s+(?:async\s+)?(?:function|const|let|class|interface|type)\s+([a-zA-Z0-9_]+)/g;
    let m: RegExpExecArray | null;
    while ((m = tsRegex.exec(raw)) !== null) {
      if (!exportedSymbols.includes(m[1])) exportedSymbols.push(m[1]);
    }
    const defMatch = raw.match(/export\s+default\s+(?:async\s+)?(?:function|class)\s+([a-zA-Z0-9_]+)/);
    if (defMatch && !exportedSymbols.includes(defMatch[1])) {
      exportedSymbols.push(defMatch[1]);
    }
  }

  return exportedSymbols;
}

function resolveRelativeImport(fromRelPath: string, importSpec: string, allRepoFilesSet: Set<string>): string | null {
  if (!importSpec.startsWith('.')) return null;
  const fromDir = path.posix.dirname(fromRelPath);
  const rawTarget = path.posix.normalize(path.posix.join(fromDir, importSpec));
  if (allRepoFilesSet.has(rawTarget)) return rawTarget;

  const candidates = [
    `${rawTarget}.ts`,
    `${rawTarget}.tsx`,
    `${rawTarget}.js`,
    `${rawTarget}.css`,
    `${rawTarget}/index.ts`,
    `${rawTarget}/index.tsx`,
  ];
  for (const cand of candidates) {
    if (allRepoFilesSet.has(cand)) return cand;
  }
  return null;
}

function extractInternalImports(raw: string, relPath: string, allRepoFilesSet: Set<string>): string[] {
  const imports: string[] = [];
  const ext = path.extname(relPath).toLowerCase();
  if (!['.ts', '.tsx', '.js', '.mjs', '.css'].includes(ext)) return imports;

  const regex = /(?:from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]|@import\s+['"]([^'"]+)['"])/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(raw)) !== null) {
    const spec = m[1] || m[2] || m[3];
    if (!spec) continue;
    const resolved = resolveRelativeImport(relPath, spec, allRepoFilesSet);
    if (resolved && !imports.includes(resolved)) {
      imports.push(resolved);
    }
  }
  return imports;
}

function extractPreviewSnippet(raw: string): string {
  const lines = raw.split(/\r?\n/);
  const snippetLines = lines.slice(0, 22);
  return snippetLines.join('\n').trimEnd();
}

function walkProjectFiles(): { files: string[]; emptyTopDirs: string[] } {
  const files: string[] = [];
  const emptyTopDirs: string[] = [];

  function walk(absDir: string, relDir: string): void {
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    for (const entry of entries) {
      const entryRel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        if (IGNORED_REL_PREFIXES.some((p) => entryRel === p || entryRel.startsWith(`${p}/`))) {
          continue;
        }
        const childAbs = path.join(absDir, entry.name);
        const beforeCount = files.length;
        walk(childAbs, entryRel);
        if (!relDir && files.length === beforeCount) {
          emptyTopDirs.push(entry.name);
        }
      } else if (entry.isFile()) {
        if (isSecretOrIgnoredFile(entry.name)) continue;
        files.push(entryRel);
      }
    }
  }

  walk(PROJECT_ROOT, '');
  files.sort((a, b) => a.localeCompare(b));
  emptyTopDirs.sort((a, b) => a.localeCompare(b));
  return { files, emptyTopDirs };
}

function buildUniqueNoteNames(repoFiles: string[]): Map<string, { noteFileName: string; noteBasename: string }> {
  const baseCounts = new Map<string, number>();

  function rawBaseForFile(relPath: string): string {
    const base = path.basename(relPath);
    if (base.toLowerCase().endsWith('.md')) {
      return `${base.slice(0, -3)} (Doc)`;
    }
    return base;
  }

  for (const relPath of repoFiles) {
    const b = rawBaseForFile(relPath).toLowerCase();
    baseCounts.set(b, (baseCounts.get(b) ?? 0) + 1);
  }

  const map = new Map<string, { noteFileName: string; noteBasename: string }>();
  for (const relPath of repoFiles) {
    const rawBase = rawBaseForFile(relPath);
    const hasCollision = (baseCounts.get(rawBase.toLowerCase()) ?? 0) > 1;
    let noteBasename = rawBase;
    if (hasCollision) {
      const parent = path.posix.basename(path.posix.dirname(relPath));
      const safeParent = parent && parent !== '.' ? parent : 'raiz';
      noteBasename = `${safeParent} — ${rawBase}`;
    }
    map.set(relPath, {
      noteBasename,
      noteFileName: `${noteBasename}.md`,
    });
  }

  return map;
}

function folderIndexNoteName(vaultFolderRel: string): string {
  const slug = vaultFolderRel.replace(/\//g, ' - ');
  return `Indice — ${slug}`;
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
    canvasPos: { x: 40, y: -160 },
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
    canvasPos: { x: 600, y: -160 },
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
    canvasPos: { x: 600, y: 180 },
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
    canvasPos: { x: 1160, y: -160 },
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
    canvasPos: { x: 1160, y: 180 },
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
  {
    id: 'mod-f8',
    noteName: '08 - Portal MVP, Rotas, Layouts e Temas',
    title: 'Fase 8 — Portal Completo MVP, React Router, Layouts, Temas e Páginas',
    phaseNumber: 8,
    layer: 'interface-mvp',
    canvasColor: '5',
    canvasPos: { x: 40, y: 540 },
    summary:
      'Camada de produto completa com React Router 7, guardas de rota, 3 layouts (Público, App Logado e Foco de Prova), sistema de temas por carreira (`themes.css`), 11 páginas (Landing, Login, Onboarding, Dashboard de Evolução, Editais, Simulados, Materiais, Caderno de Erros, Jornal da Área, Runner e Resultado) e componentes MVP (Tutor, Diagnóstico e Abandono).',
    files: [
      'src/main.tsx',
      'src/index.css',
      'src/styles/themes.css',
      'src/types/mvp.ts',
      'src/routes/router.tsx',
      'src/routes/RouteGuards.tsx',
      'src/layouts/PublicLayout.tsx',
      'src/layouts/AppLayout.tsx',
      'src/layouts/ExamFocusLayout.tsx',
      'src/pages/public/LandingPage.tsx',
      'src/pages/public/LoginPage.tsx',
      'src/pages/onboarding/OnboardingWizardPage.tsx',
      'src/pages/app/AreaJournalPage.tsx',
      'src/pages/app/EditaisPage.tsx',
      'src/pages/app/ErrorNotebookPage.tsx',
      'src/pages/app/EvolutionDashboardPage.tsx',
      'src/pages/app/ExamsListPage.tsx',
      'src/pages/app/MaterialsPage.tsx',
      'src/pages/exam/ExamRunnerPage.tsx',
      'src/pages/exam/ExamResultPage.tsx',
      'src/components/mvp/AbandonExamModal.tsx',
      'src/components/mvp/ErrorDiagnosisBox.tsx',
      'src/components/mvp/TutorChatWidget.tsx',
    ],
    knowledgeLinks: ['Microsserviços e Bounded Contexts'],
  },
  {
    id: 'mod-f9',
    noteName: '09 - Sessao do Aluno, Mocks e Automacoes CI',
    title: 'Fase 9 — Sessão Isolada por Aluno, Bases Mock, Deploy Vercel e GitHub Actions',
    phaseNumber: 9,
    layer: 'operacao-ci',
    canvasColor: '1',
    canvasPos: { x: 600, y: 540 },
    summary:
      'Gerenciamento de sessão do aluno (`StudentSessionContext`) com isolamento de provas orientativas vs reais, catálogos mockados de estudo/jornal/simulados, deploy SPA na Vercel (`vercel.json`), automações agendadas no GitHub Actions e sincronização viva com o Obsidian Brain.',
    files: [
      'src/context/StudentSessionContext.tsx',
      'src/mocks/areas.ts',
      'src/mocks/exams.ts',
      'src/mocks/journal.ts',
      'src/mocks/motivationalQuotes.ts',
      'src/mocks/studyHub.ts',
      '.github/workflows/daily_legislative_pulse.yml',
      '.github/workflows/weekly_exam_scout.yml',
      'scripts/syncObsidianDevBrain.ts',
      'vercel.json',
      'package.json',
      'vite.config.ts',
      'tsconfig.json',
      'index.html',
      'AGENTS.md',
    ],
    knowledgeLinks: [
      'Arquitetura Orientada a Eventos',
      'Idempotência em Sistemas Distribuídos',
    ],
  },
];

function escapeYamlStr(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function buildFolderTreeMarkdown(
  foldersMap: Map<string, ScannedFileInfo[]>,
  emptyTopDirs: string[]
): string {
  const sortedFolders = Array.from(foldersMap.keys()).sort((a, b) => {
    if (a === 'raiz') return -1;
    if (b === 'raiz') return 1;
    return a.localeCompare(b);
  });

  const lines: string[] = [];
  for (const folder of sortedFolders) {
    const items = foldersMap.get(folder) ?? [];
    const loc = items.reduce((acc, f) => acc + f.linesCount, 0);
    const depth = folder === 'raiz' ? 0 : folder.split('/').length - 1;
    const indent = '  '.repeat(depth);
    const idxNote = folderIndexNoteName(folder);
    lines.push(
      `${indent}- 📁 [[${idxNote}|${folder}/]] — **${items.length} arquivos** (${loc} LOC)`
    );
  }

  if (emptyTopDirs.length > 0) {
    lines.push('');
    lines.push(
      `> [!note] Pastas vazias no disco local (não versionadas pelo Git)\n> ${emptyTopDirs.map((d) => `\`${d}/\``).join(', ')} — atualmente vazias; assim que receberem arquivos, aparecerão automaticamente no próximo sync.`
    );
  }

  return lines.join('\n');
}

function runSync(): void {
  if (!VAULT_ROOT || !fs.existsSync(VAULT_ROOT)) {
    return;
  }

  fs.mkdirSync(TARGET_MODULES_DIR, { recursive: true });

  const todayIso = new Date().toISOString().slice(0, 10);
  const nowPtBr = new Date().toLocaleString('pt-BR');

  // 0. Escaneia DINAMICAMENTE todos os arquivos e pastas reais do repositório
  const { files: allRepoFiles, emptyTopDirs } = walkProjectFiles();
  const allRepoFilesSet = new Set(allRepoFiles);
  const noteNameMap = buildUniqueNoteNames(allRepoFiles);

  // Mapa arquivo -> módulo (para link cruzado bidirecional)
  const fileToSubsystem = new Map<string, SubsystemSpec>();
  for (const sub of SUBSYSTEMS) {
    for (const f of sub.files) {
      if (!fileToSubsystem.has(f)) {
        fileToSubsystem.set(f, sub);
      }
    }
  }

  const scannedByRelPath = new Map<string, ScannedFileInfo>();
  const foldersMap = new Map<string, ScannedFileInfo[]>();

  for (const relPath of allRepoFiles) {
    const fullPath = path.join(PROJECT_ROOT, relPath);
    const raw = fs.readFileSync(fullPath, 'utf-8');
    const linesCount = raw.split(/\r?\n/).length;
    const ext = path.extname(relPath).toLowerCase() || '(sem-ext)';
    const dirRel = path.posix.dirname(relPath);
    const vaultFolderRel = mapRepoDirToVaultFolder(dirRel === '.' ? '' : dirRel);
    const { noteFileName, noteBasename } = noteNameMap.get(relPath)!;

    const info: ScannedFileInfo = {
      relPath,
      vaultFolderRel,
      noteFileName,
      noteBasename,
      ext,
      linesCount,
      exportedSymbols: extractExportedSymbols(raw, relPath),
      internalImports: extractInternalImports(raw, relPath, allRepoFilesSet),
      headerSummary: extractHeaderSummary(raw, ext),
      previewLang: inferCodeLang(relPath),
      previewSnippet: extractPreviewSnippet(raw),
    };

    scannedByRelPath.set(relPath, info);
    const bucket = foldersMap.get(vaultFolderRel) ?? [];
    bucket.push(info);
    foldersMap.set(vaultFolderRel, bucket);
  }

  // Garante pastas intermediárias pai também existam no mapa de diretórios (ex: src/pages mesmo se só tiver subpastas)
  const allFolderPaths = new Set<string>(foldersMap.keys());
  for (const folder of Array.from(allFolderPaths)) {
    if (folder === 'raiz') continue;
    const parts = folder.split('/');
    for (let i = 1; i < parts.length; i++) {
      const ancestor = parts.slice(0, i).join('/');
      if (!foldersMap.has(ancestor)) {
        foldersMap.set(ancestor, []);
      }
    }
  }

  const totalRepoFiles = allRepoFiles.length;
  const totalRepoLoc = Array.from(scannedByRelPath.values()).reduce(
    (acc, f) => acc + f.linesCount,
    0
  );
  const totalRepoExports = Array.from(scannedByRelPath.values()).reduce(
    (acc, f) => acc + f.exportedSymbols.length,
    0
  );

  // 1. Espelha TODAS as pastas e arquivos reais do repositório no Obsidian
  const sortedFolders = Array.from(foldersMap.keys()).sort((a, b) => a.localeCompare(b));

  for (const vaultFolderRel of sortedFolders) {
    const absVaultFolder = path.join(TARGET_PROJECT_DIR, ...vaultFolderRel.split('/'));
    fs.mkdirSync(absVaultFolder, { recursive: true });

    const directFiles = (foldersMap.get(vaultFolderRel) ?? []).sort((a, b) =>
      a.relPath.localeCompare(b.relPath)
    );
    const childFolders = sortedFolders.filter((f) => {
      if (f === vaultFolderRel || f === 'raiz') return false;
      const prefix = `${vaultFolderRel}/`;
      return f.startsWith(prefix) && !f.slice(prefix.length).includes('/');
    });

    const folderLoc = directFiles.reduce((acc, f) => acc + f.linesCount, 0);
    const folderExports = directFiles.reduce((acc, f) => acc + f.exportedSymbols.length, 0);
    const idxNoteBase = folderIndexNoteName(vaultFolderRel);
    const folderDesc =
      FOLDER_DESCRIPTIONS[vaultFolderRel] ||
      `Pasta \`${vaultFolderRel}/\` do repositório Project-1Conc espelhada automaticamente para navegação estrutural.`;

    const parentFolder =
      vaultFolderRel.includes('/')
        ? vaultFolderRel.slice(0, vaultFolderRel.lastIndexOf('/'))
        : null;
    const parentLink = parentFolder
      ? `⬆️ Pasta Pai: [[${folderIndexNoteName(parentFolder)}|${parentFolder}/]]`
      : '⬆️ Raiz do Projeto: [[Project-1Conc — Hub de Engenharia]]';

    const childFoldersSection =
      childFolders.length > 0
        ? [
            '## Subpastas',
            '',
            ...childFolders.map((cf) => {
              const count = (foldersMap.get(cf) ?? []).length;
              return `- 📁 [[${folderIndexNoteName(cf)}|${path.posix.basename(cf)}/]] (${count} arquivos diretos)`;
            }),
            '',
          ].join('\n')
        : '';

    const filesTableSection =
      directFiles.length > 0
        ? [
            '## Arquivos desta Pasta',
            '',
            '| Arquivo | Linhas | Exports | Módulo |',
            '| :--- | ---: | ---: | :--- |',
            ...directFiles.map((f) => {
              const sub = fileToSubsystem.get(f.relPath);
              const modLink = sub ? `[[${sub.noteName}\\|Fase ${sub.phaseNumber}]]` : '—';
              return `| [[${f.noteBasename}\\|${path.basename(f.relPath)}]] | ${f.linesCount} | ${f.exportedSymbols.length} | ${modLink} |`;
            }),
            '',
          ].join('\n')
        : '_Esta pasta agrupa apenas subpastas listadas acima._\n';

    const folderSlug = vaultFolderRel.replace(/[^a-zA-Z0-9/_-]/g, '-');
    const folderIndexMd = [
      '---',
      `title: "Pasta ${escapeYamlStr(vaultFolderRel)}/"`,
      `pasta: "${escapeYamlStr(vaultFolderRel)}"`,
      `updated: "${todayIso}"`,
      `arquivos_count: ${directFiles.length}`,
      `subpastas_count: ${childFolders.length}`,
      `linhas_codigo: ${folderLoc}`,
      `funcoes_exportadas: ${folderExports}`,
      'status: ativo',
      'tags:',
      '  - project-1conc',
      '  - indice-pasta',
      `  - pasta/${folderSlug}`,
      '---',
      '',
      `# 📁 ${vaultFolderRel}/`,
      '',
      `⬅️ Hub: [[Project-1Conc — Hub de Engenharia]] | ${parentLink} | 🗃️ Base: [[Estrutura do Codigo — Project-1Conc.base]]`,
      '',
      '## Papel na Arquitetura',
      '',
      folderDesc,
      '',
      childFoldersSection,
      filesTableSection,
    ].join('\n');

    fs.writeFileSync(path.join(absVaultFolder, `${idxNoteBase}.md`), folderIndexMd, 'utf-8');

    // Gera 1 nota detalhada por arquivo real dentro da pasta correspondente
    for (const fileInfo of directFiles) {
      const sub = fileToSubsystem.get(fileInfo.relPath);
      const layer = sub ? sub.layer : inferLayerFromPath(fileInfo.relPath);
      const phaseNum = sub ? sub.phaseNumber : 0;
      const modLink = sub
        ? `[[${sub.noteName}|Fase ${sub.phaseNumber} — ${sub.noteName.slice(5)}]]`
        : '_Mapeado automaticamente pelo scanner estrutural_';

      const exportsBlock =
        fileInfo.exportedSymbols.length > 0
          ? fileInfo.exportedSymbols.map((s) => `- \`${s}\``).join('\n')
          : '- _Nenhum símbolo público exportado (arquivo de entrada, estilo, configuração ou módulo interno)._';

      const importsBlock =
        fileInfo.internalImports.length > 0
          ? fileInfo.internalImports
              .map((depPath) => {
                const dep = scannedByRelPath.get(depPath);
                return dep ? `- [[${dep.noteBasename}|${dep.relPath}]]` : `- \`${depPath}\``;
              })
              .join('\n')
          : '- _Sem dependências internas relativas diretas._';

      const summaryText =
        fileInfo.headerSummary ||
        `Arquivo \`${fileInfo.relPath}\` pertencente à pasta \`${vaultFolderRel}/\` (${fileInfo.linesCount} linhas).`;

      const fileNoteMd = [
        '---',
        `title: "${escapeYamlStr(path.basename(fileInfo.relPath))}"`,
        `arquivo_real: "${escapeYamlStr(fileInfo.relPath)}"`,
        `pasta: "${escapeYamlStr(vaultFolderRel)}"`,
        `camada: "${layer}"`,
        `fase: ${phaseNum}`,
        `extensao: "${escapeYamlStr(fileInfo.ext)}"`,
        `linhas_codigo: ${fileInfo.linesCount}`,
        `funcoes_exportadas: ${fileInfo.exportedSymbols.length}`,
        `dependencias_internas: ${fileInfo.internalImports.length}`,
        `updated: "${todayIso}"`,
        'status: ativo',
        'tags:',
        '  - project-1conc',
        '  - arquivo-codigo',
        `  - camada/${layer}`,
        `  - pasta/${folderSlug}`,
        '---',
        '',
        `# 📄 ${path.basename(fileInfo.relPath)}`,
        '',
        `⬅️ Hub: [[Project-1Conc — Hub de Engenharia]] | 📁 Pasta: [[${idxNoteBase}|${vaultFolderRel}/]]`,
        '',
        `> [!info] Metadados do Arquivo`,
        `> - **Caminho no repositório:** \`${fileInfo.relPath}\``,
        `> - **Módulo de Engenharia:** ${modLink}`,
        `> - **Tamanho:** **${fileInfo.linesCount} linhas** • **${fileInfo.exportedSymbols.length} exports** • **${fileInfo.internalImports.length} imports internos**`,
        '',
        '## Resumo',
        '',
        summaryText,
        '',
        '## Símbolos Exportados / Contratos',
        '',
        exportsBlock,
        '',
        '## Dependências Internas (Graph View)',
        '',
        importsBlock,
        '',
        '## Prévia do Código',
        '',
        `\`\`\`${fileInfo.previewLang}`,
        fileInfo.previewSnippet,
        '```',
        '',
      ].join('\n');

      fs.writeFileSync(path.join(absVaultFolder, fileInfo.noteFileName), fileNoteMd, 'utf-8');
    }
  }

  // 2. Gera/atualiza as notas de cada módulo arquitetural em `Modulos/` (Fases 1 a 9)
  const subsystemStats = new Map<
    string,
    { loc: number; symbolCount: number; scannedFiles: ScannedFileInfo[] }
  >();

  for (const sub of SUBSYSTEMS) {
    const scannedFiles: ScannedFileInfo[] = sub.files
      .map((relPath) => scannedByRelPath.get(relPath))
      .filter((item): item is ScannedFileInfo => Boolean(item));

    const loc = scannedFiles.reduce((acc, f) => acc + f.linesCount, 0);
    const symbolCount = scannedFiles.reduce(
      (acc, f) => acc + f.exportedSymbols.length,
      0
    );

    subsystemStats.set(sub.id, { loc, symbolCount, scannedFiles });

    const filesSection = scannedFiles
      .map((f) => {
        const syms =
          f.exportedSymbols.length > 0
            ? f.exportedSymbols.slice(0, 10).map((s) => `\`${s}\``).join(', ') +
              (f.exportedSymbols.length > 10 ? ` (+${f.exportedSymbols.length - 10})` : '')
            : '*Módulo interno*';
        return `- [[${f.noteBasename}|${f.relPath}]] (**${f.linesCount} linhas**) → Exporta: ${syms}`;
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
      `title: "${escapeYamlStr(sub.title)}"`,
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
      '⬅️ Hub Central do Projeto: [[Project-1Conc — Hub de Engenharia]] | 🗺️ Mapa Visual: [[Mapa Arquitetural — Project-1Conc.canvas]] | 🗃️ Estrutura: [[Estrutura do Codigo — Project-1Conc.base]]',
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

  // 3. Gera a Base (.base) dos Módulos de Engenharia (Fases 1 a 9)
  const modulesBaseYaml = [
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
    '      - interface-mvp',
    '      - ia-multimodal',
    '      - nuvem-rag',
    '      - operacao-ci',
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
    modulesBaseYaml,
    'utf-8'
  );

  // 4. Gera a Base (.base) da Estrutura Completa de Pastas e Arquivos do Código
  const structureBaseYaml = [
    'filters:',
    '  and:',
    '    - \'file.hasTag("project-1conc")\'',
    '    - or:',
    '        - \'file.hasTag("arquivo-codigo")\'',
    '        - \'file.hasTag("indice-pasta")\'',
    '',
    'formulas:',
    '  resumo_tamanho: \'linhas_codigo.toString() + " LOC • " + funcoes_exportadas.toString() + " exports"\'',
    '',
    'properties:',
    '  note.pasta:',
    '    displayName: "Pasta"',
    '  note.arquivo_real:',
    '    displayName: "Caminho no Repo"',
    '  note.camada:',
    '    displayName: "Camada"',
    '  note.extensao:',
    '    displayName: "Extensão"',
    '  note.arquivos_count:',
    '    displayName: "Arquivos"',
    '  note.subpastas_count:',
    '    displayName: "Subpastas"',
    '  note.linhas_codigo:',
    '    displayName: "Linhas (LOC)"',
    '  note.funcoes_exportadas:',
    '    displayName: "Exports"',
    '  note.dependencias_internas:',
    '    displayName: "Imports"',
    '  formula.resumo_tamanho:',
    '    displayName: "Tamanho"',
    '',
    'views:',
    '  - type: table',
    '    name: "Índices de Pastas"',
    '    filters:',
    '      and:',
    '        - \'file.hasTag("indice-pasta")\'',
    '    sort:',
    '      - property: pasta',
    '        direction: ASC',
    '    order:',
    '      - pasta',
    '      - file.name',
    '      - arquivos_count',
    '      - subpastas_count',
    '      - linhas_codigo',
    '      - funcoes_exportadas',
    '    summaries:',
    '      arquivos_count: Sum',
    '      linhas_codigo: Sum',
    '      funcoes_exportadas: Sum',
    '',
    '  - type: table',
    '    name: "Todos os Arquivos"',
    '    filters:',
    '      and:',
    '        - \'file.hasTag("arquivo-codigo")\'',
    '    sort:',
    '      - property: pasta',
    '        direction: ASC',
    '      - property: file.name',
    '        direction: ASC',
    '    order:',
    '      - pasta',
    '      - file.name',
    '      - camada',
    '      - extensao',
    '      - linhas_codigo',
    '      - funcoes_exportadas',
    '      - dependencias_internas',
    '    summaries:',
    '      linhas_codigo: Sum',
    '      funcoes_exportadas: Sum',
    '',
    '  - type: kanban',
    '    name: "Arquivos por Camada"',
    '    filters:',
    '      and:',
    '        - \'file.hasTag("arquivo-codigo")\'',
    '    groupBy:',
    '      property: note.camada',
    '      direction: ASC',
    '    groupOrder:',
    '      - dados',
    '      - motor-matematico',
    '      - interface-telemetria',
    '      - interface-mvp',
    '      - ia-multimodal',
    '      - nuvem-rag',
    '      - operacao-ci',
    '    order:',
    '      - file.name',
    '      - pasta',
    '      - formula.resumo_tamanho',
    '',
  ].join('\n');

  fs.writeFileSync(
    path.join(TARGET_PROJECT_DIR, 'Estrutura do Codigo — Project-1Conc.base'),
    structureBaseYaml,
    'utf-8'
  );

  // 5. Gera o Mapa Visual Interativo de Arquitetura (.canvas — JSON Canvas Spec 1.0)
  const canvasNodes: Array<Record<string, unknown>> = [];
  const canvasEdges: Array<Record<string, unknown>> = [];

  canvasNodes.push({
    id: deterministicHex16('p1conc-group-main'),
    type: 'group',
    x: -560,
    y: -230,
    width: 2240,
    height: 1090,
    label: `Arquitetura de Produção — Project-1Conc (${totalRepoFiles} arquivos • ${totalRepoLoc} LOC • ${totalRepoExports} exports)`,
    color: '5',
  });

  for (const sub of SUBSYSTEMS) {
    const stat = subsystemStats.get(sub.id)!;
    const maxPreview = 8;
    const shownFiles = stat.scannedFiles.slice(0, maxPreview);
    const remaining = stat.scannedFiles.length - shownFiles.length;
    const fileBullets = [
      ...shownFiles.map((f) => `- \`${path.basename(f.relPath)}\` (${f.linesCount}L)`),
      ...(remaining > 0 ? [`- _+ ${remaining} arquivos no módulo..._`] : []),
    ].join('\n');

    canvasNodes.push({
      id: deterministicHex16(sub.id),
      type: 'text',
      x: sub.canvasPos.x,
      y: sub.canvasPos.y,
      width: 460,
      height: 270,
      color: sub.canvasColor,
      text: [
        `### [[${sub.noteName}|Fase ${sub.phaseNumber}: ${sub.noteName.slice(5)}]]`,
        `**Camada:** \`${sub.layer}\` | **${stat.scannedFiles.length} arq** | **${stat.loc} LOC** | **${stat.symbolCount} exports**`,
        '',
        fileBullets,
      ].join('\n'),
    });
  }

  const flowConnections: Array<[string, string, string, string, string]> = [
    ['mod-f1', 'mod-f2', 'right', 'left', 'ExamBlueprint + AttemptTelemetry'],
    ['mod-f1', 'mod-f3', 'right', 'left', 'StorageAdapter'],
    ['mod-f3', 'mod-f2', 'top', 'bottom', 'Tempo t_i + Trocas m_i'],
    ['mod-f2', 'mod-f4', 'right', 'left', 'Plano Autônomo Ω_k'],
    ['mod-f2', 'mod-f5', 'right', 'left', 'Diagnóstico 4 Quadrantes + Ebbinghaus'],
    ['mod-f4', 'mod-f6', 'right', 'left', 'gemini-3.8-flash Multimodal'],
    ['mod-f6', 'mod-f2', 'top', 'top', 'Retroalimenta Lacunas S_k'],
    ['mod-f7', 'mod-f4', 'left', 'right', 'RAG Híbrido pgvector + FTS'],
    ['mod-f3', 'mod-f7', 'right', 'left', 'Sync Idempotente RLS'],
    ['mod-f8', 'mod-f3', 'top', 'bottom', 'Rotas, Layouts & Runner MVP'],
    ['mod-f9', 'mod-f8', 'left', 'right', 'StudentSession + Mocks + Temas'],
    ['mod-f9', 'mod-f7', 'top', 'bottom', 'Perfil Isolado RLS + Workflows CI'],
  ];

  flowConnections.forEach(([fromId, toId, fromSide, toSide, label], idx) => {
    canvasEdges.push({
      id: deterministicHex16(`edge-${idx}-${fromId}-${toId}`),
      fromNode: deterministicHex16(fromId),
      fromSide,
      toNode: deterministicHex16(toId),
      toSide,
      toEnd: 'arrow',
      label,
    });
  });

  fs.writeFileSync(
    path.join(TARGET_PROJECT_DIR, 'Mapa Arquitetural — Project-1Conc.canvas'),
    JSON.stringify({ nodes: canvasNodes, edges: canvasEdges }, null, 2),
    'utf-8'
  );

  // 6. Gera o Hub Central de Engenharia com árvore completa das pastas espelhadas, Mermaid e links
  const allKnowledgeSet = new Set<string>();
  SUBSYSTEMS.forEach((s) => s.knowledgeLinks.forEach((k) => allKnowledgeSet.add(k)));

  const folderTreeMd = buildFolderTreeMarkdown(foldersMap, emptyTopDirs);

  const hubMd = [
    '---',
    'title: "Project-1Conc — Hub de Engenharia e Arquitetura"',
    'created: 2026-12-12',
    `updated: "${todayIso}"`,
    'status: ativo',
    `total_pastas: ${sortedFolders.length}`,
    `total_arquivos: ${totalRepoFiles}`,
    `total_loc: ${totalRepoLoc}`,
    `total_exports: ${totalRepoExports}`,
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
    `> - **Código Monitorado:** \`Project-1Conc\` (**${sortedFolders.length} pastas** • **${totalRepoFiles} arquivos** • **${totalRepoLoc} linhas de código** • **${totalRepoExports} símbolos exportados**)`,
    '> - **Banco em Produção:** Supabase PostgreSQL `1conc-adaptativo` (`sa-east-1`, São Paulo — `pgvector` + FTS Português + RLS)',
    '> - 🗺️ **Mapa Visual Interativo:** [[Mapa Arquitetural — Project-1Conc.canvas]]',
    '> - 🗃️ **Base de Módulos (Fases 1–9):** [[Modulos de Engenharia — Project-1Conc.base]]',
    '> - 📂 **Base da Estrutura Completa de Pastas e Arquivos:** [[Estrutura do Codigo — Project-1Conc.base]]',
    '',
    '## 1. Estrutura Completa de Pastas do Projeto',
    '',
    'Todas as pastas reais do repositório foram espelhadas diretamente neste projeto do Obsidian (`src/`, `scripts/`, `supabase/`, `teste/`, `workflows/` e `raiz/`). Clique em qualquer pasta abaixo ou navegue pelo explorador lateral:',
    '',
    folderTreeMd,
    '',
    '## 2. Topologia de Dados e Decisão Autônoma',
    '',
    '```mermaid',
    'flowchart LR',
    '    F8["Fase 8: Portal MVP, Rotas & Layouts"] --> F3["Fase 3: Prova & Sensor Invisível"]',
    '    F9["Fase 9: Sessão Aluno, Mocks & CI"] --> F8',
    '    F9 --> F7["Fase 7: Supabase RAG Híbrido & RLS"]',
    '    F1["Fase 1: Contratos & Storage"] --> F2["Fase 2: Motor TRI 3PL + Ebbinghaus"]',
    '    F3 -->|"t_i, m_i, brancos"| F2',
    '    F2 -->|"Plano Autônomo Ω_k"| F4["Fase 4: Streaming gemini-3.8-flash"]',
    '    F2 --> F5["Fase 5: Cards SRS Explicáveis"]',
    '    F6["Fase 6: Redação OCR σ_OCR"] -->|"Lacunas -> Telemetria"| F2',
    '    F7 -->|"Top-3 Artigos Lei"| F4',
    '    F3 <-->|"client_sync_key RLS"| F7',
    '```',
    '',
    '## 3. Visão Viva dos Sub-Sistemas (Obsidian Base)',
    '',
    '![[Modulos de Engenharia — Project-1Conc.base]]',
    '',
    '## 4. Módulos de Engenharia do Sistema (Fases 1 a 9)',
    '',
    ...SUBSYSTEMS.map((s) => {
      const st = subsystemStats.get(s.id)!;
      return `- [[${s.noteName}|${s.title}]] — **${st.scannedFiles.length} arquivos • ${st.loc} LOC** (${st.symbolCount} exports)`;
    }),
    '',
    '## 5. Ligações Teóricas com `02-conhecimento` (Graph View)',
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
    `[Obsidian Dev Sync] Sucesso! Vault atualizado em "${TARGET_PROJECT_DIR}" (${sortedFolders.length} pastas, ${totalRepoFiles} arquivos, ${totalRepoLoc} LOC, ${SUBSYSTEMS.length} subsistemas).`
  );
}

runSync();
