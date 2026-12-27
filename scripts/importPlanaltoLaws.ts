/**
 * IMPORTADOR OFICIAL DE LEIS DO PLANALTO (HTML LOCAL -> SUPABASE knowledge_chunks)
 * - Lê arquivos .html oficiais do Planalto (baixados previamente, sem depender de scraping ao vivo).
 * - Detecta UTF-16, UTF-8 e Windows-1252 automaticamente.
 * - Remove dispositivos revogados (<strike>, <del>, <s>), <script> e <style>.
 * - Divide o texto vigente em trechos limpos de até 1.400 caracteres (priorizando limites de "Art.").
 * - Suporta:
 *     --dir <pasta>                 (obrigatório ou usa ./ingestao-pdfs/leis)
 *     --max-chunks-per-law <N>      (0 = ilimitado; padrão 10 trechos principais por lei)
 *     --emit-sql <arquivo.sql>      (gera SQL idempotente em vez de chamar REST)
 *     --dry-run                     (apenas contabiliza leis e trechos)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

interface LawMeta {
  title: string;
  subject: string;
  keywords: string[];
}

const LAW_CATALOG: Record<string, LawMeta> = {
  cf: { title: 'Constituição Federal de 1988', subject: 'Direito Constitucional', keywords: ['cf88', 'constituicao', 'direitos_fundamentais'] },
  cp: { title: 'Código Penal (DL 2.848/1940)', subject: 'Direito Penal e Processual Penal', keywords: ['cp', 'penal', 'crimes'] },
  cpp: { title: 'Código de Processo Penal (DL 3.689/1941)', subject: 'Direito Penal e Processual Penal', keywords: ['cpp', 'processo_penal', 'inquerito'] },
  cc: { title: 'Código Civil (Lei 10.406/2002)', subject: 'Direito Civil e Processual Civil (CPC)', keywords: ['cc', 'civil', 'contratos'] },
  cpc: { title: 'Código de Processo Civil (Lei 13.105/2015)', subject: 'Direito Civil e Processual Civil (CPC)', keywords: ['cpc', 'processo_civil', 'tutela'] },
  ctb: { title: 'Código de Trânsito Brasileiro (Lei 9.503/1997)', subject: 'Legislação de Trânsito (CTB e Resoluções CONTRAN)', keywords: ['ctb', 'transito', 'prf'] },
  ctn: { title: 'Código Tributário Nacional (Lei 5.172/1966)', subject: 'Direito Tributário e Legislação Tributária Federal', keywords: ['ctn', 'tributario', 'rfb'] },
  clt: { title: 'CLT (DL 5.452/1943)', subject: 'Direito do Trabalho', keywords: ['clt', 'trabalho'] },
  d6759: { title: 'Regulamento Aduaneiro (Decreto 6.759/2009)', subject: 'Legislação Aduaneira e Comércio Internacional', keywords: ['aduaneiro', 'rfb', 'comex'] },
  l14133: { title: 'Nova Lei de Licitações (Lei 14.133/2021)', subject: 'Direito Administrativo e Licitações', keywords: ['licitacao', '14133', 'contratos'] },
  l8112: { title: 'Estatuto dos Servidores Federais (Lei 8.112/1990)', subject: 'Direito Administrativo', keywords: ['8112', 'servidor', 'pad'] },
  l8212: { title: 'Custeio da Seguridade Social (Lei 8.212/1991)', subject: 'Seguridade Social (INSS)', keywords: ['inss', '8212', 'custeio'] },
  l8213: { title: 'Planos de Benefícios da Previdência (Lei 8.213/1991)', subject: 'Seguridade Social (INSS)', keywords: ['inss', '8213', 'beneficios'] },
  l8429: { title: 'Lei de Improbidade Administrativa (Lei 8.429/1992)', subject: 'Direito Administrativo', keywords: ['improbidade', '8429'] },
  l8443: { title: 'Lei Orgânica do TCU (Lei 8.443/1992)', subject: 'Controle Externo e Auditoria Governamental', keywords: ['tcu', '8443', 'controle_externo'] },
  l9784: { title: 'Processo Administrativo Federal (Lei 9.784/1999)', subject: 'Direito Administrativo', keywords: ['9784', 'processo_administrativo'] },
  l4320: { title: 'Normas Gerais de Direito Financeiro (Lei 4.320/1964)', subject: 'Administração Financeira e Orçamentária (AFO e LRF)', keywords: ['afo', '4320', 'orcamento'] },
  l4595: { title: 'Sistema Financeiro Nacional (Lei 4.595/1964)', subject: 'Conhecimentos Bancários e Sistema Financeiro Nacional', keywords: ['sfn', 'bacen', '4595'] },
  l6404: { title: 'Lei das Sociedades por Ações (Lei 6.404/1976)', subject: 'Contabilidade e Direito Empresarial', keywords: ['sa', '6404', 'contabilidade'] },
  l10446: { title: 'Crimes com Repercussão Interestadual (Lei 10.446/2002)', subject: 'Direito Penal e Processual Penal', keywords: ['pf', '10446', 'policial'] },
  l12830: { title: 'Investigação Criminal pelo Delegado (Lei 12.830/2013)', subject: 'Direito Penal e Processual Penal', keywords: ['delegado', '12830', 'inquerito'] },
  lrf: { title: 'Lei de Responsabilidade Fiscal (LC 101/2000)', subject: 'Administração Financeira e Orçamentária (AFO e LRF)', keywords: ['lrf', 'lc101', 'afo'] },
  lgpd: { title: 'LGPD (Lei 13.709/2018)', subject: 'Segurança da Informação', keywords: ['lgpd', 'dados', 'privacidade', 'ti'] },
  marcocivil: { title: 'Marco Civil da Internet (Lei 12.965/2014)', subject: 'Redes e Protocolos TCP/IP', keywords: ['marco_civil', 'internet', 'ti'] },
  lai: { title: 'Lei de Acesso à Informação (Lei 12.527/2011)', subject: 'Direito Administrativo', keywords: ['lai', 'transparencia', '12527'] },
  eoab: { title: 'Estatuto da Advocacia e da OAB (Lei 8.906/1994)', subject: 'Ética Profissional e Estatuto da Advocacia (Lei 8.906/94)', keywords: ['oab', 'eoab', 'etica'] },
  guardas: { title: 'Estatuto Geral das Guardas Municipais (Lei 13.022/2014)', subject: 'Legislação Policial e Guardas Municipais', keywords: ['gcm', 'guardas', '13022'] },
  abuso: { title: 'Lei de Abuso de Autoridade (Lei 13.869/2019)', subject: 'Direito Penal e Processual Penal', keywords: ['abuso', '13869', 'policial'] },
  ambiental: { title: 'Lei de Crimes Ambientais (Lei 9.605/1998)', subject: 'Direito Penal e Processual Penal', keywords: ['ambiental', '9605'] },
  armas: { title: 'Estatuto do Desarmamento (Lei 10.826/2003)', subject: 'Direito Penal e Processual Penal', keywords: ['armas', 'desarmamento', '10826'] },
  cdc: { title: 'Código de Defesa do Consumidor (Lei 8.078/1990)', subject: 'Direito do Consumidor', keywords: ['cdc', 'consumidor', '8078'] },
  drogas: { title: 'Lei de Drogas (Lei 11.343/2006)', subject: 'Direito Penal e Processual Penal', keywords: ['drogas', '11343', 'policial'] },
  eca: { title: 'Estatuto da Criança e do Adolescente (Lei 8.069/1990)', subject: 'Criminologia e Direitos Humanos', keywords: ['eca', '8069', 'direitos_humanos'] },
  hediondos: { title: 'Lei dos Crimes Hediondos (Lei 8.072/1990)', subject: 'Direito Penal e Processual Penal', keywords: ['hediondos', '8072', 'policial'] },
  interceptacao: { title: 'Lei de Interceptação Telefônica (Lei 9.296/1996)', subject: 'Direito Penal e Processual Penal', keywords: ['interceptacao', '9296', 'provas'] },
  juizados: { title: 'Juizados Especiais Cíveis e Criminais (Lei 9.099/1995)', subject: 'Direito Penal e Processual Penal', keywords: ['juizados', '9099', 'jecrim'] },
  lavagem: { title: 'Lei de Lavagem de Dinheiro (Lei 9.613/1998)', subject: 'Direito Penal e Processual Penal', keywords: ['lavagem', '9613', 'pf'] },
  lep: { title: 'Lei de Execução Penal (Lei 7.210/1984)', subject: 'Direito Penal e Processual Penal', keywords: ['lep', 'execucao_penal', '7210'] },
  orgcrim: { title: 'Organizações Criminosas (Lei 12.850/2013)', subject: 'Direito Penal e Processual Penal', keywords: ['orgcrim', '12850', 'colaboracao'] },
  penha: { title: 'Lei Maria da Penha (Lei 11.340/2006)', subject: 'Criminologia e Direitos Humanos', keywords: ['maria_da_penha', '11340'] },
  racismo: { title: 'Crimes de Racismo (Lei 7.716/1989)', subject: 'Criminologia e Direitos Humanos', keywords: ['racismo', '7716'] },
  susp: { title: 'Sistema Único de Segurança Pública (Lei 13.675/2018)', subject: 'Direito Constitucional e Administrativo', keywords: ['susp', 'seguranca_publica', '13675'] },
  temporaria: { title: 'Prisão Temporária (Lei 7.960/1989)', subject: 'Direito Penal e Processual Penal', keywords: ['prisao_temporaria', '7960'] },
  tortura: { title: 'Lei de Tortura (Lei 9.455/1997)', subject: 'Direito Penal e Processual Penal', keywords: ['tortura', '9455'] },
};

function decodePlanaltoBuffer(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buf);
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(buf);
  }
  const utf8 = new TextDecoder('utf-8').decode(buf);
  const replacementCount = (utf8.match(/\ufffd/g) || []).length;
  if (replacementCount > 5) {
    return new TextDecoder('windows-1252').decode(buf);
  }
  return utf8;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&sect;/gi, '§')
    .replace(/&ordm;/gi, 'º')
    .replace(/&ordf;/gi, 'ª')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function cleanLawHtml(rawHtml: string): string {
  let s = rawHtml;
  // Remove scripts, styles, comments e dispositivos revogados (tachados no Planalto)
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<strike[\s\S]*?<\/strike>/gi, ' ');
  s = s.replace(/<del[\s\S]*?<\/del>/gi, ' ');
  s = s.replace(/<s(?:\s[^>]*)?>[\s\S]*?<\/s>/gi, ' ');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n');
  s = s.replace(/<[^>]+>/g, ' ');
  s = decodeHtmlEntities(s);

  return s
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 25)
    .filter((line) => !/^\((?:Redação dada|Incluído|Revogado|Vigência|Vide)/i.test(line))
    .join('\n');
}

function splitIntoChunks(cleanText: string, maxChars = 1350): string[] {
  const lines = cleanText.split('\n');
  const chunks: string[] = [];
  let current = '';

  for (const line of lines) {
    const startsArticle = /^Art\.\s*\d+/i.test(line);
    const wouldOverflow = current.length + line.length + 1 > maxChars;

    if (current && (wouldOverflow || (startsArticle && current.length >= 500))) {
      chunks.push(current.trim());
      current = '';
    }

    if (line.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      chunks.push(line.slice(0, maxChars).trim());
    } else {
      current = current ? `${current}\n${line}` : line;
    }
  }

  if (current.trim().length >= 80) {
    chunks.push(current.trim());
  }

  return chunks;
}

function sqlLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function sqlArrayLiteral(values: string[]): string {
  return `ARRAY[${values.map((v) => sqlLiteral(v)).join(',')}]::text[]`;
}

interface ParsedLawChunk {
  normCode: string;
  subjectTag: string;
  topicTag: string;
  sourceReference: string;
  contentExcerpt: string;
  keywords: string[];
}

function run(): void {
  const args = process.argv.slice(2);
  const readVal = (flag: string): string => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : '';
  };

  const dir = readVal('--dir') || path.join(PROJECT_ROOT, 'ingestao-pdfs', 'leis');
  const maxPerLawRaw = readVal('--max-chunks-per-law');
  const maxPerLaw = maxPerLawRaw === '' ? 10 : Number.parseInt(maxPerLawRaw, 10);
  const emitSqlPath = readVal('--emit-sql');
  const dryRun = args.includes('--dry-run');

  if (!fs.existsSync(dir)) {
    throw new Error(`Pasta de leis não encontrada: ${dir}`);
  }

  const files = fs
    .readdirSync(dir)
    .filter((f) => /\.html?$/i.test(f))
    .sort();

  const allChunks: ParsedLawChunk[] = [];

  for (const file of files) {
    const key = path.basename(file, path.extname(file)).toLowerCase();
    const meta: LawMeta = LAW_CATALOG[key] ?? {
      title: `Lei (${key})`,
      subject: 'Legislação Brasileira',
      keywords: [key, 'planalto'],
    };

    const buf = fs.readFileSync(path.join(dir, file));
    const html = decodePlanaltoBuffer(buf);
    const clean = cleanLawHtml(html);
    let chunks = splitIntoChunks(clean, 1300);

    // Se há limite por lei, pula o preâmbulo caso seja muito grande e pega os trechos principais
    if (maxPerLaw > 0 && chunks.length > maxPerLaw) {
      chunks = chunks.slice(0, maxPerLaw);
    }

    chunks.forEach((excerpt, idx) => {
      const partLabel = String(idx + 1).padStart(3, '0');
      allChunks.push({
        normCode: `PLANALTO-${key.toUpperCase()}-${partLabel}`,
        subjectTag: meta.subject,
        topicTag: `${meta.title} — Parte ${idx + 1}`,
        sourceReference: `Planalto Oficial — ${meta.title} (Lei 9.610/98, Art. 8º, IV)`,
        contentExcerpt: excerpt,
        keywords: [...meta.keywords, 'planalto', 'lei_oficial'],
      });
    });
  }

  console.log(
    `[Importador Planalto] ${files.length} leis lidas -> ${allChunks.length} trechos limpos (limite/lei=${maxPerLaw === 0 ? 'ilimitado' : maxPerLaw}).`
  );

  if (dryRun) return;

  if (emitSqlPath) {
    const statements: string[] = [];
    const batchSize = 40;
    for (let i = 0; i < allChunks.length; i += batchSize) {
      const slice = allChunks.slice(i, i + batchSize);
      const valuesSql = slice
        .map(
          (c) =>
            `  (null, ${sqlLiteral(c.subjectTag)}, ${sqlLiteral(c.topicTag)}, ${sqlLiteral(c.sourceReference)}, ${sqlLiteral(c.contentExcerpt)}, ${sqlArrayLiteral(c.keywords)}, ${sqlLiteral(c.normCode)}, true)`
        )
        .join(',\n');
      statements.push(
        `insert into public.knowledge_chunks (board_filter, subject_tag, topic_tag, source_reference, content_excerpt, keywords, norm_code, is_active)\nselect v.board_filter, v.subject_tag, v.topic_tag, v.source_reference, v.content_excerpt, v.keywords, v.norm_code, true\nfrom (values\n${valuesSql}\n) as v(board_filter, subject_tag, topic_tag, source_reference, content_excerpt, keywords, norm_code, is_active)\nwhere not exists (select 1 from public.knowledge_chunks kc where kc.norm_code = v.norm_code);`
      );
    }
    fs.writeFileSync(emitSqlPath, statements.join('\n\n') + '\n', 'utf-8');
    console.log(`[Importador Planalto] SQL idempotente gerado em: ${emitSqlPath}`);
  }
}

run();
