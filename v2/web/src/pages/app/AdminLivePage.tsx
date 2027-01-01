import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ApiErrorNotice } from '../../components/mvp/ApiErrorNotice.tsx';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { useApi } from '../../hooks.ts';
import { api, errorMessage } from '../../services/api.ts';
import type { LiveSnapshot } from '../../types/school.ts';

const REFRESH_MS = 5_000;
// Com a sala aberta há movimento a cada instante.
const ROOM_REFRESH_MS = 2_500;
const card = 'rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6';
const title = 'text-lg font-bold text-[var(--ink-primary)]';
const muted = 'text-sm text-[var(--ink-secondary)]';

const REFUSAL: Record<string, string> = {
  teto_mensal:
    'O projeto no Google chegou ao teto de gasto mensal. Os motores só voltam quando o teto for aumentado no Google AI Studio.',
  limite: 'O Google recusou pedidos por excesso. Costuma passar sozinho.',
  recusado: 'O Google recusou a chave ou o pedido. Confira a chave da IA.',
  instavel: 'O Google está instável. Costuma passar sozinho.',
};

const SITES: Record<string, string> = {
  'www.planalto.gov.br': 'Planalto (leis)',
  'dadosabertos.web.stj.jus.br': 'STJ (teses)',
  'legis.senado.leg.br': 'Senado (leis novas)',
  'www12.senado.leg.br': 'Senado (notícias)',
  'agenciabrasil.ebc.com.br': 'Agência Brasil',
  'www.camara.leg.br': 'Câmara dos Deputados',
  'www.bcb.gov.br': 'Banco Central',
  'cartilha.cert.br': 'CERT.br',
};

const number = (value: number) => value.toLocaleString('pt-BR');
const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
    : `${Math.ceil(bytes / 1024).toLocaleString('pt-BR')} KB`;

/** Pelo relógio do servidor, para um computador com a hora errada não mostrar tempo negativo. */
function ago(value: string | null, now: string) {
  if (!value) return 'ainda não hoje';
  const seconds = Math.max(0, (Date.parse(now) - Date.parse(value)) / 1000);
  if (seconds < 60) return 'agora';
  if (seconds < 3600) return `há ${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `há ${Math.floor(seconds / 3600)} h`;
  return `há ${Math.floor(seconds / 86_400)} d`;
}

/** Rota /admin/painel. Quem protege os dados é a API; esconder a tela é só conveniência. */
export function AdminLivePage() {
  const { student } = useStudentSession();
  return student.isAdmin ? <Panel /> : <Navigate to="/evolucao" replace />;
}

function Panel() {
  const { data, error, reload } = useApi(api.adminLive);
  const refresh = data?.classroom.students.length ? ROOM_REFRESH_MS : REFRESH_MS;

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) void reload();
    }, refresh);
    return () => clearInterval(timer);
  }, [reload, refresh]);

  if (!data)
    return error ? (
      <ApiErrorNotice message={error} onRetry={() => void reload()} />
    ) : (
      <p className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--ink-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Consultando os motores…
      </p>
    );

  const { spending } = data;
  const spent = spending.todayUsd ?? 0;
  const full = spending.budgetUsd !== null && spent >= spending.budgetUsd;
  // Um pedido aceito depois da recusa mostra que o problema passou.
  const refusal =
    spending.lastRefusal &&
    (!spending.lastCallAt || spending.lastRefusal.at > spending.lastCallAt) &&
    REFUSAL[spending.lastRefusal.reason];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-editorial text-3xl text-[var(--ink-primary)]">Painel ao vivo</h1>
        <p className={`mt-1 max-w-2xl ${muted}`}>
          {error
            ? 'Sem contato com o servidor. Os números abaixo são os últimos recebidos.'
            : `Atualiza sozinho a cada poucos segundos. Última leitura: ${new Date(data.now).toLocaleTimeString('pt-BR')}.`}
        </p>
      </header>

      {refusal && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <strong>A IA está recusando pedidos.</strong> {refusal}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Trabalhando agora" value={number(data.running.length)}>
          {data.running.length === 0 && (full ? 'Limite do dia atingido' : 'Nenhum motor em uso')}
        </Stat>
        <Stat label="Gasto de hoje (estimado)" value={`US$ ${spent.toFixed(2)}`}>
          {spending.budgetUsd !== null && `de US$ ${spending.budgetUsd.toFixed(2)}`}
        </Stat>
        <Stat label="Tamanho do banco" value={size(data.database.bytes)} />
        <Stat label="Pedidos à IA hoje" value={number(data.outside.ai.calls)}>
          {number(data.outside.ai.failures)} recusados ou com falha
        </Stat>
      </dl>

      <Room data={data} reload={reload} />

      <Engines data={data} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Inside data={data} />
        <Outside data={data} />
        <Storage data={data} />
        <Activity data={data} />
      </div>
    </div>
  );
}

function Stat({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
      <dt className="text-xs text-[var(--ink-secondary)]">{label}</dt>
      <dd className="mt-1 text-2xl font-bold text-[var(--ink-primary)] tabular-nums">{value}</dd>
      {children && <dd className="mt-1 text-xs text-[var(--ink-secondary)]">{children}</dd>}
    </div>
  );
}

function Room({ data, reload }: { data: LiveSnapshot; reload: () => Promise<void> }) {
  const { students, max, until } = data.classroom;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = students.length > 0;
  const sum = (key: 'right' | 'wrong' | 'chapters' | 'questions' | 'cards' | 'missing') =>
    number(students.reduce((total, s) => total + s[key], 0));

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      await api.openClassroom(open ? 0 : max);
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className={title}>Sala de alunos simulados</h2>
          <p className={`mt-1 max-w-2xl ${muted}`}>
            Estudam o que já está no banco, sem gastar IA. Os acertos são sorteados pelo nível de
            cada um e não entram nas estatísticas.
            {until &&
              ` A sala fecha sozinha às ${new Date(until).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggle()}
          className="min-h-11 rounded-full border border-[var(--border-subtle)] px-5 text-sm font-semibold text-[var(--ink-primary)] disabled:opacity-60"
        >
          {open ? 'Encerrar a sala' : `Colocar ${max} alunos`}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {open && (
        <>
          <p className="mt-4 text-sm text-[var(--ink-primary)] tabular-nums">
            {sum('chapters')} capítulos terminados, {sum('questions')} questões e {sum('cards')}{' '}
            cards feitos. {sum('right')} acertos e {sum('wrong')} erros. Assuntos abertos sem
            capítulo: {sum('missing')}.
          </p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {students.map((s) => (
              <li
                key={s.id}
                className="rounded-2xl border border-[var(--border-subtle)] p-4 text-sm"
              >
                <p className="flex flex-wrap justify-between gap-x-3">
                  <strong className="text-[var(--ink-primary)]">{s.name}</strong>
                  <span className="text-xs text-[var(--ink-secondary)]">{s.level}</span>
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">{s.contest}</p>
                <p className="mt-2 text-[var(--ink-primary)]">
                  {s.doing}
                  {s.last === 'right' && <span className="text-emerald-800"> e acertou</span>}
                  {s.last === 'wrong' && <span className="text-red-700"> e errou</span>}
                </p>
                {s.topic && (
                  <p className="text-xs break-words text-[var(--ink-secondary)]">
                    {s.subject}: {s.topic}
                  </p>
                )}
                <p className="mt-2 text-xs text-[var(--ink-secondary)] tabular-nums">
                  Acertos: {s.right}. Erros: {s.wrong}.
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Engines({ data }: { data: LiveSnapshot }) {
  return (
    <section className={card}>
      <h2 className={title}>Motores e Gerente, hoje</h2>
      <p className={`mt-1 ${muted}`}>
        “Sem trabalho” soma as rodadas em que não havia o que fazer, a verba tinha acabado ou o
        conteúdo foi recusado na conferência.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm tabular-nums">
          <thead className="text-xs text-[var(--ink-secondary)]">
            <tr>
              <th className="py-2 pr-4 font-semibold">Motor</th>
              <th className="py-2 pr-4 font-semibold">Situação</th>
              <th className="py-2 pr-4 text-right font-semibold">Concluídas</th>
              <th className="py-2 pr-4 text-right font-semibold">Sem trabalho</th>
              <th className="py-2 pr-4 text-right font-semibold">Falhas</th>
              <th className="py-2 text-right font-semibold">Última rodada</th>
            </tr>
          </thead>
          <tbody>
            {data.engines.map((e) => (
              <tr key={e.id} className="border-t border-[var(--border-subtle)]">
                <td className="py-2 pr-4">
                  <span className="font-semibold text-[var(--ink-primary)]">{e.name}</span>
                  <span className="block text-xs text-[var(--ink-secondary)]">{e.role}</span>
                </td>
                <td className="py-2 pr-4">
                  {e.running > 0 ? (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900">
                      Trabalhando ({e.running})
                    </span>
                  ) : (
                    <span className="text-xs text-[var(--ink-secondary)]">Aguardando</span>
                  )}
                </td>
                <td className="py-2 pr-4 text-right">{number(e.done)}</td>
                <td className="py-2 pr-4 text-right">{number(e.idle)}</td>
                <td className="py-2 pr-4 text-right">{number(e.failed)}</td>
                <td className="py-2 text-right">{ago(e.lastAt, data.now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-t border-[var(--border-subtle)] py-2 text-sm">
      <dt className="text-[var(--ink-secondary)]">{label}</dt>
      <dd className="text-right font-semibold text-[var(--ink-primary)] tabular-nums">{value}</dd>
    </div>
  );
}

function Inside({ data }: { data: LiveSnapshot }) {
  const { inside } = data;
  const share = inside.questions
    ? Math.round((inside.questionsWithSource / inside.questions) * 100)
    : 0;

  return (
    <section className={card}>
      <h2 className={title}>O que vem do nosso banco</h2>
      <dl className="mt-3">
        <Row
          label="Trechos de leis e acervo"
          value={`${number(inside.excerpts)} (${inside.laws} leis)`}
        />
        <Row label="Teses do STJ" value={number(inside.precedents)} />
        <Row
          label="Prontos para busca por significado"
          value={`${number(inside.searchable)} de ${number(inside.excerpts)}`}
        />
        <Row label="Já usados em capítulos e cards" value={number(inside.used)} />
        <Row label="Buscas no acervo hoje" value={number(inside.searchesToday)} />
        <Row
          label="Questões da IA com fonte do banco"
          value={`${number(inside.questionsWithSource)} de ${number(inside.questions)} (${share}%)`}
        />
      </dl>
    </section>
  );
}

function Outside({ data }: { data: LiveSnapshot }) {
  const { sites } = data.outside;

  return (
    <section className={card}>
      <h2 className={title}>O que foi buscado fora, hoje</h2>
      <dl className="mt-3">
        <Row label="Google Gemini (IA)" value={`${number(data.outside.ai.calls)} pedidos`} />
        {sites.map((s) => (
          <Row
            key={s.host}
            label={SITES[s.host] ?? s.host}
            value={`${number(s.calls)} ${s.calls === 1 ? 'busca' : 'buscas'}, ${size(s.bytes)}${s.failures ? `, ${s.failures} com falha` : ''}`}
          />
        ))}
      </dl>
      {sites.length === 0 && (
        <p className={`mt-3 ${muted}`}>Nenhum site consultado hoje desde que o registro começou.</p>
      )}
    </section>
  );
}

function Storage({ data }: { data: LiveSnapshot }) {
  return (
    <section className={card}>
      <h2 className={title}>O que ocupa o banco</h2>
      <dl className="mt-3">
        {data.database.tables.map((t) => (
          <Row
            key={t.id}
            label={t.label}
            value={`${number(t.rows)} ${t.rows === 1 ? 'item' : 'itens'}, ${size(t.bytes)}`}
          />
        ))}
      </dl>
    </section>
  );
}

function Activity({ data }: { data: LiveSnapshot }) {
  return (
    <section className={card}>
      <h2 className={title}>Atividade</h2>
      <ul className="mt-3 text-sm">
        {data.running.map((r) => (
          <li key={r.id} className="border-t border-[var(--border-subtle)] py-2">
            <strong className="text-[var(--ink-primary)]">{r.engine}</strong>{' '}
            <span className="text-emerald-800">trabalhando</span>
            {r.about && `: ${r.about}`}
          </li>
        ))}
        {data.recent.map((r) => (
          <li
            key={r.id}
            className="flex justify-between gap-4 border-t border-[var(--border-subtle)] py-2"
          >
            <span>
              <strong className="text-[var(--ink-primary)]">{r.engine}</strong>
              {!r.ok && <span className="text-red-700"> falhou</span>}
              {r.about && `: ${r.about}`}
            </span>
            <span className="shrink-0 text-[var(--ink-secondary)]">{ago(r.at, data.now)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
