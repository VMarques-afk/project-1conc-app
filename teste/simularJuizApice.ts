import type { QuestionItem } from '../src/types/telemetry.ts';
import { evaluateQuestionApexFidelity } from '../src/engine/examApexEvaluator.ts';
import { KnowledgeRepository } from '../src/services/knowledgeRepository.ts';

async function runApexSimulation(): Promise<void> {
  console.log('=========================================================================');
  console.log('TESTE AO VIVO FASE 9.4 — JUIZ MATEMATICO DE APICE DE PROVA + SUPABASE');
  console.log('=========================================================================\n');

  // 1. Consulta ao vivo a Seção 1 (DNA Estatístico Cebraspe) e Seção 2 (Prova Real PF 2021) no Supabase
  const [cebraspeDna, slotContext] = await Promise.all([
    KnowledgeRepository.fetchBoardStatisticalDna('Cebraspe'),
    KnowledgeRepository.fetchContextForSlot({
      blueprintId: 'pf-agente-2026',
      board: 'Cebraspe',
      subjectName: 'Direito Penal e Processual Penal',
      topic: 'Inquérito Policial e Provas no Processo Penal',
      keywords: ['Cadeia de Custódia'],
    }),
  ]);

  console.log('[1] DNA Real da Banca Recuperado da Secao 1 (Supabase):');
  console.log(
    `    Banca: ${cebraspeDna?.boardDisplayName} | Media Real: ${cebraspeDna?.avgStatementWords} ± ${cebraspeDna?.stdStatementWords} palavras\n`
  );

  console.log('[2] Espelho Few-Shot de Prova Passada Recuperado da Secao 2 (Supabase):');
  for (const ex of slotContext?.realExamExamples || []) {
    console.log(
      `    (${ex.organ} ${ex.examYear}, Gab: ${ex.correctOptionIds.join(',')}, ${ex.wordCount} pal.): "${ex.statement}"`
    );
  }
  console.log('');

  // 2. Compara uma Questão Genérica/Amadora de IA vs. uma Questão Lapidada no Padrão Ápice Cebraspe PF
  const amateurAiQuestion: QuestionItem = {
    id: 'q-amadora',
    blueprintId: 'pf-agente-2026',
    subjectId: 'pf-direito-penal-proc',
    topic: 'Inquérito Policial e Provas no Processo Penal',
    keywords: ['Inquérito'],
    level: 'intermediario',
    statement:
      'Como sabemos, sobre o inquérito policial, qual das alternativas está correta a respeito da prisão preventiva decretada de ofício?',
    wordCount: 24,
    options: [
      { id: 'C', text: 'Certo' },
      { id: 'E', text: 'Errado' },
    ],
    correctOptionIds: ['E'],
    feedback: {
      successReinforcement: 'Está errado pela lei.',
      distractorExplanations: {},
      trapExplanation: 'Cuidado.',
    },
    difficultyB: 0.1,
    discriminationA: 1.0,
  };

  const apexCraftedQuestion: QuestionItem = {
    id: 'q-apice-pf',
    blueprintId: 'pf-agente-2026',
    subjectId: 'pf-direito-penal-proc',
    topic: 'Inquérito Policial e Provas no Processo Penal',
    keywords: ['Prisão Preventiva', 'Art. 311 CPP', 'Pacote Anticrime'],
    level: 'avancado',
    statement:
      'No curso do inquérito policial conduzido pela Polícia Federal, é vedado ao magistrado decretar a prisão preventiva de ofício, exigindo-se representação da autoridade policial ou requerimento do Ministério Público.',
    wordCount: 33,
    options: [
      { id: 'C', text: 'Certo' },
      { id: 'E', text: 'Errado' },
    ],
    correctOptionIds: ['C'],
    feedback: {
      successReinforcement:
        'De acordo com a redação dada pela Lei nº 13.964/2019 ao art. 311 do CPP, suprimiu-se a decretação ex officio da prisão preventiva em qualquer fase da persecução penal.',
      distractorExplanations: {
        E: 'Incorreto, pois após o Pacote Anticrime o juiz não pode atuar de ofício nem na fase investigatória nem na fase processual.',
      },
      trapExplanation:
        'O Cebraspe frequentemente afirma que o juiz ainda poderia decretar preventiva de ofício durante a ação penal, o que foi revogado em 2019.',
    },
    difficultyB: 0.65,
    discriminationA: 1.4,
  };

  const evalAmateur = evaluateQuestionApexFidelity(
    amateurAiQuestion,
    'true_false_penalty',
    cebraspeDna
  );
  const evalApex = evaluateQuestionApexFidelity(
    apexCraftedQuestion,
    'true_false_penalty',
    cebraspeDna
  );

  console.log('[3] VEREDITO DO JUIZ MATEMATICO DE APICE (0 a 100 | Selo Apice >= 88):');
  console.log(
    `  * Questao IA Amadora -> Nota Phi = ${evalAmateur.fidelityApexScore}/100 | Golden Apex: ${evalAmateur.isGoldenApex}`
  );
  console.log(`    Criticas: ${evalAmateur.critiqueNotes.join(' | ')}\n`);

  console.log(
    `  * Questao Padrao PF  -> Nota Phi = ${evalApex.fidelityApexScore}/100 | Golden Apex: ${evalApex.isGoldenApex}`
  );
  console.log(`    Analise:  ${evalApex.critiqueNotes.join(' | ')}`);
}

await runApexSimulation();
