import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bot, Minimize2, Send, Sparkles, X } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';

interface ChatMessage {
  id: string;
  sender: 'tutor' | 'student';
  text: string;
  timestamp: string;
}

const ROUTE_CONTEXT_HINT: Record<string, string> = {
  '/evolucao': 'Painel de Evolução',
  '/provas': 'Central de Provas',
  '/editais': 'Radar de Editais',
  '/materiais': 'Biblioteca de Materiais',
  '/jornal': 'Jornal da Área',
  '/caderno-de-erros': 'Caderno de Erros',
};

export function TutorChatWidget() {
  const { student } = useStudentSession();
  const location = useLocation();
  const areaMeta = AREA_CATALOG[student.area];

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'tutor',
      text: `Olá, ${student.name.split(' ')[0]}. Sou seu Tutor IA focado em ${areaMeta.name} (${student.board}). Pergunte sobre qualquer lacuna ou peça um plano rápido de revisão.`,
      timestamp: 'Agora',
    },
  ]);

  const currentContext =
    ROUTE_CONTEXT_HINT[location.pathname] ??
    (location.pathname.includes('/resultado') ? 'Análise de Resultado' : 'Ambiente de Estudos');

  const handleSend = (promptText?: string) => {
    const content = (promptText ?? draft).trim();
    if (!content) return;

    const now = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'student',
      text: content,
      timestamp: now,
    };

    const replyText = buildMockTutorReply(content, areaMeta.name, student.board, currentContext);

    const tutorMsg: ChatMessage = {
      id: `t-${Date.now() + 1}`,
      sender: 'tutor',
      text: replyText,
      timestamp: now,
    };

    setMessages((prev) => [...prev, userMsg, tutorMsg]);
    setDraft('');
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
        {messages.map((msg) => (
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
              {msg.text}
            </div>
            <span className="mt-1 text-[10px] text-[var(--ink-muted)]">{msg.timestamp}</span>
          </div>
        ))}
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
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Tire uma dúvida objetiva..."
          className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white transition hover:bg-[var(--accent-hover)]"
          aria-label="Enviar mensagem"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </aside>
  );
}

function buildMockTutorReply(
  question: string,
  areaName: string,
  board: string,
  context: string
): string {
  const lower = question.toLowerCase();
  if (lower.includes('revisar') || lower.includes('hoje')) {
    return `Para ${areaName} (${board}), priorize 25 min no seu Caderno de Erros críticos e depois execute um bloco curto de 10 questões inéditas no Modo Prova Blindado.`;
  }
  if (lower.includes('banca') || lower.includes(board.toLowerCase())) {
    return `Na banca ${board}, os erros mais frequentes em ${areaName} vêm de exceções literais e troca de conceitos vizinhos. Sempre destaque palavras restritivas antes de marcar.`;
  }
  if (lower.includes('erro')) {
    return `No contexto de "${context}", sugiro atacar primeiro as lacunas conceituais com taxa de erro repetida e anotar a regra em 1 frase objetiva no Caderno de Erros.`;
  }
  return `Entendi sua dúvida dentro de ${areaName} (${context}). No MVP estamos operando com respostas simuladas, mas na versão conectada analisarei seu histórico real de questões da ${board} para responder com precisão.`;
}
