import { getCloudAuthSession, getCloudConfig } from './cloudSyncService.ts';

export interface PersistedTutorMessage {
  id: string;
  role: 'student' | 'tutor';
  content: string;
  routeContext?: string | null;
  createdAt: string;
}

export interface RagHit {
  id: string;
  sourceReference: string;
  contentExcerpt: string;
  hybridScore: number;
}

function authHeaders(): Record<string, string> | null {
  const session = getCloudAuthSession();
  const { publishableKey } = getCloudConfig();
  if (!session?.accessToken) return null;
  return {
    apikey: publishableKey,
    Authorization: `Bearer ${session.accessToken}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchTutorHistory(limit = 40): Promise<PersistedTutorMessage[]> {
  const headers = authHeaders();
  if (!headers) return [];
  const { projectUrl } = getCloudConfig();

  try {
    const res = await fetch(
      `${projectUrl}/rest/v1/tutor_messages?select=id,role,content,route_context,created_at&order=created_at.desc&limit=${limit}`,
      { headers }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      id: string;
      role: 'student' | 'tutor';
      content: string;
      route_context: string | null;
      created_at: string;
    }>;
    return rows.reverse().map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      routeContext: r.route_context,
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}

export async function saveTutorMessage(
  role: 'student' | 'tutor',
  content: string,
  routeContext?: string
): Promise<void> {
  const headers = authHeaders();
  const session = getCloudAuthSession();
  if (!headers || !session?.userId) return;
  const { projectUrl } = getCloudConfig();

  try {
    await fetch(`${projectUrl}/rest/v1/tutor_messages`, {
      method: 'POST',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({
        user_id: session.userId,
        role,
        content: content.slice(0, 4000),
        route_context: routeContext ?? null,
      }),
    });
  } catch {
    // silencioso
  }
}

export async function clearTutorHistory(): Promise<void> {
  const headers = authHeaders();
  const session = getCloudAuthSession();
  if (!headers || !session?.userId) return;
  const { projectUrl } = getCloudConfig();

  try {
    await fetch(
      `${projectUrl}/rest/v1/tutor_messages?user_id=eq.${encodeURIComponent(session.userId)}`,
      { method: 'DELETE', headers }
    );
  } catch {
    // silencioso
  }
}

/** Busca trechos oficiais vigentes no Supabase (RAG léxico imediato + vetorial quando disponível). */
export async function searchLiveRagContext(
  queryText: string,
  subjectHint = '',
  matchCount = 3
): Promise<RagHit[]> {
  const { projectUrl, publishableKey } = getCloudConfig();
  const session = getCloudAuthSession();
  const headers: Record<string, string> = {
    apikey: publishableKey,
    'Content-Type': 'application/json',
  };
  if (session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }

  try {
    const res = await fetch(`${projectUrl}/rest/v1/rpc/search_knowledge_hybrid`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        p_subject_name: subjectHint,
        p_topic: '',
        p_query_text: queryText,
        p_query_embedding: null,
        p_match_count: matchCount,
      }),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      id: string;
      source_reference: string;
      content_excerpt: string;
      hybrid_score: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      sourceReference: r.source_reference,
      contentExcerpt: r.content_excerpt,
      hybridScore: Number(r.hybrid_score) || 0,
    }));
  } catch {
    return [];
  }
}
