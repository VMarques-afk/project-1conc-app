import type { StudyArea } from '../types/mvp.ts';
import { getCloudAuthSession, getCloudConfig } from './cloudSyncService.ts';

export const ONE_DAY_MS = 24 * 60 * 60 * 1000; // Editais e catálogos: 1× por dia
export const FOUR_HOURS_MS = 4 * 60 * 60 * 1000; // Jornal: verificação a cada 4 horas

export interface LiveEditalItem {
  id: string;
  slug: string;
  title: string;
  organ: string;
  board: string;
  examYear: number;
  status: 'Aberto' | 'Previsto' | 'Histórico' | 'Em curadoria';
  categoryTrack: string;
  sourceUrl: string | null;
  requirementsSummary: string | null;
  keySubjects: string[];
  discoveredAt: string;
}

export interface LiveJournalItem {
  id: string;
  normIdentifier: string;
  title: string;
  section: 'Legislação' | 'Editais & Bancas';
  summary: string;
  previousRule: string | null;
  newRule: string;
  officialUrl: string | null;
  publishedAtMs: number;
  tags: string[];
}

interface RawEditalRow {
  id: string;
  slug: string;
  title: string;
  organ: string;
  board: string;
  exam_year: number;
  status: string;
  category_track: string;
  source_url: string | null;
  requirements_summary: string | null;
  blueprint_json?: {
    subjects?: Array<{ name?: string }>;
  } | null;
  discovered_at: string;
}

interface RawAlertRow {
  id: string;
  norm_identifier: string;
  norm_title: string;
  official_url: string | null;
  affected_subject_tags: string[] | null;
  affected_topics: string[] | null;
  change_summary_ptbr: string;
  previous_rule_summary: string | null;
  new_rule_summary: string;
  published_at_ms: number;
}

function tracksForArea(area: StudyArea): string[] {
  switch (area) {
    case 'direito':
      return ['tribunais_juridico', 'administrativo_previdenciario'];
    case 'policial':
      return ['policial'];
    case 'ti':
      return ['certificacoes_ti', 'fiscal_bancario'];
    default:
      return ['policial'];
  }
}

function mapStatus(raw: string): LiveEditalItem['status'] {
  switch (raw) {
    case 'aberto':
      return 'Aberto';
    case 'previsto':
      return 'Previsto';
    case 'em_curadoria':
      return 'Em curadoria';
    default:
      return 'Histórico';
  }
}

function buildHeaders(): HeadersInit {
  const { publishableKey } = getCloudConfig();
  const session = getCloudAuthSession();
  const headers: Record<string, string> = {
    apikey: publishableKey,
    'Content-Type': 'application/json',
  };
  if (session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }
  return headers;
}

function readLocalCache<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalCache<T>(key: string, payload: T): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignora cota de localStorage
  }
}

// ============================================================================
// EDITAIS — Atualização diária (1× a cada 24h)
// ============================================================================
interface CachedEditaisPayload {
  lastCheckedAtMs: number;
  items: LiveEditalItem[];
}

export async function fetchLiveEditaisForArea(
  area: StudyArea,
  forceRefresh = false
): Promise<{
  items: LiveEditalItem[];
  lastCheckedAtMs: number;
  fromCache: boolean;
}> {
  const cacheKey = `1conc_live_editais_v1_${area}`;
  const cached = readLocalCache<CachedEditaisPayload>(cacheKey);
  const now = Date.now();

  if (
    !forceRefresh &&
    cached &&
    now - cached.lastCheckedAtMs < ONE_DAY_MS
  ) {
    return {
      items: cached.items,
      lastCheckedAtMs: cached.lastCheckedAtMs,
      fromCache: true,
    };
  }

  const { projectUrl } = getCloudConfig();
  const tracks = tracksForArea(area);
  const inFilter = `(${tracks.map((t) => `"${t}"`).join(',')})`;
  const url =
    `${projectUrl}/rest/v1/catalog_exam_editais` +
    `?select=id,slug,title,organ,board,exam_year,status,category_track,source_url,requirements_summary,blueprint_json,discovered_at` +
    `&category_track=in.${encodeURIComponent(inFilter)}` +
    `&status=neq.rejeitado` +
    `&order=exam_year.desc,discovered_at.desc`;

  try {
    const res = await fetch(url, { headers: buildHeaders() });
    if (!res.ok) {
      if (cached) {
        return {
          items: cached.items,
          lastCheckedAtMs: cached.lastCheckedAtMs,
          fromCache: true,
        };
      }
      throw new Error(`Falha ao carregar editais (${res.status}).`);
    }

    const rows = (await res.json()) as RawEditalRow[];
    const items: LiveEditalItem[] = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      organ: row.organ,
      board: row.board,
      examYear: row.exam_year,
      status: mapStatus(row.status),
      categoryTrack: row.category_track,
      sourceUrl: row.source_url,
      requirementsSummary: row.requirements_summary,
      keySubjects: Array.isArray(row.blueprint_json?.subjects)
        ? row.blueprint_json.subjects
            .map((s) => s?.name)
            .filter((n): n is string => typeof n === 'string' && n.length > 0)
            .slice(0, 6)
        : [],
      discoveredAt: row.discovered_at,
    }));

    writeLocalCache<CachedEditaisPayload>(cacheKey, {
      lastCheckedAtMs: now,
      items,
    });

    return { items, lastCheckedAtMs: now, fromCache: false };
  } catch (err) {
    if (cached) {
      return {
        items: cached.items,
        lastCheckedAtMs: cached.lastCheckedAtMs,
        fromCache: true,
      };
    }
    throw err;
  }
}

// ============================================================================
// JORNAL DA ÁREA — Verificação a cada 4h (só atualiza se houver novidade)
// ============================================================================
interface CachedJournalPayload {
  lastCheckedAtMs: number;
  lastUpdatedAtMs: number;
  fingerprint: string;
  items: LiveJournalItem[];
}

function areaMatchesAlert(area: StudyArea, row: RawAlertRow): boolean {
  const haystack = [
    row.norm_title,
    row.change_summary_ptbr,
    ...(row.affected_subject_tags ?? []),
    ...(row.affected_topics ?? []),
  ]
    .join(' ')
    .toLowerCase();

  if (area === 'direito') {
    return /direito|constitui|processo|administrativ|penal|civil|tribut|stf|stj|oab|lei|código/.test(
      haystack
    );
  }
  if (area === 'policial') {
    return /penal|processo|polícia|policial|segurança|crime|trânsito|ctb|direito|lei|constitui/.test(
      haystack
    );
  }
  if (area === 'ti') {
    return /tecnologia|digital|dados|lgpd|ciber|segurança|internet|inteligência|lei|marco/.test(
      haystack
    );
  }
  return true;
}

export async function fetchLiveJournalForArea(
  area: StudyArea,
  forceCheck = false
): Promise<{
  items: LiveJournalItem[];
  lastCheckedAtMs: number;
  lastUpdatedAtMs: number;
  hasNewUpdate: boolean;
}> {
  const cacheKey = `1conc_live_journal_v1_${area}`;
  const cached = readLocalCache<CachedJournalPayload>(cacheKey);
  const now = Date.now();

  if (
    !forceCheck &&
    cached &&
    now - cached.lastCheckedAtMs < FOUR_HOURS_MS
  ) {
    return {
      items: cached.items,
      lastCheckedAtMs: cached.lastCheckedAtMs,
      lastUpdatedAtMs: cached.lastUpdatedAtMs,
      hasNewUpdate: false,
    };
  }

  const { projectUrl } = getCloudConfig();
  const alertsUrl =
    `${projectUrl}/rest/v1/legislative_daily_alerts` +
    `?select=id,norm_identifier,norm_title,official_url,affected_subject_tags,affected_topics,change_summary_ptbr,previous_rule_summary,new_rule_summary,published_at_ms` +
    `&order=published_at_ms.desc&limit=30`;

  try {
    const [alertsRes, editaisResult] = await Promise.all([
      fetch(alertsUrl, { headers: buildHeaders() }),
      fetchLiveEditaisForArea(area, false).catch(() => ({
        items: [] as LiveEditalItem[],
        lastCheckedAtMs: now,
        fromCache: true,
      })),
    ]);

    if (!alertsRes.ok) {
      if (cached) {
        return {
          items: cached.items,
          lastCheckedAtMs: cached.lastCheckedAtMs,
          lastUpdatedAtMs: cached.lastUpdatedAtMs,
          hasNewUpdate: false,
        };
      }
      throw new Error(`Falha ao carregar atualizações (${alertsRes.status}).`);
    }

    const alertRows = (await alertsRes.json()) as RawAlertRow[];
    const relevantAlerts = alertRows.filter((row) => areaMatchesAlert(area, row));

    const alertItems: LiveJournalItem[] = relevantAlerts.map((row) => ({
      id: row.id,
      normIdentifier: row.norm_identifier,
      title: row.norm_title,
      section: 'Legislação',
      summary: row.change_summary_ptbr,
      previousRule: row.previous_rule_summary,
      newRule: row.new_rule_summary,
      officialUrl: row.official_url,
      publishedAtMs: Number(row.published_at_ms) || now,
      tags: (row.affected_subject_tags ?? []).slice(0, 4),
    }));

    const editalItems: LiveJournalItem[] = editaisResult.items.slice(0, 6).map((ed) => {
      const ts = Date.parse(ed.discoveredAt) || now;
      return {
        id: `edital-${ed.id}`,
        normIdentifier: ed.slug,
        title: `${ed.organ} (${ed.examYear}) — ${ed.status}`,
        section: 'Editais & Bancas',
        summary:
          ed.requirementsSummary ||
          `Edital cadastrado para ${ed.organ} com banca ${ed.board}.`,
        previousRule: null,
        newRule: `Banca: ${ed.board} • Situação: ${ed.status}`,
        officialUrl: ed.sourceUrl,
        publishedAtMs: ts,
        tags: ed.keySubjects.slice(0, 3),
      };
    });

    const combined = [...alertItems, ...editalItems].sort(
      (a, b) => b.publishedAtMs - a.publishedAtMs
    );

    const fingerprint = combined
      .map((item) => `${item.id}:${item.publishedAtMs}`)
      .join('|');

    // Só atualiza o conteúdo se realmente houver algo novo!
    if (cached && cached.fingerprint === fingerprint) {
      const refreshedCheck: CachedJournalPayload = {
        ...cached,
        lastCheckedAtMs: now,
      };
      writeLocalCache(cacheKey, refreshedCheck);
      return {
        items: cached.items,
        lastCheckedAtMs: now,
        lastUpdatedAtMs: cached.lastUpdatedAtMs,
        hasNewUpdate: false,
      };
    }

    const updatedPayload: CachedJournalPayload = {
      lastCheckedAtMs: now,
      lastUpdatedAtMs: now,
      fingerprint,
      items: combined,
    };
    writeLocalCache(cacheKey, updatedPayload);

    return {
      items: combined,
      lastCheckedAtMs: now,
      lastUpdatedAtMs: now,
      hasNewUpdate: Boolean(cached),
    };
  } catch (err) {
    if (cached) {
      return {
        items: cached.items,
        lastCheckedAtMs: cached.lastCheckedAtMs,
        lastUpdatedAtMs: cached.lastUpdatedAtMs,
        hasNewUpdate: false,
      };
    }
    throw err;
  }
}
