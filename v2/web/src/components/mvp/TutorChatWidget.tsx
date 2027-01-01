import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bot, Loader2, Minimize2, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { api, errorMessage } from '../../services/api.ts';

interface ChatMessage {
  id: string;
  sender: 'tutor' | 'student';
  text: string;
  timestamp: string;
  sources?: string[];
}

const ROUTE_CONTEXT_HINT: Record<string, string> = {
  '/evolucao': 'Painel de Evolução',
  '/estudos': 'Página de Estudos',
  '/provas': 'Central de Provas',
  '/editais': 'Editais da Área',
  '/materiais': 'Livro de Estudos',
  '/jornal': 'Jornal da Área',
  '/caderno-de-erros': 'Caderno de Erros',
  '/redacao': 'Estúdio de Redação',
  '/perfil': 'Perfil e Configurações',
};

const clock = (date: Date) =>
  date.toLocaleString('pt-BR', {
    ...(date.toDateString() !== new Date().toDateString() && { day: '2-digit', month: '2-digit' }),
    hour: '2-digit',
    minute: '2-digit',
  });

export function TutorChatWidget() {
  const { student } = useStudentSession();
  const location = useLocation();
  const areaMeta = AREA_CATALOG[student.area];

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const loaded = useRef(false);
  const listEnd = useRef<HTMLDivElement>(null);
  const welcome: ChatMessage = {
    id: 'welcome',
    sender: 'tutor',
    text: `Olá, ${student.name.split(' ')[0]}. Sou seu Tutor IA focado em ${areaMeta.name} (${student.board}). Conheço seu plano e seus erros: tire uma dúvida ou pergunte o que revisar.`,
    timestamp: 'Agora',
  };
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  // A conversa fica guardada no servidor e volta na primeira vez em que o chat é aberto.
  useEffect(() => {
    if (!isOpen || loaded.current) return;
    loaded.current = true;
    setIsLoading(true);
    api
      .tutorHistory()
      .then(({ items }) =>
        setMessages(
          items.map((m) => ({ ...m, id: `h-${m.id}`, timestamp: clock(new Date(m.insertedAt)) }))
        )
      )
      .catch(() => {
        loaded.current = false;
      })
      .finally(() => setIsLoading(false));
  }, [isOpen]);

  useEffect(() => {
    listEnd.current?.scrollIntoView({ block: 'end' });
  }, [messages, isOpen, isSending]);

  const handleClear = async () => {
    if (!window.confirm('Apagar toda a conversa com o Tutor?')) return;
    try {
      await api.clearTutor();
      setMessages([]);
    } catch (error) {
      window.alert(errorMessage(error));
    }
  };

  const currentContext =
    ROUTE_CONTEXT_HINT[location.pathname] ??
    (location.pathname.includes('/resultado') ? 'Análise de Resultado' : 'Ambiente de Estudos');

  const handleSend = async (promptText?: string) => {
    const content = (promptText ?? draft).trim();
    if (!content || isSending || isLoading) return;

    const now = clock(new Date());

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'student',
      text: content,
      timestamp: now,
    };

    const appendReply = (text: string, sources: string[] = []) =>
      setMessages((prev) => [
        ...prev,
        { id: `t-${prev.length}`, sender: 'tutor', text, sources, timestamp: now },
      ]);

    setMessages((prev) => [...prev, userMsg]);
    setDraft('');
    setIsSending(true);

    try {
      const reply = await api.askTutor(content, currentContext);
      appendReply(reply.text, reply.sources);
    } catch (error) {
      appendReply(errorMessage(error));
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) {
    return (
      <div className="fixed bottom-5 right-5 z-40">
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="group flex items-center gap-2.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-3 text-sm font-medium text-[var(--ink-primary)] shadow-lg shadow-black/5 transition-all hover:border-[var(--accent-border)] hover:shadow-xl"
          aria-label="Abrir Tutor IA"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-white transition-transform group-hover:scale-105">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="pr-1">
            Tutor IA
            <span className="ml-2 inline-block h-2 w-2 rounded-full bg-emerald-500" />
          </span>
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Mini Chat Tutor IA"
      className="animate-fade-slide fixed bottom-5 right-5 z-40 flex h-[470px] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl shadow-black/10"
    >
      {/* Cabeçalho */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--ink-primary)]">Tutor IA Adaptativo</p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              {areaMeta.shortName} • {currentContext}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              disabled={isSending}
              className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-black/5 hover:text-[var(--ink-primary)] disabled:opacity-50"
              title="Apagar conversa"
              aria-label="Apagar conversa"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-black/5 hover:text-[var(--ink-primary)]"
            title="Recolher"
          >
            <Minimize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-black/5 hover:text-[var(--ink-primary)]"
            title="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mensagens */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {[welcome, ...messages].map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.sender === 'student' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                msg.sender === 'student'
                  ? 'rounded-br-sm bg-[var(--accent)] text-white'
                  : 'rounded-bl-sm border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--ink-primary)]'
              }`}
            >
              <span className="whitespace-pre-line">{msg.text}</span>
              {msg.sources && msg.sources.length > 0 && (
                <span className="mt-2 block border-t border-[var(--border-subtle)] pt-1.5 text-[11px] text-[var(--ink-muted)]">
                  Acervo consultado: {msg.sources.join('; ')}
                </span>
              )}
            </div>
            <span className="mt-1 text-[10px] text-[var(--ink-muted)]">{msg.timestamp}</span>
          </div>
        ))}
        {isLoading && <p className="text-xs text-[var(--ink-muted)]">Carregando a conversa...</p>}
        <div ref={listEnd} />
      </div>

      {/* Sugestões rápidas */}
      <div className="flex gap-1.5 overflow-x-auto border-t border-[var(--border-subtle)] px-3 py-2">
        {[
          'O que revisar hoje?',
          `Padrão da banca ${student.board}`,
          'Resumir meus erros críticos',
        ].map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => handleSend(suggestion)}
            className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-ink)]"
          >
            {suggestion}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2.5"
      >
        <input
          type="text"
          value={draft}
          disabled={isSending}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={isSending ? 'Pensando...' : 'Tire uma dúvida objetiva...'}
          className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isSending || !draft.trim()}
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          aria-label="Enviar mensagem"
        >
          {isSending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
        </button>
      </form>
    </aside>
  );
}
