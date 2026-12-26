/**
 * Gera os casos de paridade executando o motor ORIGINAL em TypeScript.
 * Uso (na raiz do repositório): node v2/api/test/golden/generate.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESET_BLUEPRINTS } from '../../../../src/data/presets.ts';
import { evaluateCognitiveProfileAndPlanBatch } from '../../../../src/engine/decisionEngine.ts';
import { buildAdaptiveReviewCards } from '../../../../src/engine/spacedReviewCards.ts';
import { buildCollectiveCalibrationMap } from '../../../../src/engine/collectiveCalibrator.ts';

let seed = 20261226;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
const NOW = 1_798_000_000_000;

const cases = Array.from({ length: 30 }, (_, i) => {
  const bp = PRESET_BLUEPRINTS[i % PRESET_BLUEPRINTS.length];
  const attempts = Array.from({ length: Math.floor(rnd() * 40) }, (_, j) => {
    const s = pick(bp.subjects);
    const r = rnd();
    return {
      questionId: `q${j}`,
      blueprintId: bp.id,
      subjectId: s.id,
      topic: pick(s.syllabusTopics),
      keywords: [`k${Math.floor(rnd() * 12)}`, `k${Math.floor(rnd() * 12)}`],
      difficultyB: Number((rnd() * 4 - 2).toFixed(3)),
      discriminationA: Number((0.5 + rnd() * 1.5).toFixed(3)),
      guessingC: bp.questionFormat === 'true_false_penalty' ? 0.5 : 0.25,
      wordCount: Math.floor(10 + rnd() * 150),
      timeSpentSeconds: Number((2 + rnd() * 160).toFixed(2)),
      optionSwitches: Math.floor(rnd() * 4),
      selectedOptionIds: [],
      isCorrect: r < 0.5 ? true : r < 0.85 ? false : null,
      timestamp: NOW - Math.floor(rnd() * 20 * 86_400_000),
    };
  });
  const stats =
    i % 3 === 0
      ? bp.subjects.map((s) => ({
          subjectId: s.id,
          topic: s.syllabusTopics[0],
          totalAttempts: 40,
          answeredAttempts: Math.floor(rnd() * 40),
          empiricalAccuracy: Number(rnd().toFixed(3)),
          meanPriorB: Number((rnd() * 2 - 1).toFixed(3)),
          meanDiscriminationA: 1.2,
          meanGuessingC: 0.25,
          medianTimeSeconds: Number((10 + rnd() * 90).toFixed(2)),
          meanWordCount: 45,
          avgOptionSwitches: 0.5,
        }))
      : [];
  const cal = buildCollectiveCalibrationMap(stats);
  // Lotes < 3 ficam fora: o original planeja questões a mais nesse caso (corrigido no Elixir).
  const batchSize = 3 + Math.floor(rnd() * 13);
  const { weightsUsed: _w, ...report } = evaluateCognitiveProfileAndPlanBatch(bp, attempts, batchSize, NOW, cal);
  const cards = buildAdaptiveReviewCards(bp, [], attempts, 12, NOW, cal).map((c) => ({
    id: c.id,
    category: c.category,
    urgencyScore: c.urgencyScore,
    quadrant: c.quadrant,
    retentionPercent: c.retentionPercent,
    hoursUntilReviewDue: c.hoursUntilReviewDue,
    badgeLabel: c.badgeLabel,
  }));
  return { blueprint: bp, attempts, stats, batchSize, now: NOW, report: { subjectStates: report.subjectStates, nextBatchPlan: report.nextBatchPlan }, cards };
});

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'engine_cases.json');
fs.writeFileSync(out, JSON.stringify(cases));
console.log(`${cases.length} casos → ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
