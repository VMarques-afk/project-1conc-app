import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Database,
  LogOut,
  RefreshCw,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type { ExamBlueprint } from '../types/examBlueprint.ts';
import type { AttemptTelemetry } from '../types/telemetry.ts';
import {
  type CloudAuthSession,
  authenticateCloudCandidate,
  chunkLegislationOrTechnicalText,
  fetchKnowledgeChunksCount,
  getCloudAuthSession,
  getCloudConfig,
  ingestKnowledgeChunksToDatabase,
  signOutCloudSession,
  syncProgressBidirectional,
} from '../services/cloudSyncService.ts';
import { KnowledgeRepository } from '../services/knowledgeRepository.ts';

export interface CloudDatabaseModalProps {
  blueprint: ExamBlueprint;
  geminiApiKey: string;
  localAttempts: AttemptTelemetry[];
  localCustomBlueprints: ExamBlueprint[];
  onMergedAttemptsFromCloud: (merged: AttemptTelemetry[]) => void;
  onClose: () => void;
}

export const CloudDatabaseModal: React.FC<CloudDatabaseModalProps> = ({
  blueprint,
  geminiApiKey,
  localAttempts,
  localCustomBlueprints,
  onMergedAttemptsFromCloud,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'rag' | 'sync'>('rag');
  const [indexedCount, setIndexedCount] = useState<number | null>(null);

  // Estados da Aba 1: Ingestão de Legislação/Material no BD
  const [selectedSubjectIdx, setSelectedSubjectIdx] = useState<number>(0);
  const [selectedTopic, setSelectedTopic] = useState<string>(
    blueprint.subjects[0]?.syllabusTopics[0] || ''
  );
  const [sourceTitle, setSourceTitle] = useState<string>('');
  const [rawLawText, setRawLawText] = useState<string>('');

  // Estados da Aba 2: Auth & Sync RLS
  const [authSession, setAuthSession] = useState<CloudAuthSession | null>(() =>
    getCloudAuthSession()
  );
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');

  // Feedback operacional
  const [busyMsg, setBusyMsg] = useState<string>('');
  const [statusSuccess, setStatusSuccess] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const cloudCfg = getCloudConfig();
  const activeSubject = blueprint.subjects[selectedSubjectIdx] || blueprint.subjects[0];

  useEffect(() => {
    fetchKnowledgeChunksCount().then(setIndexedCount);
  }, []);

  const handleSubjectChange = (idx: number) => {
    setSelectedSubjectIdx(idx);
    const firstTopic = blueprint.subjects[idx]?.syllabusTopics[0] || '';
    setSelectedTopic(firstTopic);
  };

  const previewChunks = useMemo(() => {
    if (!rawLawText.trim() || !activeSubject) return [];
    return chunkLegislationOrTechnicalText({
      rawText: rawLawText,
      sourceTitle: sourceTitle || activeSubject.name,
      subjectTag: activeSubject.name,
      topicTag: selectedTopic || activeSubject.name,
      boardFilter: blueprint.board,
    });
  }, [rawLawText, sourceTitle, activeSubject, selectedTopic, blueprint.board]);

  const handleIngestLegislation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewChunks.length === 0) return;

    setErrorMsg('');
    setStatusSuccess('');
    setBusyMsg(
      `Indexando ${previewChunks.length} dispositivo(s) no PostgreSQL (sa-east-1) e limpando RAM local...`
    );

    try {
      const res = await ingestKnowledgeChunksToDatabase(previewChunks, geminiApiKey);
      KnowledgeRepository.clearMemoryCaches();
      setRawLawText(''); // Descarta imediatamente da memória do navegador!
      setSourceTitle('');
      const updatedTotal = await fetchKnowledgeChunksCount();
      setIndexedCount(updatedTotal);
      setStatusSuccess(
        `${res.insertedCount} dispositivo(s)/artigo(s) gravados com sucesso no Supabase RAG!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMsg('');
    }
  };

  const handleAuthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusSuccess('');
    setBusyMsg(
      authMode === 'signup'
        ? 'Criando conta isolada por RLS no Supabase...'
        : 'Autenticando candidato...'
    );

    try {
      const session = await authenticateCloudCandidate(email, password, authMode);
      setAuthSession(session);
      setPassword('');
      setStatusSuccess(`Conectado como ${session.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMsg('');
    }
  };

  const handleBidirectionalSync = async () => {
    setErrorMsg('');
    setStatusSuccess('');
    setBusyMsg('Sincronizando série histórica de telemetria e editais com a nuvem...');

    try {
      const res = await syncProgressBidirectional({
        localAttempts,
        localCustomBlueprints,
      });
      onMergedAttemptsFromCloud(res.mergedAttempts);
      setStatusSuccess(
        `Sincronização concluída! Enviados: ${res.pushedCount} itens • Novos baixados da nuvem: ${res.pulledCount}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMsg('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#161F30] border border-[#24324D] rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl my-8">
        {/* TOPO */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Database className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-base font-black text-white">
                Banco de Dados Supabase & Acervo Jurídico RAG
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">
                {cloudCfg.projectUrl} •{' '}
                {indexedCount !== null
                  ? `${indexedCount} artigos/blocos indexados na nuvem`
                  : 'Conectado'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* SELETOR DE ABAS */}
        <div className="flex bg-[#0B0F17] p-1 rounded-xl border border-[#24324D] text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setActiveTab('rag');
              setErrorMsg('');
              setStatusSuccess('');
            }}
            className={`flex-1 py-2 rounded-lg cursor-pointer transition-all ${
              activeTab === 'rag' ? 'bg-amber-500 text-[#0B0F17]' : 'text-slate-400'
            }`}
          >
            1. Alimentar Leis & Material no BD (Zero RAM Local)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('sync');
              setErrorMsg('');
              setStatusSuccess('');
            }}
            className={`flex-1 py-2 rounded-lg cursor-pointer transition-all ${
              activeTab === 'sync' ? 'bg-amber-500 text-[#0B0F17]' : 'text-slate-400'
            }`}
          >
            2. Sincronizar Progresso em Nuvem (RLS)
          </button>
        </div>

        {busyMsg && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-center gap-2 text-xs font-bold text-amber-300">
            <Sparkles className="w-4 h-4 animate-spin shrink-0" />
            <span>{busyMsg}</span>
          </div>
        )}

        {statusSuccess && (
          <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-3 flex items-center gap-2 text-xs font-bold text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{statusSuccess}</span>
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-500/15 border border-red-500/40 rounded-xl p-3 flex items-center gap-2 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* ABA 1: INGESTÃO DE LEI SECA / CONTEÚDO DIRETO PARA O POSTGRESQL */}
        {activeTab === 'rag' && (
          <form onSubmit={handleIngestLegislation} className="space-y-3.5">
            <p className="text-xs text-slate-300 leading-relaxed">
              Cole artigos de lei seca, súmulas ou documentação técnica. O sistema fatia automaticamente
              por dispositivo (<code className="text-amber-300">Art. X</code> /{' '}
              <code className="text-amber-300">Súmula Y</code>), indexa no PostgreSQL com busca híbrida
              e limpa a memória local imediatamente.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Disciplina Destino ({blueprint.title})
                </label>
                <select
                  value={selectedSubjectIdx}
                  onChange={(e) => handleSubjectChange(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white cursor-pointer"
                >
                  {blueprint.subjects.map((s, idx) => (
                    <option key={s.id} value={idx}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Tópico do Edital
                </label>
                <select
                  value={selectedTopic}
                  onChange={(e) => setSelectedTopic(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white cursor-pointer"
                >
                  {(activeSubject?.syllabusTopics || []).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Identificação da Lei / Fonte Oficial
              </label>
              <input
                type="text"
                required
                value={sourceTitle}
                onChange={(e) => setSourceTitle(e.target.value)}
                placeholder="Ex.: Lei nº 12.850/2013 (Organizações Criminosas) ou CF/88 Art. 5º"
                className="w-full px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                <span>Texto Bruto da Legislação ou Material Técnico</span>
                <span className="font-mono text-amber-300">
                  {previewChunks.length} fatia(s) detectada(s)
                </span>
              </div>
              <textarea
                rows={6}
                required
                value={rawLawText}
                onChange={(e) => setRawLawText(e.target.value)}
                placeholder="Cole aqui os artigos (ex.: Art. 1º Esta Lei define organização criminosa...)"
                className="w-full p-3 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={Boolean(busyMsg) || previewChunks.length === 0}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                <span>Indexar no Supabase ({previewChunks.length} blocos)</span>
              </button>
            </div>
          </form>
        )}

        {/* ABA 2: AUTENTICAÇÃO E SINCRONIZAÇÃO LONGITUDINAL */}
        {activeTab === 'sync' && (
          <div className="space-y-4">
            {authSession ? (
              <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                      <Cloud className="w-4 h-4" />
                      <span>Sessão Cloud Ativa (RLS Isolado)</span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">{authSession.email}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      signOutCloudSession();
                      setAuthSession(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-bold text-slate-300 hover:text-red-300 flex items-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sair</span>
                  </button>
                </div>

                <div className="text-xs text-slate-400">
                  Tentativas locais prontas para sync idempotente:{' '}
                  <strong className="text-white">{localAttempts.length}</strong> • Concursos
                  customizados: <strong className="text-white">{localCustomBlueprints.length}</strong>
                </div>

                <button
                  type="button"
                  disabled={Boolean(busyMsg)}
                  onClick={handleBidirectionalSync}
                  className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Sincronizar Telemetria & Editais Agora</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleAuthenticate} className="space-y-3.5">
                <p className="text-xs text-slate-300">
                  Entre ou crie sua conta para salvar e sincronizar seu vetor cognitivo{' '}
                  <code className="text-amber-300">S_k</code> entre múltiplos dispositivos.
                </p>

                <div className="flex gap-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setAuthMode('signin')}
                    className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                      authMode === 'signin'
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-[#0B0F17] border-[#24324D] text-slate-400'
                    }`}
                  >
                    Já tenho conta
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('signup')}
                    className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                      authMode === 'signup'
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-[#0B0F17] border-[#24324D] text-slate-400'
                    }`}
                  >
                    Criar nova conta
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Seu e-mail"
                    className="px-3 py-2.5 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Senha (mín. 6 caracteres)"
                    className="px-3 py-2.5 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={Boolean(busyMsg)}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black cursor-pointer"
                  >
                    {authMode === 'signup' ? 'Cadastrar na Nuvem' : 'Entrar na Nuvem'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
