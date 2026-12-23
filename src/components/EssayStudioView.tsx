import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Keyboard,
  PenTool,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { ExamBlueprint } from '../types/examBlueprint.ts';
import type { AttemptTelemetry } from '../types/telemetry.ts';
import {
  type EssayEvaluationReport,
  type EssaySubmissionModality,
  type EssayTopicProposal,
  type HandwritingTranscriptionResult,
  convertEssayEvaluationToTelemetry,
  evaluateConfirmedEssay,
  generateEssayProposal,
  transcribeHandwrittenEssayImage,
} from '../services/essayMultimodalService.ts';
import { getCloudAuthSession } from '../services/cloudSyncService.ts';

export interface EssayStudioViewProps {
  apiKey: string;
  blueprint: ExamBlueprint;
  prioritySubjectId?: string;
  onRequestApiKeySetup: () => void;
  onRecordEssayTelemetry: (telemetryItems: AttemptTelemetry[]) => void;
  onBackHome: () => void;
}

// Média oficial de ~65 caracteres por linha em folha pautada padrão Cebraspe/FGV
const CHARS_PER_STANDARD_ESSAY_LINE = 65;

function estimateOfficialLinesFromTypedText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;

  // Calcula linha a linha: cada parágrafo ocupa ceil(chars / 65) linhas da folha pautada
  const paragraphs = trimmed.split(/\r?\n/);
  let totalLines = 0;
  for (const p of paragraphs) {
    const len = p.trim().length;
    if (len === 0) continue;
    totalLines += Math.max(1, Math.ceil(len / CHARS_PER_STANDARD_ESSAY_LINE));
  }
  return totalLines;
}

function formatWritingClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB
const MIN_IMAGE_DIM = 600; // Mínimo 600x600px para leitura óptica confiável de caligrafia

/**
 * Valida critérios objetivos da foto ANTES de enviar ao Gemini Multimodal:
 * - Tipo de arquivo (JPG/PNG/WEBP) e tamanho máximo (12 MB)
 * - Resolução mínima (600x600px)
 * - Luminosidade média (rejeita fotos muito escuras < 42 ou estouradas > 246)
 * - Contraste (desvio padrão mínimo >= 20 para garantir tinta legível sobre o papel)
 * Redimensiona em memória (máx 1600px, JPEG 0.82) e descarta o arquivo bruto após transcrição.
 */
function compressImageFileToBase64(
  file: File
): Promise<{
  base64NoPrefix: string;
  previewDataUrl: string;
  mimeType: string;
  qualityReport: { width: number; height: number; brightness: number; contrast: number };
}> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
      reject(
        new Error(
          'Formato inválido. Envie uma foto da redação manuscrita em JPG, PNG ou WEBP.'
        )
      );
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(
        new Error(
          'Arquivo acima do limite de 12 MB. Reduza o tamanho da imagem antes de enviar.'
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido ou corrompido.'));
      img.onload = () => {
        if (img.naturalWidth < MIN_IMAGE_DIM || img.naturalHeight < MIN_IMAGE_DIM) {
          reject(
            new Error(
              `Resolução muito baixa (${img.naturalWidth}×${img.naturalHeight}px). Use uma foto de pelo menos ${MIN_IMAGE_DIM}×${MIN_IMAGE_DIM}px para leitura precisa.`
            )
          );
          return;
        }

        const MAX_DIM = 1600;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D indisponível no navegador.'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        // Amostragem leve para medir luminosidade e contraste da tinta sobre o papel
        const sampleW = Math.min(160, width);
        const sampleH = Math.min(160, height);
        const sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = sampleW;
        sampleCanvas.height = sampleH;
        const sCtx = sampleCanvas.getContext('2d');
        let brightness = 150;
        let contrast = 45;

        if (sCtx) {
          sCtx.drawImage(canvas, 0, 0, sampleW, sampleH);
          const pixels = sCtx.getImageData(0, 0, sampleW, sampleH).data;
          let sum = 0;
          let sumSq = 0;
          const count = pixels.length / 4;
          for (let i = 0; i < pixels.length; i += 4) {
            const lum = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
            sum += lum;
            sumSq += lum * lum;
          }
          brightness = Math.round(sum / Math.max(1, count));
          const variance = Math.max(0, sumSq / Math.max(1, count) - brightness * brightness);
          contrast = Math.round(Math.sqrt(variance));

          if (brightness < 42) {
            reject(
              new Error(
                'Foto muito escura para transcrição confiável. Fotografe em ambiente bem iluminado e sem sombras.'
              )
            );
            return;
          }
          if (brightness > 246) {
            reject(
              new Error(
                'Foto excessivamente clara / estourada (excesso de flash). Tire outra sem flash direto.'
              )
            );
            return;
          }
          if (contrast < 18) {
            reject(
              new Error(
                'Baixo contraste detectado (folha sem nitidez ou caneta muito clara). Use caneta preta ou azul escura e foque bem a câmera.'
              )
            );
            return;
          }
        }

        const mimeType = 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, 0.82);
        const base64NoPrefix = dataUrl.split(',')[1] || '';
        resolve({
          base64NoPrefix,
          previewDataUrl: dataUrl,
          mimeType,
          qualityReport: { width, height, brightness, contrast },
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const EssayStudioView: React.FC<EssayStudioViewProps> = ({
  apiKey,
  blueprint,
  prioritySubjectId,
  onRequestApiKeySetup,
  onRecordEssayTelemetry,
  onBackHome,
}) => {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    prioritySubjectId || blueprint.subjects[0]?.id || ''
  );
  const [modality, setModality] = useState<EssaySubmissionModality>('typed');
  const [strictExamTyping, setStrictExamTyping] = useState<boolean>(true);

  const [proposal, setProposal] = useState<EssayTopicProposal | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const [ocrResult, setOcrResult] = useState<HandwritingTranscriptionResult | null>(null);

  // Textos separados por modalidade para o aluno poder alternar sem perder rascunho
  const [handwrittenText, setHandwrittenText] = useState<string>('');
  const [handwrittenLines, setHandwrittenLines] = useState<number>(20);
  const [typedText, setTypedText] = useState<string>('');
  const [typingElapsedSeconds, setTypingElapsedSeconds] = useState<number>(0);

  const [evaluation, setEvaluation] = useState<EssayEvaluationReport | null>(null);
  const [injectedTelemetryCount, setInjectedTelemetryCount] = useState<number>(0);
  const [busyMessage, setBusyMessage] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Cronômetro discreto de escrita no modo Computador (congela se já avaliado ou aba oculta)
  useEffect(() => {
    if (!proposal || modality !== 'typed' || Boolean(evaluation)) return;
    const timer = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setTypingElapsedSeconds((prev) => prev + 1);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [proposal, modality, evaluation]);

  const computedTypedLines = useMemo(
    () => estimateOfficialLinesFromTypedText(typedText),
    [typedText]
  );

  const typedWordCount = useMemo(() => {
    const t = typedText.trim();
    return t ? t.split(/\s+/).length : 0;
  }, [typedText]);

  const ensureKey = (): boolean => {
    const hasGatewayAuth = Boolean(getCloudAuthSession()?.accessToken);
    if (hasGatewayAuth || apiKey.trim().length > 12) return true;
    onRequestApiKeySetup();
    setErrorMsg('Entre na sua conta em "BD & RAG" (Gateway Seguro) ou configure uma chave API Gemini local para utilizar o Estúdio de Redação.');
    return false;
  };

  const handleGenerateProposal = async () => {
    if (!ensureKey()) return;
    setErrorMsg('');
    setEvaluation(null);
    setTypingElapsedSeconds(0);
    setBusyMessage(`Elaborando proposta discursiva inédita no padrão ${blueprint.board}...`);

    try {
      const generated = await generateEssayProposal(apiKey, blueprint, selectedSubjectId);
      setProposal(generated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMessage('');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ensureKey()) return;

    setErrorMsg('');
    setEvaluation(null);
    setBusyMessage('Comprimindo foto e executando perícia óptica de caligrafia (σ_OCR)...');

    try {
      const { base64NoPrefix, previewDataUrl, mimeType } =
        await compressImageFileToBase64(file);
      setImagePreviewUrl(previewDataUrl);

      const transcription = await transcribeHandwrittenEssayImage(
        apiKey,
        base64NoPrefix,
        mimeType
      );
      setOcrResult(transcription);
      setHandwrittenText(transcription.transcribedText);
      setHandwrittenLines(transcription.estimatedLineCount);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMessage('');
    }
  };

  const activeTextToGrade = modality === 'typed' ? typedText : handwrittenText;
  const activeLineCount =
    modality === 'typed' ? Math.max(1, computedTypedLines) : handwrittenLines;

  const handleGradeEssay = async () => {
    if (!ensureKey() || !proposal) return;
    if (activeTextToGrade.trim().length < 30) {
      setErrorMsg('O texto está muito curto para avaliação discursiva da banca.');
      return;
    }

    setErrorMsg('');
    setBusyMessage(
      `Avaliando redação (${modality === 'typed' ? 'Digitada no Computador' : 'Manuscrita'}) pela rubrica ${blueprint.board}...`
    );

    try {
      const priorSigma =
        modality === 'typed' ? 0.0 : (ocrResult?.uncertaintySigmaOcr ?? 0.0);

      const report = await evaluateConfirmedEssay(
        apiKey,
        blueprint,
        proposal,
        activeTextToGrade,
        activeLineCount,
        priorSigma,
        modality
      );
      setEvaluation(report);

      const telemetryItems = convertEssayEvaluationToTelemetry(blueprint, proposal, report);
      if (telemetryItems.length > 0) {
        onRecordEssayTelemetry(telemetryItems);
      }
      setInjectedTelemetryCount(telemetryItems.length);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMessage('');
    }
  };

  const minLines = proposal?.minLines ?? 15;
  const maxLines = proposal?.maxLines ?? 30;
  const lineBadgeColor =
    computedTypedLines === 0
      ? 'text-slate-400 border-[#24324D]'
      : computedTypedLines < minLines
        ? 'text-amber-300 border-amber-500/40 bg-amber-500/10'
        : computedTypedLines <= maxLines
          ? 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10'
          : 'text-red-300 border-red-500/40 bg-red-500/10';

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      {/* BARRA SUPERIOR */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-[#161F30] border border-[#24324D] rounded-2xl p-4 shadow-xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="p-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-slate-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black text-white">
                Estúdio de Prova Discursiva & Redação
              </h1>
              <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                {blueprint.board}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Dupla Modalidade: Folha Digital no Computador ou Foto Manuscrita (&sigma;_OCR) &rarr; Rubrica + Loop S_k
            </p>
          </div>
        </div>

        {/* SELETOR RÁPIDO DAS DUAS MODALIDADES */}
        <div className="flex bg-[#0B0F17] p-1 rounded-xl border border-[#24324D] text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setModality('typed');
              setErrorMsg('');
            }}
            className={`px-3 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer transition-all ${
              modality === 'typed'
                ? 'bg-amber-500 text-[#0B0F17]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span>Escrever no Computador</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setModality('handwritten');
              setErrorMsg('');
            }}
            className={`px-3 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer transition-all ${
              modality === 'handwritten'
                ? 'bg-purple-500 text-[#0B0F17]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Folha Manuscrita (Foto)</span>
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="bg-red-500/15 border border-red-500/50 rounded-2xl p-4 flex items-center gap-3 text-xs text-red-200">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {busyMessage && (
        <div className="bg-[#161F30] border border-amber-500/60 rounded-2xl p-4 flex items-center gap-3 text-xs font-bold text-amber-300">
          <Sparkles className="w-4 h-4 animate-spin shrink-0" />
          <span>{busyMessage}</span>
        </div>
      )}

      {/* ETAPA 1: PROPOSTA DE TEMA */}
      <section className="bg-[#161F30] border border-[#24324D] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-400" />
            <span>1. Proposta Discursiva Alinhada ao Edital</span>
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs font-bold text-white cursor-pointer"
            >
              {blueprint.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  Tema em: {s.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={Boolean(busyMessage)}
              onClick={handleGenerateProposal}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>{proposal ? 'Sortear Novo Tema' : 'Gerar Tema da Banca'}</span>
            </button>
          </div>
        </div>

        {proposal ? (
          <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-amber-300">{proposal.title}</h3>
              <span className="text-[11px] font-mono text-slate-400">
                Extensão exigida: {proposal.minLines} a {proposal.maxLines} linhas
              </span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{proposal.motivatingContext}</p>
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                Quesitos Obrigatórios da Banca:
              </div>
              {proposal.commandPrompts.map((cmd, idx) => (
                <div
                  key={idx}
                  className="text-xs text-slate-100 bg-[#161F30] border border-[#24324D] rounded-lg px-3 py-2"
                >
                  {cmd}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            Clique em <strong>"Gerar Tema da Banca"</strong> para abrir uma proposta inédita e redigir no computador ou enviar foto da folha escrita à mão.
          </p>
        )}
      </section>

      {/* ETAPA 2A: MODALIDADE DIGITADA NO COMPUTADOR (FOLHA DIGITAL PAUTADA) */}
      {proposal && modality === 'typed' && (
        <section className="bg-[#161F30] border border-amber-500/35 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-white flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-amber-400" />
                <span>2. Folha Digital no Computador (Incerteza Óptica σ_OCR = 0.00)</span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Contagem automática equivalente à folha oficial (~{CHARS_PER_STANDARD_ESSAY_LINE} caracteres por linha).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {/* Toggle Modo Prova Estrito (desliga corretor ortográfico do navegador e bloqueia colar) */}
              <button
                type="button"
                onClick={() => setStrictExamTyping((s) => !s)}
                title="Desativa corretor automático do navegador e bloqueia Ctrl+V externo para medir sua gramática real"
                className={`px-3 py-1.5 rounded-xl border font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                  strictExamTyping
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#0B0F17] border-[#24324D] text-slate-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{strictExamTyping ? 'Modo Prova Real (Sem Corretor/Cola)' : 'Modo Livre'}</span>
              </button>

              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B0F17] border border-[#24324D] font-mono text-slate-200">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>{formatWritingClock(typingElapsedSeconds)}</span>
              </div>

              <span className={`px-3 py-1.5 rounded-xl border font-mono font-bold ${lineBadgeColor}`}>
                {computedTypedLines} / {maxLines} linhas (mín. {minLines})
              </span>
            </div>
          </div>

          <textarea
            rows={13}
            value={typedText}
            spellCheck={!strictExamTyping}
            autoCorrect={strictExamTyping ? 'off' : 'on'}
            onPaste={(e) => {
              if (strictExamTyping) {
                e.preventDefault();
                setErrorMsg(
                  'Colar texto externo está bloqueado no Modo Prova Real. Desative o botão "Modo Prova Real" caso queira colar um rascunho.'
                );
              }
            }}
            onChange={(e) => {
              if (errorMsg.includes('Colar texto')) setErrorMsg('');
              setTypedText(e.target.value);
            }}
            placeholder="Digite sua dissertação diretamente aqui... No Modo Prova Real, o sublinhado ortográfico do navegador fica desligado para avaliar fielmente seu domínio da norma culta."
            className="w-full p-4 rounded-xl bg-[#0B0F17] border border-[#24324D] text-sm text-slate-100 leading-7 focus:outline-none focus:border-amber-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400 font-mono">
              {typedWordCount} palavras • {typedText.length} caracteres
              {computedTypedLines > maxLines && (
                <span className="text-red-400 font-sans font-bold ml-2">
                  ⚠ Atenção: linhas excedentes a {maxLines} são desconsideradas pela banca!
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={Boolean(busyMessage) || typedText.trim().length < 30}
              onClick={handleGradeEssay}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Entregar Redação Digitada & Atualizar S_k</span>
            </button>
          </div>
        </section>
      )}

      {/* ETAPA 2B: MODALIDADE MANUSCRITA (FOTO + VISÃO MULTIMODAL) */}
      {proposal && modality === 'handwritten' && (
        <section className="bg-[#161F30] border border-purple-500/35 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <Camera className="w-4 h-4 text-purple-300" />
              <span>2. Envio da Folha Manuscrita & Conferência da Transcrição (σ_OCR)</span>
            </h2>

            <label className="px-4 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/40 text-purple-200 text-xs font-black flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Enviar Foto da Redação Manuscrita</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                disabled={Boolean(busyMessage)}
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Critérios obrigatórios de upload manuscrito */}
          <div className="bg-[#0B0F17] border border-purple-500/25 rounded-xl p-3.5 text-xs text-slate-300 space-y-1.5">
            <div className="font-bold text-purple-300 uppercase text-[10px] tracking-wider">
              Critérios obrigatórios para upload da folha manuscrita (verificação automática):
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-300">
              <li>• Formato: <strong>JPG, PNG ou WEBP</strong> (máx. 12 MB)</li>
              <li>• Resolução mínima: <strong>600 × 600 px</strong></li>
              <li>• Caneta <strong>preta ou azul escura</strong> sobre folha pautada</li>
              <li>• Boa iluminação uniforme, sem sombras e sem flash estourado</li>
            </ul>
          </div>

          {ocrResult && (
            <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-bold border ${
                      ocrResult.isLegibleForGrading
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-red-500/15 text-red-300 border-red-500/40'
                    }`}
                  >
                    Legibilidade Física: {Math.round(ocrResult.legibilityScore * 100)}%
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 font-mono">
                    Incerteza Óptica σ_OCR = ±{ocrResult.uncertaintySigmaOcr}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Motor: {ocrResult.modelUsed}
                </span>
              </div>

              <p className="text-xs text-slate-300">{ocrResult.inspectorNotesPtBr}</p>

              {ocrResult.uncertainWords.length > 0 && (
                <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Palavras com dúvida óptica para você conferir no texto abaixo:</strong>{' '}
                    {ocrResult.uncertainWords.join(', ')}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {imagePreviewUrl && (
              <div className="md:col-span-1 bg-[#0B0F17] border border-[#24324D] rounded-xl p-2 flex flex-col items-center justify-center">
                <img
                  src={imagePreviewUrl}
                  alt="Folha manuscrita enviada"
                  className="max-h-72 rounded-lg object-contain"
                />
                <span className="text-[10px] text-slate-500 mt-1.5">
                  Imagem mantida apenas em RAM temporária
                </span>
              </div>
            )}

            <div className={imagePreviewUrl ? 'md:col-span-2 space-y-2.5' : 'md:col-span-3 space-y-2.5'}>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  Transcrição óptica (ajuste apenas falhas de leitura da câmera, mantendo seu texto original):
                </span>
                <div className="flex items-center gap-1.5">
                  <span>Linhas na folha:</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={handwrittenLines}
                    onChange={(e) => setHandwrittenLines(Number(e.target.value) || 1)}
                    className="w-14 px-2 py-1 rounded bg-[#0B0F17] border border-[#24324D] text-white font-mono text-xs text-right"
                  />
                </div>
              </div>

              <textarea
                rows={10}
                value={handwrittenText}
                onChange={(e) => setHandwrittenText(e.target.value)}
                placeholder="Envie a foto da folha escrita à mão no botão roxo acima para preencher a transcrição automática..."
                className="w-full p-3.5 rounded-xl bg-[#0B0F17] border border-[#24324D] text-xs sm:text-sm text-slate-100 leading-relaxed focus:outline-none focus:border-purple-500"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={
                    Boolean(busyMessage) ||
                    handwrittenText.trim().length < 30 ||
                    (ocrResult !== null && !ocrResult.isLegibleForGrading)
                  }
                  onClick={handleGradeEssay}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#0B0F17] text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Corrigir Manuscrita ({blueprint.board}) & Atualizar S_k</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ETAPA 3: LAUDO DA BANCA + RETROALIMENTAÇÃO COGNITIVA */}
      {evaluation && (
        <section className="bg-[#161F30] border border-emerald-500/40 rounded-2xl p-5 space-y-4 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#24324D]">
            <div>
              <span className="text-xs font-black uppercase text-emerald-400">
                Laudo Oficial ({modality === 'typed' ? 'Digitada no Computador' : 'Manuscrita via Foto'}) •{' '}
                {blueprint.board}
              </span>
              <p className="text-xs text-slate-300 mt-0.5">
                Conteúdo Macro: <strong>{evaluation.contentMacroScore}</strong> • Desconto Gramatical:{' '}
                <strong className="text-red-300">-{evaluation.grammarPenaltyDiscount}</strong>
              </p>
            </div>

            <div className="text-right">
              <div className="text-3xl font-black text-white">
                {evaluation.finalScore}{' '}
                <span className="text-sm font-normal text-slate-400">
                  / {evaluation.maxScore}
                </span>
              </div>
              <div className="text-xs font-mono text-amber-300">
                Intervalo de Confiança: ±{evaluation.uncertaintySigmaGrade} pts
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {evaluation.criteriaBreakdown.map((crit, idx) => (
              <div
                key={idx}
                className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-3 space-y-1"
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-white">{crit.criterionName}</span>
                  <span className="font-mono text-emerald-300">
                    {crit.score} / {crit.maxScore}
                  </span>
                </div>
                <p className="text-xs text-slate-300">{crit.feedbackPtBr}</p>
              </div>
            ))}
          </div>

          {evaluation.grammarIssues.length > 0 && (
            <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-3.5 space-y-1.5">
              <div className="text-xs font-black text-red-300">
                Apontamentos Microestruturais / Gramaticais:
              </div>
              {evaluation.grammarIssues.map((issue, i) => (
                <div key={i} className="text-xs text-slate-300">
                  • {issue}
                </div>
              ))}
            </div>
          )}

          <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl p-3.5 space-y-2 text-xs">
            <p className="text-slate-100 leading-relaxed">
              <strong className="text-amber-300">Síntese do Examinador: </strong>
              {evaluation.overallSynthesisPtBr}
            </p>
            <p className="text-emerald-300 font-bold">
              ✓ Loop Cognitivo Fechado: {injectedTelemetryCount} sinal(is) de telemetria injetados
              automaticamente no Vetor S_k e nos Cards de Revisão Espaçada da Home!
            </p>
          </div>
        </section>
      )}
    </div>
  );
};
