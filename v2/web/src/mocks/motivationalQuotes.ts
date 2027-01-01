export interface MotivationalQuote {
  id: string;
  text: string;
  author: string;
  context: string;
}

export const MOTIVATIONAL_QUOTES: MotivationalQuote[] = [
  {
    id: 'q1',
    text: 'Aprovação não nasce de um domingo heróico de 14 horas, mas da disciplina silenciosa de aparecer todos os dias, mesmo nos dias comuns.',
    author: 'Método 1Conc',
    context: 'Constância > Intensidade esporádica',
  },
  {
    id: 'q2',
    text: 'Cada erro diagnosticado hoje com calma é um ponto que você não entrega para a banca no dia da prova.',
    author: 'Caderno de Lacunas',
    context: 'Revisão deliberada',
  },
  {
    id: 'q3',
    text: 'Menos abas abertas, menos ruído de notícias que não caem no seu edital. Clareza mental também é nota na prova objetiva.',
    author: 'Ambiente Blindado',
    context: 'Foco profundo',
  },
  {
    id: 'q4',
    text: 'Quando o ritmo parece lento, olhe para o acumulado de 90 dias. A curva da constância quase nunca faz barulho antes de virar aprovação.',
    author: 'Painel de Evolução',
    context: 'Juros compostos do estudo',
  },
];
