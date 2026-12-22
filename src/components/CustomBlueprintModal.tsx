import React, { useState } from 'react';
import { AlertCircle, Plus, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import type {
  ExamBlueprint,
  ExamSubject,
  QuestionFormat,
  StudyCategoryTrack,
} from '../types/examBlueprint.ts';
import { CANDIDATE_GEMINI_MODELS } from '../services/aiStreamingOrchestrator.ts';
import { getCloudAuthSession } from '../services/cloudSyncService.ts';
import { invokeGeminiSecure } from '../services/geminiGatewayClient.ts';

export interface CustomBlueprintModalProps {
  geminiApiKey: string;
  onRequestApiKeySetup: () => void;
  onClose: () => void;
  onSaveBlueprint: (blueprint: ExamBlueprint) => { ok: boolean; errors: string[] };
}

interface DraftSubject {
  name: string;
  weightPercent: number;
  topicsCsv: string;
}

function slugifyId(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function normalizeDraftWeightsTo100(items: DraftSubject[]): DraftSubject[] {
  if (items.length === 0) return items;
  const rawSum = items.reduce((acc, s) => acc + Math.max(1, Number(s.weightPercent) || 1), 0);
  const mapped = items.map((s) => ({
    ...s,
    weightPercent: Math.round((Math.max(1, Number(s.weightPercent) || 1) / rawSum) * 100),
  }));
  const diff = 100 - mapped.reduce((acc, s) => acc + s.weightPercent, 0);
  if (diff !== 0) {
    let maxIdx = 0;
    for (let i = 1; i < mapped.length; i++) {
      if (mapped[i].weightPercent > mapped[maxIdx].weightPercent) maxIdx = i;
    }
    mapped[maxIdx].weightPercent += diff;
  }
  return mapped;
}

export const CustomBlueprintModal: React.FC<CustomBlueprintModalProps> = ({
  geminiApiKey,
  onRequestApiKeySetup,
  onClose,
  onSaveBlueprint,
}) => {
  const [title, setTitle] = useState('');
  const [board, setBoard] = useState('FGV');
  const [categoryTrack, setCategoryTrack] = useState<StudyCategoryTrack>('outros');
  const [questionFormat, setQuestionFormat] =
    useState<QuestionFormat>('multiple_choice_5');
  const [penaltyFactor, setPenaltyFactor] = useState<number>(0);
  const [maxScore, setMaxScore] = useState<number>(100);
  const [passingScore, setPassingScore] = useState<number>(60);
  const [hasEssay, setHasEssay] = useState<boolean>(true);
  const [errors, setErrors] = useState<string[]>([]);

  // Extrator automático de edital via IA
  const [showAiExtractor, setShowAiExtractor] = useState<boolean>(true);
  const [rawEditalExcerpt, setRawEditalExcerpt] = useState<string>('');
  const [isExtractingAi, setIsExtractingAi] = useState<boolean>(false);

  const [subjects, setSubjects] = useState<DraftSubject[]>([
    {
      name: 'Língua Portuguesa',
      weightPercent: 40,
      topicsCsv: 'Interpretação de Textos, Sintaxe e Reescrita, Pontuação e Crase',
    },
    {
      name: 'Conhecimentos Específicos',
      weightPercent: 60,
      topicsCsv: 'Direito Constitucional, Direito Administrativo, Legislação Específica',
    },
  ]);

  const totalWeight = subjects.reduce(
    (acc, s) => acc + (Number(s.weightPercent) || 0),
    0
  );

  const handleExtractFromRawEdital = async () => {
    const cleanKey = geminiApiKey.trim();
    const hasCloudSession = Boolean(getCloudAuthSession()?.accessToken);
    if (!hasCloudSession && cleanKey.length <= 12) {
      onRequestApiKeySetup();
      setErrors(['Entre na sua conta em "BD & RAG" (Gateway Seguro) ou configure uma chave API Gemini local para extrair editais automaticamente.']);
      return;
    }
    if (rawEditalExcerpt.trim().length < 25) {
      setErrors(['Cole um trecho maior do quadro de provas/conteúdo programático do edital.']);
      return;
    }

    setErrors([]);
    setIsExtractingAi(true);

    const prompt = `Você é especialista em estruturação matemática de editais de concursos e exames.
Extraia do texto bruto abaixo os parâmetros do exame, calculando a proporção percentual exata das disciplinas (somando 100).

Retorne ESTRITAMENTE este JSON válido:
{
  "title": "Órgão — Cargo",
  "board": "Nome da Banca",
  "categoryTrack": "policial | tribunais_juridico | fiscal_bancario | administrativo_previdenciario | enem_vestibular | certificacoes_ti | outros",
  "questionFormat": "true_false_penalty | multiple_choice_5 | multiple_choice_4",
  "penaltyFactor": 0,
  "maxScore": 100,
  "passingScore": 60,
  "hasEssay": true,
  "subjects": [
    {"name": "Nome da Disciplina", "weightPercent": 50, "syllabusTopics": ["Tópico 1", "Tópico 2"]}
  ]
}

TEXTO BRUTO DO EDITAL:
"""
${rawEditalExcerpt.slice(0, 28_000)}
"""`;

    try {
      const { rawResponseData } = await invokeGeminiSecure({
        parts: [{ text: prompt }],
        models: CANDIDATE_GEMINI_MODELS,
        temperature: 0.15,
        responseMimeType: 'application/json',
        timeoutMs: 25000,
        fallbackApiKey: cleanKey,
      });

      const data = rawResponseData as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const txt = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '')
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      const parsed = txt ? (JSON.parse(txt) as Record<string, unknown>) : null;

      if (!parsed) {
        throw new Error('Não foi possível interpretar o texto do edital no momento.');
      }

      if (typeof parsed.title === 'string') setTitle(parsed.title);
      if (typeof parsed.board === 'string') setBoard(parsed.board);
      if (typeof parsed.categoryTrack === 'string') {
        setCategoryTrack(parsed.categoryTrack as StudyCategoryTrack);
      }
      if (typeof parsed.questionFormat === 'string') {
        setQuestionFormat(parsed.questionFormat as QuestionFormat);
      }
      if (typeof parsed.penaltyFactor === 'number') setPenaltyFactor(parsed.penaltyFactor);
      if (typeof parsed.maxScore === 'number') setMaxScore(parsed.maxScore);
      if (typeof parsed.passingScore === 'number') setPassingScore(parsed.passingScore);
      if (typeof parsed.hasEssay === 'boolean') setHasEssay(parsed.hasEssay);

      if (Array.isArray(parsed.subjects) && parsed.subjects.length > 0) {
        const extractedSubjs: DraftSubject[] = (
          parsed.subjects as Array<{
            name?: string;
            weightPercent?: number;
            syllabusTopics?: string[];
          }>
        ).map((s) => ({
          name: String(s.name || 'Disciplina').trim(),
          weightPercent: Number(s.weightPercent) || 10,
          topicsCsv: Array.isArray(s.syllabusTopics)
            ? s.syllabusTopics.join(', ')
            : 'Tópicos Gerais',
        }));
        setSubjects(normalizeDraftWeightsTo100(extractedSubjs));
      }

      setRawEditalExcerpt('');
      setShowAiExtractor(false);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : String(err)]);
    } finally {
      setIsExtractingAi(false);
    }
  };

  const handleFormatChange = (fmt: QuestionFormat) => {
    setQuestionFormat(fmt);
    if (fmt === 'true_false_penalty' && penaltyFactor === 0) {
      setPenaltyFactor(1.0);
    } else if (fmt !== 'true_false_penalty') {
      setPenaltyFactor(0);
    }
  };

  const handleAddSubject = () => {
    setSubjects((prev) => [
      ...prev,
      { name: '', weightPercent: 0, topicsCsv: '' },
    ]);
  };

  const handleRemoveSubject = (idx: number) => {
    if (subjects.length <= 1) return;
    setSubjects((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubjectChange = (
    idx: number,
    field: keyof DraftSubject,
    val: string | number
  ) => {
    setSubjects((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, [field]: val } : s))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const bpId = `${slugifyId(title || 'concurso')}-${Date.now().toString(36).slice(-4)}`;

    const builtSubjects: ExamSubject[] = subjects.map((s, idx) => ({
      id: `${slugifyId(s.name || 'mat')}-${idx + 1}`,
      name: s.name.trim(),
      weightPercent: Number(s.weightPercent) || 0,
      syllabusTopics: s.topicsCsv
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    }));

    const blueprint: ExamBlueprint = {
      id: bpId,
      title: title.trim(),
      board: board.trim(),
      categoryTrack,
      questionFormat,
      penaltyFactor: Number(penaltyFactor) || 0,
      scoringScale: {
        min: 0,
        max: Number(maxScore) || 100,
        passingScore: Number(passingScore) || 60,
      },
      hasEssay,
      essayRubric: hasEssay
        ? [
            'Apresentação, estrutura dissertativa e coesão',
            'Domínio técnico do tema proposto conforme a banca',
            'Correção gramatical e norma culta',
          ]
        : undefined,
      subjects: builtSubjects,
    };

    const result = onSaveBlueprint(blueprint);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#161F30] border border-[#24324D] rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl my-8">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-white">
              Cadastrar ou Extrair Novo Estudo / Concurso
            </h3>
            <p className="text-xs text-slate-400">
              Cole o texto bruto de qualquer edital para montagem automática com IA ou configure abaixo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* EXTRATOR AUTOMÁTICO DE EDITAL POR IA */}
        <div className="bg-[#0B0F17] border border-purple-500/35 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-purple-300 flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5" />
              <span>Montar Automaticamente a partir do Texto do Edital (IA)</span>
            </span>
            <button
              type="button"
              onClick={() => setShowAiExtractor((s) => !s)}
              className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
            >
              {showAiExtractor ? 'Ocultar' : 'Abrir Extrator'}
            </button>
          </div>

          {showAiExtractor && (
            <div className="space-y-2">
              <textarea
                rows={3}
                value={rawEditalExcerpt}
                onChange={(e) => setRawEditalExcerpt(e.target.value)}
                placeholder="Cole aqui o quadro de provas e conteúdo programático copiados do PDF do edital (qualquer concurso, vestibular, OAB ou certificação)..."
                className="w-full p-2.5 rounded-lg bg-[#161F30] border border-[#24324D] text-xs text-slate-100 focus:outline-none focus:border-purple-500"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isExtractingAi || rawEditalExcerpt.trim().length < 25}
                  onClick={handleExtractFromRawEdital}
                  className="px-3.5 py-1.5 rounded-lg bg-purple-500 hover:bg-purple-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${isExtractingAi ? 'animate-spin' : ''}`} />
                  <span>
                    {isExtractingAi
                      ? 'Calculando pesos (100%) e tópicos...'
                      : 'Extrair e Preencher com Gemini AI'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {errors.length > 0 && (
          <div className="bg-red-500/15 border border-red-500/40 rounded-xl p-3 space-y-1">
            {errors.map((err, i) => (
              <div key={i} className="text-xs text-red-200 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span>{err}</span>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Nome do Concurso / Exame
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: INSS — Técnico"
                className="w-full px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Banca Examinadora
              </label>
              <input
                type="text"
                required
                value={board}
                onChange={(e) => setBoard(e.target.value)}
                placeholder="Ex.: Cebraspe, FGV, Cesgranrio"
                className="w-full px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Trilha de Estudo
              </label>
              <select
                value={categoryTrack}
                onChange={(e) => setCategoryTrack(e.target.value as StudyCategoryTrack)}
                className="w-full px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white cursor-pointer"
              >
                <option value="policial">Carreiras Policiais</option>
                <option value="tribunais_juridico">Tribunais, Jurídico & OAB</option>
                <option value="fiscal_bancario">Fiscais, Controle & Bancárias</option>
                <option value="administrativo_previdenciario">Administrativo & INSS</option>
                <option value="enem_vestibular">ENEM & Vestibulares</option>
                <option value="certificacoes_ti">Certificações TI & Cloud</option>
                <option value="outros">Outros Estudos</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="col-span-2">
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Formato da Prova (TRI c_i)
              </label>
              <select
                value={questionFormat}
                onChange={(e) => handleFormatChange(e.target.value as QuestionFormat)}
                className="w-full px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white cursor-pointer"
              >
                <option value="true_false_penalty">Certo / Errado (c=0.50)</option>
                <option value="multiple_choice_5">Múltipla Escolha 5 Opções A-E (c=0.20)</option>
                <option value="multiple_choice_4">Múltipla Escolha 4 Opções A-D (c=0.25)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Penalidade Erro
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={penaltyFactor}
                onChange={(e) => setPenaltyFactor(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Corte / Máx
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  value={passingScore}
                  onChange={(e) => setPassingScore(Number(e.target.value))}
                  className="w-1/2 px-2 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white"
                />
                <input
                  type="number"
                  value={maxScore}
                  onChange={(e) => setMaxScore(Number(e.target.value))}
                  className="w-1/2 px-2 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs text-white"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="hasEssayChk"
              type="checkbox"
              checked={hasEssay}
              onChange={(e) => setHasEssay(e.target.checked)}
              className="accent-amber-500 cursor-pointer"
            />
            <label htmlFor="hasEssayChk" className="text-xs text-slate-300 cursor-pointer">
              Possui Prova Discursiva / Redação (Computador ou Folha Manuscrita)
            </label>
          </div>

          {/* DISCIPLINAS E PESOS */}
          <div className="space-y-2.5 pt-2 border-t border-[#24324D]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-white">
                Disciplinas e Tópicos-Chave do Edital
              </span>
              <div className="flex items-center gap-2">
                {Math.abs(totalWeight - 100) > 0.01 && (
                  <button
                    type="button"
                    onClick={() => setSubjects(normalizeDraftWeightsTo100(subjects))}
                    className="text-[11px] font-bold text-purple-300 hover:underline cursor-pointer"
                  >
                    Auto-ajustar p/ 100%
                  </button>
                )}
                <span
                  className={`text-xs font-mono font-bold ${
                    Math.abs(totalWeight - 100) <= 0.01 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  Soma: {totalWeight}% / 100%
                </span>
              </div>
            </div>

            <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
              {subjects.map((subj, idx) => (
                <div
                  key={idx}
                  className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      value={subj.name}
                      onChange={(e) => handleSubjectChange(idx, 'name', e.target.value)}
                      placeholder="Nome da Disciplina"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#161F30] border border-[#24324D] text-xs text-white"
                    />
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="1"
                        max="100"
                        required
                        value={subj.weightPercent}
                        onChange={(e) =>
                          handleSubjectChange(idx, 'weightPercent', Number(e.target.value))
                        }
                        className="w-16 px-2 py-1.5 rounded-lg bg-[#161F30] border border-[#24324D] text-xs text-white text-right"
                      />
                      <span className="text-xs text-slate-400">%</span>
                    </div>
                    {subjects.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSubject(idx)}
                        className="p-1.5 text-slate-400 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    required
                    value={subj.topicsCsv}
                    onChange={(e) => handleSubjectChange(idx, 'topicsCsv', e.target.value)}
                    placeholder="Tópicos separados por vírgula"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#161F30] border border-[#24324D] text-xs text-slate-200"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddSubject}
              className="px-3 py-1.5 rounded-xl bg-[#0B0F17] border border-[#24324D] hover:border-amber-500/50 text-xs font-bold text-amber-300 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar Disciplina</span>
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs font-bold text-slate-300 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B0F17] text-xs font-black cursor-pointer"
            >
              Validar e Ativar Concurso
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
