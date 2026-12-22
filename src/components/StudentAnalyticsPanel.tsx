import React, { useMemo } from 'react';
import { BarChart3, Clock, TrendingUp } from 'lucide-react';
import type { ExamBlueprint } from '../types/examBlueprint.ts';
import type { AttemptTelemetry } from '../types/telemetry.ts';
import type { SubjectCognitiveState } from '../engine/decisionEngine.ts';
import {
  type BehavioralQuadrant,
  diagnoseSingleAttempt,
} from '../engine/behavioralAndMemory.ts';
import {
  type CollectiveCalibrationMap,
  applyCollectiveCalibrationToAttempt,
} from '../engine/collectiveCalibrator.ts';

export interface StudentAnalyticsPanelProps {
  blueprint: ExamBlueprint;
  attempts: AttemptTelemetry[];
  subjectStates: SubjectCognitiveState[];
  calibrationMap: CollectiveCalibrationMap;
}

interface ScorePoint {
  label: string;
  score: number;
  correct: number;
  wrong: number;
  blank: number;
}

const QUADRANT_META: Array<{
  key: 'solid' | 'fragile' | 'trap' | 'gap' | 'rushed' | 'blank';
  label: string;
  color: string;
  match: BehavioralQuadrant[];
}> = [
  {
    key: 'solid',
    label: 'Domínio Sólido',
    color: '#10B981',
    match: ['solid_mastery', 'consolidated_with_effort'],
  },
  {
    key: 'fragile',
    label: 'Acerto Frágil (Hesitação)',
    color: '#F59E0B',
    match: ['fragile_guess_or_elimination'],
  },
  {
    key: 'blank',
    label: 'Em Branco (Estratégico)',
    color: '#64748B',
    match: ['strategic_blank'],
  },
  {
    key: 'trap',
    label: 'Queda em Pegadinha',
    color: '#A855F7',
    match: ['misconception_or_trap'],
  },
  {
    key: 'rushed',
    label: 'Erro por Pressa',
    color: '#FB7185',
    match: ['rushed_attention_error'],
  },
  {
    key: 'gap',
    label: 'Lacuna Conceitual',
    color: '#EF4444',
    match: ['deep_conceptual_gap'],
  },
];

/**
 * Painel Gráfico Visual do Aluno (Zero dependências pesadas — SVG puro e responsivo):
 * 1. Curva de Evolução da Nota Projetada vs. Nota de Corte Oficial
 * 2. Radar Cognitivo / Barras Comparativas: Domínio TRI (norm θ_k) vs. Retenção Ebbinghaus (R_k)
 * 3. Distribuição dos Perfis Comportamentais (tempo τ_i e hesitação η_i)
 */
export const StudentAnalyticsPanel: React.FC<StudentAnalyticsPanelProps> = ({
  blueprint,
  attempts,
  subjectStates,
  calibrationMap,
}) => {
  const bpAttempts = useMemo(
    () =>
      attempts
        .filter((a) => a.blueprintId === blueprint.id)
        .sort((a, b) => a.timestamp - b.timestamp),
    [attempts, blueprint.id]
  );

  // 1. Série temporal de evolução da nota oficial em janelas acumuladas de até 6 questões
  const scoreSeries = useMemo<ScorePoint[]>(() => {
    if (bpAttempts.length === 0) return [];
    const { min, max } = blueprint.scoringScale;
    const chunkSize = bpAttempts.length > 36 ? 12 : 6;
    const points: ScorePoint[] = [];

    for (let i = 0; i < bpAttempts.length; i += chunkSize) {
      const slice = bpAttempts.slice(0, i + chunkSize);
      let c = 0;
      let w = 0;
      let b = 0;
      for (const att of slice) {
        if (att.isCorrect === true) c++;
        else if (att.isCorrect === false) w++;
        else b++;
      }
      const net = Math.max(0, c - w * blueprint.penaltyFactor);
      const scaled = Number((min + (net / slice.length) * (max - min)).toFixed(1));
      points.push({
        label: `B${Math.floor(i / chunkSize) + 1}`,
        score: scaled,
        correct: c,
        wrong: w,
        blank: b,
      });
    }
    return points.slice(-10);
  }, [bpAttempts, blueprint.scoringScale, blueprint.penaltyFactor]);

  // 2. Distribuição comportamental calibrada com os fatores coletivos (gamma_t)
  const quadrantDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of QUADRANT_META) counts[m.key] = 0;

    for (const rawAtt of bpAttempts) {
      const { calibratedAttempt, timeMultiplierGamma } =
        applyCollectiveCalibrationToAttempt(rawAtt, calibrationMap);
      const diag = diagnoseSingleAttempt(calibratedAttempt, timeMultiplierGamma);
      const bucket = QUADRANT_META.find((m) => m.match.includes(diag.quadrant));
      if (bucket) counts[bucket.key] += 1;
    }
    return counts;
  }, [bpAttempts, calibrationMap]);

  if (bpAttempts.length === 0) {
    return null;
  }

  // Geometria SVG da Curva de Evolução
  const chartW = 520;
  const chartH = 190;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const { min: scaleMin, max: scaleMax, passingScore } = blueprint.scoringScale;
  const scaleSpan = Math.max(1, scaleMax - scaleMin);

  const yForScore = (val: number) =>
    padT + plotH - ((Math.max(scaleMin, Math.min(scaleMax, val)) - scaleMin) / scaleSpan) * plotH;

  const xForIndex = (idx: number) =>
    scoreSeries.length <= 1
      ? padL + plotW / 2
      : padL + (idx / (scoreSeries.length - 1)) * plotW;

  const linePath = scoreSeries
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xForIndex(idx).toFixed(1)} ${yForScore(p.score).toFixed(1)}`)
    .join(' ');

  const areaPath =
    scoreSeries.length >= 2
      ? `${linePath} L ${xForIndex(scoreSeries.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xForIndex(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const passingY = yForScore(passingScore);

  return (
    <section className="bg-[#161F30] border border-[#24324D] rounded-2xl p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-black text-white">
            Painel Gráfico de Evolução & Radar Cognitivo
          </h2>
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          {bpAttempts.length} tentativa(s) analisada(s) em {blueprint.board}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* GRÁFICO 1: CURVA DE EVOLUÇÃO DA NOTA LÍQUIDA VS. NOTA DE CORTE */}
        <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-200 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              <span>Evolução da Nota Projetada</span>
            </span>
            <span className="text-[11px] text-amber-300 font-mono">
              --- Corte: {passingScore}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-44 overflow-visible"
            role="img"
            aria-label="Gráfico de evolução da nota oficial"
          >
            {/* Linhas de grade horizontais */}
            {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
              const val = Math.round(scaleMin + pct * scaleSpan);
              const y = yForScore(val);
              return (
                <g key={pct}>
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={y}
                    y2={y}
                    stroke="#1E293B"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fill="#64748B"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Linha tracejada da Nota de Corte */}
            <line
              x1={padL}
              x2={chartW - padR}
              y1={passingY}
              y2={passingY}
              stroke="#F59E0B"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />

            {/* Área sombreada */}
            {areaPath && (
              <path d={areaPath} fill="url(#scoreGrad1Conc)" opacity="0.28" />
            )}

            <defs>
              <linearGradient id="scoreGrad1Conc" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Curva principal */}
            {scoreSeries.length >= 2 && (
              <path
                d={linePath}
                fill="none"
                stroke="#10B981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Pontos e rótulos */}
            {scoreSeries.map((pt, idx) => {
              const cx = xForIndex(idx);
              const cy = yForScore(pt.score);
              return (
                <g key={pt.label}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="4.5"
                    fill={pt.score >= passingScore ? '#10B981' : '#F59E0B'}
                    stroke="#0B0F17"
                    strokeWidth="1.5"
                  >
                    <title>
                      {pt.label}: {pt.score}/{scaleMax} ({pt.correct}C • {pt.wrong}E • {pt.blank}B)
                    </title>
                  </circle>
                  <text
                    x={cx}
                    y={chartH - 8}
                    textAnchor="middle"
                    fill="#94A3B8"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {pt.label}
                  </text>
                  <text
                    x={cx}
                    y={cy - 9}
                    textAnchor="middle"
                    fill="#E2E8F0"
                    fontSize="9.5"
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {pt.score}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* GRÁFICO 2: DOMÍNIO TRI (%) VS. RETENÇÃO EBBINGHAUS (%) POR DISCIPLINA */}
        <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-200 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-purple-400" />
              <span>Domínio TRI vs. Retenção de Memória</span>
            </span>
            <div className="flex items-center gap-3 text-[10px] font-bold">
              <span className="flex items-center gap-1 text-emerald-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                Domínio θ
              </span>
              <span className="flex items-center gap-1 text-purple-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-purple-500 inline-block" />
                Retenção R(t)
              </span>
            </div>
          </div>

          <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
            {subjectStates.map((st) => {
              const masteryPct = Math.round(st.normalizedMastery * 100);
              const retentionPct = st.answeredCount > 0 ? Math.round(st.retentionR * 100) : 0;
              return (
                <div key={st.subjectId} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-200 font-semibold truncate max-w-[65%]">
                      {st.subjectName}
                    </span>
                    <span className="font-mono text-slate-400">
                      <strong className="text-emerald-300">{masteryPct}%</strong> /{' '}
                      <strong className={retentionPct < 75 && st.answeredCount > 0 ? 'text-amber-300' : 'text-purple-300'}>
                        {retentionPct}%
                      </strong>
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-[#161F30] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-300"
                        style={{ width: `${masteryPct}%` }}
                      />
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#161F30] overflow-hidden relative">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          retentionPct < 75 && st.answeredCount > 0
                            ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                            : 'bg-gradient-to-r from-purple-500 to-indigo-400'
                        }`}
                        style={{ width: `${retentionPct}%` }}
                      />
                      {/* Marcador vertical do limiar Ebbinghaus 75% */}
                      <span
                        title="Limiar de revisão Ebbinghaus (75%)"
                        className="absolute top-0 bottom-0 w-px bg-amber-300/70"
                        style={{ left: '75%' }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* BARRA EMPILHADA: PERFIL COMPORTAMENTAL (4+ QUADRANTES) */}
      <div className="bg-[#0B0F17] border border-[#24324D] rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-200">
            Distribuição Comportamental (Tempo τ_i & Hesitação η_i)
          </span>
          <span className="text-[11px] text-slate-400">
            Separa domínio sólido de acerto por chute/hesitação
          </span>
        </div>

        <div className="w-full h-3.5 rounded-full overflow-hidden flex bg-[#161F30]">
          {QUADRANT_META.map((m) => {
            const count = quadrantDistribution[m.key] || 0;
            if (count === 0) return null;
            const pct = (count / bpAttempts.length) * 100;
            return (
              <div
                key={m.key}
                title={`${m.label}: ${count} (${Math.round(pct)}%)`}
                style={{ width: `${pct}%`, backgroundColor: m.color }}
                className="h-full transition-all duration-300"
              />
            );
          })}
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px]">
          {QUADRANT_META.map((m) => {
            const count = quadrantDistribution[m.key] || 0;
            if (count === 0) return null;
            const pct = Math.round((count / bpAttempts.length) * 100);
            return (
              <span key={m.key} className="flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2.5 h-2.5 rounded-sm inline-block shrink-0"
                  style={{ backgroundColor: m.color }}
                />
                <span>
                  {m.label}: <strong className="text-white">{count}</strong> ({pct}%)
                </span>
              </span>
            );
          })}
        </div>
      </div>
    </section>
  );
};
