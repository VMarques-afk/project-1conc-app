import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../services/api.ts';

const FLUSH_SECONDS = 30;
// Com o computador suspenso o relógio salta; esse intervalo não conta como estudo.
const MAX_GAP_SECONDS = 90;

/** Cronômetro por disciplina. Envia aos poucos, para nada se perder ao fechar a página. */
export function useStudyTimer(onAdd: (subjectId: string, seconds: number) => void) {
  const [runningId, setRunningId] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const pending = useRef(0);
  const onAddRef = useRef(onAdd);
  onAddRef.current = onAdd;

  useEffect(() => {
    if (!runningId) return;
    let last = Date.now();

    const flush = () => {
      const seconds = Math.floor(pending.current);
      if (seconds < 1) return;
      pending.current -= seconds;
      api.addStudyTime(runningId, seconds).then(
        () => setError(false),
        () => {
          pending.current += seconds; // vai junto no próximo envio
          setError(true);
        }
      );
    };

    const timer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = (now - last) / 1000;
      last = now;
      if (elapsed > MAX_GAP_SECONDS) return;
      pending.current += elapsed;
      onAddRef.current(runningId, elapsed);
      if (pending.current >= FLUSH_SECONDS) flush();
    }, 1000);

    return () => {
      window.clearInterval(timer);
      flush();
      pending.current = 0;
    };
  }, [runningId]);

  const toggle = useCallback(
    (subjectId: string) => setRunningId((current) => (current === subjectId ? null : subjectId)),
    []
  );

  return { runningId, toggle, error };
}
