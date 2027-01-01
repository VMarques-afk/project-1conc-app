/** Endereço da aula de um tópico. */
export function lessonLink(topic: { subjectId: string; topic: string }, level?: number): string {
  const params = new URLSearchParams({ disciplina: topic.subjectId, topico: topic.topic });
  if (level) params.set('nivel', String(level));
  return `/estudos/aula?${params}`;
}

/** Endereço do teste de nivelamento de uma disciplina. */
export function placementLink(subjectId: string): string {
  return `/estudos/nivelamento?${new URLSearchParams({ disciplina: subjectId })}`;
}

/** Endereço do livro de uma disciplina. */
export function bookLink(subjectId: string): string {
  return `/materiais?${new URLSearchParams({ livro: subjectId })}`;
}
