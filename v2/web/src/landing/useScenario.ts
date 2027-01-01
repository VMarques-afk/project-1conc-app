import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_SCENARIO, findScenario } from './scenarios.ts';

const KEY = '1conc:concurso';

// O navegador pode bloquear o armazenamento (modo privado); a página funciona sem ele.
function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function save(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Sem armazenamento, a escolha vale só nesta visita.
  }
}

/** O concurso do link direto ou, se não houver, o da última visita. */
export function useScenario() {
  const [params, setParams] = useSearchParams();
  const linked = findScenario(params.get('concurso'));
  const [scenario, setScenario] = useState(
    () => linked ?? findScenario(read()) ?? DEFAULT_SCENARIO
  );

  useEffect(() => {
    if (!linked) return;
    save(linked.id);
    setScenario(linked);
  }, [linked]);

  const choose = useCallback(
    (id: string) => {
      const next = findScenario(id);
      if (!next) return;
      save(id);
      // Antes do endereço, para a resposta ao toque ser imediata.
      setScenario(next);
      setParams({ concurso: id }, { replace: true, preventScrollReset: true });
    },
    [setParams]
  );

  return { scenario, choose };
}

/** Área escolhida na landing page, para sugerir no cadastro. */
export const suggestedArea = () => findScenario(read())?.area ?? null;
