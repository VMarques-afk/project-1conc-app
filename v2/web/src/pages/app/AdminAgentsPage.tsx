import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useApi } from '../../hooks.ts';
import { api, errorMessage, formatDateTime } from '../../services/api.ts';
import type { AgentForecast, BrainOverview, ExamAgent, PlanStock, SpendRow } from '../../types/school.ts';

const card = 'rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6';
const small =
  'rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-50';

const PURPOSE: Record<string, string> = {
  questoes: 'Questões (estoque)',
  confirmacao: 'Motor de confirmação',
  provas: 'Questões (aluno esperando)',
  aulas: 'Aulas (aluno esperando)',
  aulas_estoque: 'Aulas (adiantadas)',
  cards: 'Cards de estudo',
  provas_antigas: 'Leitura de provas antigas',
  acervo: 'Vetores do acervo',
  busca: 'Busca no acervo',
  leis: 'Leis novas',
  editais: 'Busca de editais',
  redacao: 'Redações',
  tutor: 'Tutor',
};

const FORMAT: Record<string, string> = {
  true_false_penalty: 'Certo ou errado',
  multiple_choice_4: '4 alternativas',
  multiple_choice_5: '5 alternativas',
};

/** Rota /admin/agentes. Quem protege os dados é a API; esconder a tela é só conveniência. */
export function AdminAgentsPage() {
  const { student } = useStudentSession();
  return student.isAdmin ? <Brain /> : <Navigate to="/evolucao" replace />;
}

function Brain() {
  const { data, error, reload } = useApi(api.adminAgents);
  if (error) return <ApiErrorNotice message={error} onRetry={() => void reload()} />;
  if (!data)
    return (
      <p className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--ink-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Consultando o Cérebro…
      </p>
    );

  const active = data.agents.filter((a) => a.status !== 'aposentado');
  const retired = data.agents.length - active.length;

  return (
    <div className="animate-fade-slide space-y-8">
      <header>
        <h1 className="font-editorial text-3xl text-[var(--ink-primary)]">Cérebro e agentes</h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--ink-secondary)]">
          O Cérebro define as prioridades pelos alunos e editais. O Gerente cria um agente para cada
          concurso, divide a verba e pausa quem produz mal. Cada agente só elabora para o próprio
          concurso.
        </p>
      </header>

      {data.unassigned.length > 0 && (
        <div role="alert" className="rounded-2xl bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <p className="font-semibold">Concursos sem agente</p>
          <p className="mt-1">
            O edital não tem disciplina que o sistema reconheça:{' '}
            {data.unassigned.map((c) => c.organ).join(', ')}.
          </p>
        </div>
      )}

      <Stock stock={data.stock} agents={active} />

      <Confirmation confirmation={data.confirmation} />

      <Spending spending={data.spending} />

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[var(--ink-primary)]">
          Agentes ({active.length}){retired > 0 && `, ${retired} aposentados`}
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          {active.map((agent) => (
            <AgentCard key={agent.id} agent={agent} onDone={() => void reload()} />
          ))}
        </div>
      </section>

      <Students students={data.students} />
    </div>
  );
}

function Stock({ stock, agents }: { stock: PlanStock; agents: ExamAgent[] }) {
  const rows = agents
    .flatMap((a) => (a.stock ? [{ id: a.id, organ: a.organ, stock: a.stock }] : []))
    .sort((a, b) => b.stock.percent - a.stock.percent);
  const count = (value: number, goal: number) =>
    `${value.toLocaleString('pt-BR')} de ${goal.toLocaleString('pt-BR')}`;

  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-[var(--ink-primary)]">
        Alunos virtuais: {stock.percent}% do material pronto
      </h2>
      <p className="mt-1 max-w-3xl text-sm text-[var(--ink-secondary)]">
        Um por concurso, seguindo o plano de estudos na frente dos alunos reais. O que falta é criado
        uma vez e fica guardado para todos. Hoje são cerca de {stock.hours.toLocaleString('pt-BR')}{' '}
        horas de conteúdo.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm tabular-nums">
          <thead className="text-xs text-[var(--ink-secondary)]">
            <tr>
              <th className="py-2 pr-4 font-semibold">Concurso</th>
              <th className="py-2 pr-4 text-right font-semibold">Pronto</th>
              <th className="py-2 pr-4 text-right font-semibold">Capítulos</th>
              <th className="py-2 pr-4 text-right font-semibold">Questões</th>
              <th className="py-2 text-right font-semibold">Cards</th>
            </tr>
          </thead>
          <tbody>
            {[{ id: 'total', organ: 'Todos, sem repetir assuntos', stock }, ...rows].map((r) => (
              <tr key={r.id} className="border-t border-[var(--border-subtle)]">
                <td className="py-2 pr-4 font-semibold">{r.organ}</td>
                <td className="py-2 pr-4 text-right">{r.stock.percent}%</td>
                <td className="py-2 pr-4 text-right">
                  {count(r.stock.chapters, r.stock.chaptersGoal)}
                </td>
                <td className="py-2 pr-4 text-right">
                  {count(r.stock.questions, r.stock.questionsGoal)}
                </td>
                <td className="py-2 text-right">{count(r.stock.cards, r.stock.cardsGoal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const FAILURE: Record<string, string> = {
  sem_fonte: 'sem fonte oficial no acervo',
  fonte_nao_prova: 'a fonte não prova a resposta',
  afirmacao_sem_apoio: 'parte da afirmação não está na lei',
  contradiz_a_lei: 'diz algo diferente da lei',
  trecho_inventado: 'citação que não existe',
  ambigua: 'mais de uma resposta possível',
  gabarito_divergente: 'gabarito diferente da prova',
  calculo_nao_fecha: 'o cálculo não fecha',
  fora_do_alcance: 'tipo de questão que o motor ainda não resolve',
  letra_trocada: 'letra trocada no comentário',
  artigo_inexistente: 'artigo que não existe',
  comentario_errado: 'comentário errado',
};

function Confirmation({ confirmation }: { confirmation: BrainOverview['confirmation'] }) {
  const { subjects, withoutMotor } = confirmation;

  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-[var(--ink-primary)]">Motor de confirmação</h2>
      <p className="mt-1 max-w-3xl text-sm text-[var(--ink-secondary)]">
        Em observação: registra o que liberaria e o que bloquearia, sem mudar nada para o aluno.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm tabular-nums">
          <thead className="text-xs text-[var(--ink-secondary)]">
            <tr>
              <th className="py-2 pr-4 font-semibold">Matéria</th>
              <th className="py-2 pr-4 text-right font-semibold">Conferidas</th>
              <th className="py-2 pr-4 text-right font-semibold">Liberaria</th>
              <th className="py-2 pr-4 text-right font-semibold">Bloquearia</th>
              <th className="py-2 font-semibold">Motivos</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => (
              <tr key={s.id} className="border-t border-[var(--border-subtle)] align-top">
                <td className="py-2 pr-4 font-semibold">{s.name}</td>
                <td className="py-2 pr-4 text-right">
                  {s.checked} de {s.total}
                </td>
                <td className="py-2 pr-4 text-right">{s.released}</td>
                <td className="py-2 pr-4 text-right">{s.checked - s.released}</td>
                <td className="py-2 text-[var(--ink-secondary)]">
                  {s.errors.map((e) => `${FAILURE[e.type] ?? e.type} (${e.count})`).join('; ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {withoutMotor.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-semibold text-[var(--accent)]">
            Matérias ainda sem motor ({withoutMotor.length})
          </summary>
          <p className="mt-2 text-[var(--ink-secondary)]">
            {withoutMotor.map((s) => `${s.name} (${s.total})`).join('; ')}
          </p>
        </details>
      )}
    </section>
  );
}

function Spending({ spending }: { spending: BrainOverview['spending'] }) {
  const [period, setPeriod] = useState<'today' | 'week' | 'models'>('today');
  const rows = spending[period];

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-[var(--ink-primary)]">Gasto com IA</h2>
        <select
          aria-label="Período do gasto"
          value={period}
          onChange={(e) => setPeriod(e.target.value as typeof period)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-xs"
        >
          <option value="today">Hoje, por atividade</option>
          <option value="week">7 dias, por atividade</option>
          <option value="models">7 dias, por modelo</option>
        </select>
      </div>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Verba dos agentes: {spending.dailyRequests} pedidos por dia. Teto do trabalho automático:{' '}
        {spending.backgroundRequests} por dia.
        {spending.dailyBudgetUsd !== null &&
          ` Gasto de hoje: US$ ${(spending.spentTodayUsd ?? 0).toFixed(2)} de US$ ${spending.dailyBudgetUsd.toFixed(2)}.`}
      </p>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Nenhum pedido no período.</p>
      ) : (
        <SpendTable rows={rows} />
      )}
    </section>
  );
}

function SpendTable({ rows }: { rows: SpendRow[] }) {
  const number = (value: number) => value.toLocaleString('pt-BR');
  const priced = rows.some((r) => r.costUsd !== null);

  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-sm tabular-nums">
        <thead className="text-xs text-[var(--ink-secondary)]">
          <tr>
            <th className="py-2 pr-4 font-semibold">Uso</th>
            <th className="py-2 pr-4 text-right font-semibold">Pedidos</th>
            <th className="py-2 pr-4 text-right font-semibold">Falhas</th>
            <th className="py-2 pr-4 text-right font-semibold">Tokens lidos</th>
            <th className="py-2 text-right font-semibold">Tokens escritos</th>
            {priced && <th className="py-2 pl-4 text-right font-semibold">Custo (US$)</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-[var(--border-subtle)]">
              <td className="py-2 pr-4">{PURPOSE[row.key] ?? row.key}</td>
              <td className="py-2 pr-4 text-right">{number(row.requests)}</td>
              <td className="py-2 pr-4 text-right">{number(row.failures)}</td>
              <td className="py-2 pr-4 text-right">{number(row.inputTokens)}</td>
              <td className="py-2 text-right">{number(row.outputTokens)}</td>
              {priced && (
                <td className="py-2 pl-4 text-right">
                  {row.costUsd === null ? 'sem preço' : row.costUsd.toFixed(4)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AgentCard({ agent, onDone }: { agent: ExamAgent; onDone: () => void }) {
  const [forecast, setForecast] = useState<AgentForecast | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paused = agent.status === 'pausado';

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  };

  return (
    <article className={card}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[var(--ink-primary)]">{agent.organ}</h3>
          <p className="text-xs text-[var(--ink-secondary)]">
            {agent.board} • {FORMAT[agent.questionFormat]} • {agent.rules.role}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            paused ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'
          }`}
        >
          {paused ? 'Pausado' : 'Ativo'}
        </span>
      </div>

      {agent.statusReason && (
        <p className="mt-3 text-sm text-amber-900">
          {agent.statusReason}
          {agent.pausedUntil && ` Volta em ${formatDateTime(agent.pausedUntil)}.`}
        </p>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
        <Fact label="Questões próprias" value={agent.questions.usable} />
        <Fact label="Rejeitadas" value={agent.questions.rejected} />
        <Fact label="Verba de hoje" value={`${agent.requestsToday} de ${agent.dailyRequests}`} />
        <Fact label="Alunos" value={agent.students} />
        <Fact label="Disciplinas a completar" value={agent.gaps} />
        <Fact
          label="Plano de estudos"
          value={`${Math.round(agent.plan.min)} a ${Math.round(agent.plan.max)} h`}
        />
        <Fact label="Versão das regras" value={agent.rulesVersion} />
      </dl>

      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-[var(--accent)]">Ver regras</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--ink-secondary)]">
          {agent.rules.style.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
          <li>
            Enunciado com {agent.rules.words[0]} a {agent.rules.words[1]} palavras.
          </li>
        </ul>
        {agent.rules.subjects.map((subject) => (
          <p key={subject.id} className="mt-3 text-[var(--ink-secondary)]">
            <strong className="text-[var(--ink-primary)]">
              {subject.name} (peso {subject.weight.toLocaleString('pt-BR')})
            </strong>
            : {subject.topics.join('; ')}
          </p>
        ))}
      </details>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await api.setAgentStatus(agent.id, paused ? 'reativar' : 'pausar');
              onDone();
            })
          }
          className={small}
        >
          {paused ? 'Reativar' : 'Pausar'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => setForecast(forecast ? null : await api.agentForecast(agent.id)))
          }
          className={small}
        >
          {forecast ? 'Fechar tendências' : 'O que tende a cair'}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {forecast && <ForecastList forecast={forecast} />}
    </article>
  );
}

function ForecastList({ forecast }: { forecast: AgentForecast }) {
  const { sample, confidence } = forecast;
  return (
    <div className="mt-4 border-t border-[var(--border-subtle)] pt-4 text-sm">
      <p className="text-[var(--ink-secondary)]">
        Confiança {confidence === 'media' ? 'média' : confidence}: {sample.organ} questões reais
        deste órgão e {sample.board} desta banca. É uma tendência, não uma garantia.
      </p>
      <ol className="mt-3 space-y-1.5">
        {forecast.topics.slice(0, 10).map((topic) => (
          <li key={`${topic.subjectId}|${topic.topic}`} className="flex justify-between gap-4">
            <span>
              {topic.topic}{' '}
              <span className="text-xs text-[var(--ink-secondary)]">({topic.subjectName})</span>
            </span>
            <span className="shrink-0 font-semibold tabular-nums">
              {topic.share.toLocaleString('pt-BR')}%
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between gap-2 border-b border-[var(--border-subtle)] pb-1">
      <dt className="text-[var(--ink-secondary)]">{label}</dt>
      <dd className="font-semibold text-[var(--ink-primary)] tabular-nums">{value}</dd>
    </div>
  );
}

function Students({ students }: { students: BrainOverview['students'] }) {
  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-[var(--ink-primary)]">Alunos ({students.length})</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm tabular-nums">
          <thead className="text-xs text-[var(--ink-secondary)]">
            <tr>
              <th className="py-2 pr-4 font-semibold">Nome</th>
              <th className="py-2 pr-4 font-semibold">Concurso</th>
              <th className="py-2 pr-4 text-right font-semibold">Dias até a prova</th>
              <th className="py-2 pr-4 text-right font-semibold">Aulas</th>
              <th className="py-2 pr-4 text-right font-semibold">Provas</th>
              <th className="py-2 pr-4 text-right font-semibold">Média</th>
              <th className="py-2 text-right font-semibold">Última prova</th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.id} className="border-t border-[var(--border-subtle)]">
                <td className="py-2 pr-4 font-semibold">{s.name}</td>
                <td className="py-2 pr-4">{s.target || s.board}</td>
                <td className="py-2 pr-4 text-right">{s.daysLeft ?? 'sem data'}</td>
                <td className="py-2 pr-4 text-right">{s.lessons}</td>
                <td className="py-2 pr-4 text-right">{s.exams}</td>
                <td className="py-2 pr-4 text-right">
                  {s.average === null ? 'sem nota' : `${Math.round(s.average)}%`}
                </td>
                <td className="py-2 text-right">
                  {s.lastExamAt ? formatDateTime(s.lastExamAt) : 'nenhuma'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
