import {
  getCloudAuthSession,
  getCloudConfig,
} from './cloudSyncService.ts';

export interface GatewayGenerateOptions {
  parts: Array<Record<string, unknown>>;
  models: readonly string[];
  temperature?: number;
  responseMimeType?: 'application/json' | 'text/plain';
  timeoutMs?: number;
  fallbackApiKey?: string; // Opcional: chave local do usuário quando ainda não logado no Supabase
}

export interface GatewayGenerateResult {
  rawResponseData: unknown;
  modelUsed: string;
  viaGateway: boolean;
}

/**
 * Roteador Seguro Gemini:
 * 1. PRIORIDADE: Se o aluno estiver autenticado no Supabase Auth e o Gateway estiver configurado,
 *    chama a Edge Function `gemini-gateway` (sa-east-1) onde a GEMINI_API_KEY fica oculta no servidor.
 * 2. FALLBACK LOCAL: Caso não haja sessão cloud ativa, usa a chave local do usuário (se informada)
 *    para manter o fluxo offline/dev funcionando sem travar.
 */
export async function invokeGeminiSecure({
  parts,
  models,
  temperature = 0.7,
  responseMimeType = 'application/json',
  timeoutMs = 30000,
  fallbackApiKey = '',
}: GatewayGenerateOptions): Promise<GatewayGenerateResult> {
  const session = getCloudAuthSession();
  const { projectUrl, publishableKey } = getCloudConfig();
  const canUseGateway = Boolean(session?.accessToken && projectUrl && publishableKey);

  // 1) Rota Segura: Supabase Edge Function (chave 100% invisível no navegador)
  if (canUseGateway && session) {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${projectUrl}/functions/v1/gemini-gateway`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: publishableKey,
          Authorization: `Bearer ${session.accessToken}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          action: 'generate',
          parts,
          models: [...models],
          temperature,
          responseMimeType,
        }),
      });

      if (res.ok) {
        const payload = (await res.json()) as {
          data: unknown;
          modelUsed: string;
        };
        return {
          rawResponseData: payload.data,
          modelUsed: payload.modelUsed || models[0],
          viaGateway: true,
        };
      }

      const errJson = (await res.json().catch(() => ({}))) as { error?: string };
      const gatewayMsg = errJson?.error || `Gateway HTTP ${res.status}`;

      // Se o segredo ainda não foi cadastrado no painel ou o aluno não tem chave local, exibe erro claro
      if (!fallbackApiKey.trim()) {
        throw new Error(gatewayMsg);
      }
      // Caso o aluno tenha chave local de backup, tenta o fallback abaixo
      console.warn(`[Gateway] Indisponível (${gatewayMsg}); usando chave local de contingência.`);
    } catch (err) {
      if (!fallbackApiKey.trim()) {
        throw err instanceof Error ? err : new Error(String(err));
      }
      console.warn('[Gateway] Erro de rede; usando chave local de contingência.');
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  // 2) Fallback Local (exclusivo para uso direto com chave própria do desenvolvedor/usuário)
  const cleanKey = fallbackApiKey.trim();
  if (!cleanKey) {
    throw new Error(
      'Entre na sua conta em "BD & RAG" para usar o Gateway Seguro do servidor (sem chave própria) ou configure uma chave API Gemini local.'
    );
  }

  let lastErrorMsg = '';
  for (const modelName of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(cleanKey)}`;
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': cleanKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature,
            responseMimeType,
          },
        }),
      });

      if (response.ok) {
        const rawResponseData = await response.json();
        return {
          rawResponseData,
          modelUsed: modelName,
          viaGateway: false,
        };
      }

      const errJson = (await response.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      lastErrorMsg = errJson?.error?.message || `HTTP ${response.status} em ${modelName}`;

      if (response.status === 404 || response.status === 429 || response.status === 503) {
        if (response.status !== 404) {
          await new Promise((resolve) => globalThis.setTimeout(resolve, 800));
        }
        continue;
      }
      throw new Error(lastErrorMsg);
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : String(err);
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  throw new Error(lastErrorMsg || 'Todos os modelos Gemini falharam temporariamente.');
}
