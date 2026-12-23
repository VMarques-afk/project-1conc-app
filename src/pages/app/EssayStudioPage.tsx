import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { resolveBlueprintById } from '../../data/presets.ts';
import { StorageAdapter } from '../../storage/storageAdapter.ts';
import { EssayStudioView } from '../../components/EssayStudioView.tsx';

/**
 * Rota /redacao — Integra o Estúdio Discursivo (Computador + Foto Manuscrita)
 * ao AppLayout do aluno autenticado, usando o Gateway Seguro do Supabase.
 */
export function EssayStudioPage() {
  const { student } = useStudentSession();
  const navigate = useNavigate();

  const blueprint = useMemo(() => {
    if (student.area === 'policial') {
      return resolveBlueprintById('pf-agente-2026');
    }
    return {
      id: `essay-${student.area}-${student.board.toLowerCase()}`,
      title: `${student.targetConcurso}`,
      board: student.board,
      questionFormat:
        student.board === 'CEBRASPE'
          ? ('true_false_penalty' as const)
          : ('multiple_choice_5' as const),
      penaltyFactor: student.board === 'CEBRASPE' ? 1.0 : 0,
      scoringScale: { min: 0, max: 100, passingScore: 60 },
      hasEssay: true,
      essayRubric: [
        'Apresentação, estruturação em parágrafos e respeito às margens',
        `Pertinência técnica ao tema proposto no padrão ${student.board}`,
        'Domínio da modalidade escrita formal da Língua Portuguesa',
      ],
      subjects: (student.selectedSubjects.length > 0
        ? student.selectedSubjects
        : ['Língua Portuguesa', 'Conhecimentos Específicos']
      ).map((name, idx, arr) => ({
        id: `subj-${idx + 1}`,
        name,
        weightPercent: Number((100 / arr.length).toFixed(2)),
        syllabusTopics: [name],
      })),
    };
  }, [student.area, student.board, student.selectedSubjects, student.targetConcurso]);

  const localFallbackKey = useMemo(() => {
    try {
      return localStorage.getItem('1conc_gemini_api_key_v1') || '';
    } catch {
      return '';
    }
  }, []);

  return (
    <EssayStudioView
      apiKey={localFallbackKey}
      blueprint={blueprint}
      onRequestApiKeySetup={() => navigate('/provas')}
      onRecordEssayTelemetry={(items) => {
        StorageAdapter.recordAttempts(items);
      }}
      onBackHome={() => navigate('/provas')}
    />
  );
}
