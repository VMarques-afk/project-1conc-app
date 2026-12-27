import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bot, Loader2, Minimize2, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useStudentSession } from '../../context/StudentSessionContext.tsx';
import { AREA_CATALOG } from '../../mocks/areas.ts';
import { invokeGeminiSecure } from '../../services/geminiGatewayClient.ts';
import {
  clearTutorHistory,
  fetchTutorHistory,
  saveTutorMessage,
  searchLiveRagContext,
} from '../../services/tutorMemoryService.ts';

const TUTOR_MODELS = [
  'gemini-3.8-flash',
  'gemini-3-flash',
  'gemini-3.8-flash-lite',
] as const;

interface ChatMessage {
  id: string;
  sender: 'tutor' | 'student';
  text: string;
  timestamp: string;
}

const ROUTE_CONTEXT_HINT: Record<string, string> = {
  '/evolucao': 'Painel de Evolução',
  '/estudos': 'Plano de Estudos & Cards',
  '/provas': 'Central de Provas',
  '/editais': 'Editais da Área',
  '/materiais': 'Livro de Estudos',
  '/jornal': 'Jornal da Área',
  '/caderno-de-erros': 'Caderno de Erros',
  '/redacao': 'Estúdio de Redação',
  '/perfil': 'Perfil e Configurações',
};

function extractGeminiPlainText(raw: unknown): string {
  const data = raw as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text ?? '')
    .join('')
    .trim();
  return text || 'Não consegui gerar uma resposta agora. Tente reformular sua pergunta.';
}

export function TutorChatWidget() {
  const { student } = useStudentSession();
  const location = useLocation();
  const areaMeta = AREA_CATALOG[student.area];

  const welcomeMsg: ChatMessage = {
    id: 'welcome',
    sender: 'tutor',
    text: `Olá, ${student.name.split(' ')[0]}. Sou seu Tutor IA focado em ${areaMeta.name} (${student.board}). Pergunte sobre leis, matérias ou peça um plano rápido de revisão.`,
    timestamp: 'Agora',
  };

  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMsg]);

  useEffect(() => {
    if (!isOpen || historyLoaded || !student.userId) return;
    setHistoryLoaded(true);
    void fetchTutorHistory(30).then((rows) => {
      if (rows.length > 0) {
        setMessages(
          rows.map((r) => ({
            id: r.id,
            sender: r.role,
            text: r.content,
            timestamp: new Date(r.createdAt).toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          }))
        );
      }
    });
  }, [historyLoaded, isOpen, student.userId]);

  const currentContext =
    ROUTE_CONTEXT_HINT[location.pathname] ??
    (location.pathname.includes('/resultado') ? 'Análise de Resultado' : 'Ambiente de Estudos');

  const handleClear = () => {
    void clearTutorHistory();
    setMessages([welcomeMsg]);
  };

  const handleSend = async (promptText?: string) => {
    const content = (promptText ?? draft).trim();
    if (!content || isSending) return;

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

    const recentHistory = [...messages.slice(-7), userMsg]
      .map((m) => `${m.sender === 'student' ? 'Aluno' : 'Tutor'}: ${m.text}`)
      .join('\n');

    const recentGaps = Object.values(student.examResults)
      .flatMap((res) => res.wrongDiagnoses.map((d) => `${d.subject} - ${d.topic}`))
      .slice(0, 6);

    setMessages((prev) => [...prev, userMsg]);
    setDraft('');
    setIsSending(true);
    void saveTutorMessage('student', content, currentContext);

    try {
      // Consulta RAG em tempo real (leis oficiais + biblioteca aberta do Supabase)
      const ragHits = await searchLiveRagContext(content, '', 3);
      const ragBlock =
        ragHits.length > 0
          ? [
              'FONTES OFICIAIS RECUPERADAS DO ACERVO (priorize estas referências):',
              ...ragHits.map(
                (h) => `- [${h.sourceReference}]: ${h.contentExcerpt.slice(0, 450)}`
              ),
            ].join('\n')
          : '';

      const systemPrompt = [
        'Você é o Tutor IA do 1Conc, um professor direto, acolhedor e objetivo em português do Brasil.',
        `Aluno: ${student.name} | Área: ${areaMeta.name} | Concurso-alvo: ${student.targetConcurso} | Banca: ${student.board} | Nível: ${student.level}.`,
        `Página atual: ${currentContext}.`,
        student.selectedSubjects.length > 0
          ? `Matérias prioritárias: ${student.selectedSubjects.join(', ')}.`
          : '',
        recentGaps.length > 0
          ? `Lacunas recentes em provas: ${recentGaps.join('; ')}.`
          : '',
        ragBlock,
        'Regras: responda em até 5 linhas ou tópicos curtos, cite a lei/fonte quando vier do acervo, sem mencionar código/banco/API.',
        'Histórico recente:',
        recentHistory,
        'Responda à última mensagem do aluno:',
      ]
        .filter(Boolean)
        .join('\n');

      const result = await invokeGeminiSecure({
        parts: [{ text: systemPrompt }],
        models: TUTOR_MODELS,
        temperature: 0.4,
        responseMimeType: 'text/plain',
        timeoutMs: 25000,
      });

      const replyText = extractGeminiPlainText(result.rawResponseData);
      setMessages((prev) => [
        ...prev,
        {
          id: `t-${Date.now() + 1}`,
          sender: 'tutor',
          text: replyText,
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
      void saveTutorMessage('tutor', replyText, currentContext);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `t-${Date.now() + 1}`,
          sender: 'tutor',
          text: 'Não consegui responder agora. Verifique sua conexão e tente novamente em alguns segundos.',
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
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
      aria-label="Tutor IA"
      className="animate-fade-slide fixed bottom-5 right-5 z-40 flex h-[500px] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl shadow-black/15"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)] text-white">
            <Bot className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-bold text-[var(--ink-primary)]">Tutor IA</p>
            <p className="text-[10px] text-[var(--ink-muted)]">{currentContext}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleClear}
            title="Limpar conversa"
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Minimizar Tutor IA"
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-card)]"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Fechar Tutor IA"
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-card)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Mensagens */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${
              msg.sender === 'student' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.sender === 'student'
                  ? 'bg-[var(--accent)] text-white'
                  : 'border border-[var(--border-subtle)] bg-[var(--surface-bg)] text-[var(--ink-primary)]'
              }`}
            >
              {msg.text}
            </div>
            <span className="mt-1 px-1 text-[10px] text-[var(--ink-muted)]">
              {msg.timestamp}
            </span>
          </div>
        ))}
      </div>

      {/* Sugestões rápidas */}
      <div className="flex gap-1.5 overflow-x-auto border-t border-[var(--border-subtle)] px-3 py-2">
        {[
          'O que revisar hoje?',
          `Padrão da banca ${student.board}`,
          'Quem pode pedir interceptação telefônica?',
        ].map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => void handleSend(suggestion)}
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
          void handleSend();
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
