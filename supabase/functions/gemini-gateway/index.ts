import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_GENERATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3-flash",
  "gemini-3.8-flash-lite",
] as const;

const ALLOWED_EMBED_MODEL = "gemini-embedding-001";

interface GatewayRequestBody {
  action?: "generate" | "embed";
  parts?: Array<Record<string, unknown>>;
  temperature?: number;
  responseMimeType?: string;
  models?: string[];
  text?: string;
  outputDimensionality?: number;
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Método não permitido. Use POST." }, 405);
  }

  const serverGeminiKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
  if (!serverGeminiKey) {
    return jsonResponse(
      {
        error:
          "Segredo GEMINI_API_KEY ainda não configurado no servidor Supabase (Edge Functions > Secrets).",
      },
      503
    );
  }

  // Validação básica de presença do header Authorization (o verify_jwt da plataforma já valida a assinatura)
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse({ error: "Autenticação necessária para usar o Gateway." }, 401);
  }

  let payload: GatewayRequestBody;
  try {
    payload = (await req.json()) as GatewayRequestBody;
  } catch {
    return jsonResponse({ error: "Corpo JSON inválido." }, 400);
  }

  const action = payload.action || "generate";

  // --------------------------------------------------------------------------
  // AÇÃO 1: Geração de Vetor Semântico (768 dimensões para o RAG pgvector)
  // --------------------------------------------------------------------------
  if (action === "embed") {
    const cleanText = String(payload.text || "").trim().slice(0, 2500);
    if (cleanText.length < 3) {
      return jsonResponse({ error: "Texto insuficiente para embedding." }, 400);
    }

    const dim = Math.max(256, Math.min(Number(payload.outputDimensionality) || 768, 768));

    try {
      const embedRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${ALLOWED_EMBED_MODEL}:embedContent?key=${encodeURIComponent(serverGeminiKey)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": serverGeminiKey,
          },
          body: JSON.stringify({
            model: `models/${ALLOWED_EMBED_MODEL}`,
            content: { parts: [{ text: cleanText }] },
            outputDimensionality: dim,
          }),
        }
      );

      if (!embedRes.ok) {
        const errBody = await embedRes.text().catch(() => "");
        return jsonResponse(
          { error: `Erro ao gerar embedding (${embedRes.status}): ${errBody.slice(0, 200)}` },
          embedRes.status
        );
      }

      const data = await embedRes.json();
      return jsonResponse(
        {
          embedding: data?.embedding?.values || null,
          modelUsed: ALLOWED_EMBED_MODEL,
        },
        200
      );
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : "Falha interna de embedding." },
        502
      );
    }
  }

  // --------------------------------------------------------------------------
  // AÇÃO 2: Geração de Questões e Correção Multimodal de Redação
  // --------------------------------------------------------------------------
  const parts = Array.isArray(payload.parts) ? payload.parts : [];
  if (parts.length === 0 || parts.length > 4) {
    return jsonResponse(
      { error: "Campo 'parts' obrigatório (entre 1 e 4 partes por requisição)." },
      400
    );
  }

  // Whitelist estrita de modelos (impede abuso de endpoints/modelos caros não autorizados)
  const requestedModels = Array.isArray(payload.models) ? payload.models : [];
  const filteredModels = requestedModels.filter((m): m is typeof ALLOWED_GENERATE_MODELS[number] =>
    (ALLOWED_GENERATE_MODELS as readonly string[]).includes(m)
  );
  const modelsToTry =
    filteredModels.length > 0 ? filteredModels : [...ALLOWED_GENERATE_MODELS];

  const temperature = Math.max(0, Math.min(Number(payload.temperature ?? 0.7), 1.5));
  const responseMimeType =
    payload.responseMimeType === "text/plain" ? "text/plain" : "application/json";

  let lastStatus = 502;
  let lastErrorMsg = "Todos os modelos Gemini falharam temporariamente.";

  for (const modelName of modelsToTry) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 32000);

    try {
      const geminiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(serverGeminiKey)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": serverGeminiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: {
              temperature,
              responseMimeType,
            },
          }),
        }
      );

      if (geminiRes.ok) {
        const data = await geminiRes.json();
        return jsonResponse(
          {
            data,
            modelUsed: modelName,
            gateway: "supabase-edge-sa-east-1",
          },
          200
        );
      }

      lastStatus = geminiRes.status;
      const errJson = await geminiRes.json().catch(() => ({}));
      lastErrorMsg =
        (errJson as { error?: { message?: string } })?.error?.message ||
        `HTTP ${geminiRes.status} em ${modelName}`;

      if (geminiRes.status === 404 || geminiRes.status === 429 || geminiRes.status === 503) {
        continue;
      }

      return jsonResponse({ error: lastErrorMsg }, geminiRes.status);
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : String(err);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return jsonResponse({ error: lastErrorMsg }, lastStatus);
});
