import type { StudyArea } from '../types/mvp.ts';
import { getCloudAuthSession, getCloudConfig } from './cloudSyncService.ts';

const OPEN_LIB_CACHE_KEY = '1conc_open_library_v1';
const OPEN_LIB_TTL_MS = 24 * 60 * 60 * 1000; // Cache de 24h (1× por dia)

export interface OpenLibraryEntry {
  id: string;
  subjectTag: string;
  topicTag: string;
  sourceReference: string;
  contentExcerpt: string;
  keywords: string[];
  normCode: string | null;
  effectiveDate: string | null;
}

interface RawChunkRow {
  id: string;
  subject_tag: string;
  topic_tag: string;
  source_reference: string;
  content_excerpt: string;
  keywords: string[] | null;
  norm_code: string | null;
  effective_date: string | null;
}

interface CachedLibraryPayload {
  fetchedAtMs: number;
  items: OpenLibraryEntry[];
}

let inMemoryLibrary: CachedLibraryPayload | null = null;

function readCache(): CachedLibraryPayload | null {
  if (inMemoryLibrary && Date.now() - inMemoryLibrary.fetchedAtMs < OPEN_LIB_TTL_MS) {
    return inMemoryLibrary;
  }
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(OPEN_LIB_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedLibraryPayload;
    if (Date.now() - parsed.fetchedAtMs < OPEN_LIB_TTL_MS && Array.isArray(parsed.items)) {
      inMemoryLibrary = parsed;
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function writeCache(items: OpenLibraryEntry[]): void {
  const payload: CachedLibraryPayload = { fetchedAtMs: Date.now(), items };
  inMemoryLibrary = payload;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(OPEN_LIB_CACHE_KEY, JSON.stringify(payload));
    }
  } catch {
    // ignore
  }
}

export async function fetchOpenLibraryEntries(
  forceRefresh = false
): Promise<OpenLibraryEntry[]> {
  if (!forceRefresh) {
    const cached = readCache();
    if (cached && cached.items.length > 0) return cached.items;
  }

  const { projectUrl, publishableKey } = getCloudConfig();
  const session = getCloudAuthSession();
  const headers: Record<string, string> = {
    apikey: publishableKey,
    'Content-Type': 'application/json',
  };
  if (session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }

  const url =
    `${projectUrl}/rest/v1/knowledge_chunks` +
    `?select=id,subject_tag,topic_tag,source_reference,content_excerpt,keywords,norm_code,effective_date` +
    `&is_active=eq.true` +
    `&order=subject_tag.asc,topic_tag.asc&limit=150`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    const cached = readCache();
    if (cached) return cached.items;
    throw new Error(`Não foi possível carregar a biblioteca (${res.status}).`);
  }

  const rows = (await res.json()) as RawChunkRow[];
  const items: OpenLibraryEntry[] = rows.map((row) => ({
    id: row.id,
    subjectTag: row.subject_tag,
    topicTag: row.topic_tag,
    sourceReference: row.source_reference,
    contentExcerpt: row.content_excerpt,
    keywords: Array.isArray(row.keywords) ? row.keywords : [],
    normCode: row.norm_code,
    effectiveDate: row.effective_date,
  }));

  writeCache(items);
  return items;
}

export function filterOpenLibraryForArea(
  items: OpenLibraryEntry[],
  area: StudyArea
): OpenLibraryEntry[] {
  return items.filter((item) => {
    const hay = `${item.subjectTag} ${item.topicTag} ${item.keywords.join(' ')}`.toLowerCase();
    // Base do ensino médio (livre para todas as áreas)
    if (/portugu|redaç|redac|matem|racioc|lógica|logica|física|fisica|química|quimica|biologia|história|historia|geografia|informát|informat/.test(hay)) {
      return true;
    }
    if (area === 'direito') {
      return /direito|constitui|administrativ|seguridade|inss|oab|civil|tribut|cpc/.test(hay);
    }
    if (area === 'policial') {
      return /policial|penal|processo|inquérito|inquerito|trânsito|transito|ctb|segurança|seguranca|constitui|administrativ/.test(hay);
    }
    if (area === 'ti') {
      return /redes|tcp|segurança|seguranca|cripto|sql|banco|dados|cloud|nuvem|owasp|lgpd/.test(hay);
    }
    return true;
  });
}
