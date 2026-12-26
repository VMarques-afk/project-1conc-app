import { useNavigate } from 'react-router-dom';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { EssayStudioView } from '../../components/EssayStudioView.tsx';

/** Rota /redacao — a correção acontece no servidor e alimenta o motor adaptativo. */
export function EssayStudioPage() {
  const { student } = useStudentSession();
  const navigate = useNavigate();

  return (
    <EssayStudioView
      key={student.area}
      board={student.board}
      subjects={student.areaSubjects.filter((s) => !s.id.endsWith('-portugues'))}
      onBackHome={() => navigate('/provas')}
    />
  );
}
