/** Endereço da aula de um tópico. */
export function lessonLink(topic: { subjectId: string; topic: string }): string {
  return `/estudos/aula?${new URLSearchParams({ disciplina: topic.subjectId, topico: topic.topic })}`;
}

/** Endereço do livro de uma disciplina. */
export function bookLink(subjectId: string): string {
  return `/materiais?${new URLSearchParams({ livro: subjectId })}`;
}
