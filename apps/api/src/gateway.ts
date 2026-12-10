import type { LlmProvider } from "@prisma/client";
import { getDb } from "./db";
import { HttpError } from "./http";
import { decryptSecret, encryptSecret, safeError } from "./security";

interface ProviderSeed {
  name: string;
  kind: "gemini" | "openai";
  priority: number;
  model: string;
  baseUrl: string;
  envKey: string;
  envModel: string;
  envUrl?: string;
}

const SEEDS: ProviderSeed[] = [
  { name: "openai-compatible", kind: "openai", priority: 5, model: "", baseUrl: "", envKey: "OPENAI_COMPAT_API_KEY", envModel: "OPENAI_COMPAT_MODEL", envUrl: "OPENAI_COMPAT_BASE_URL" },
  { name: "gemini", kind: "gemini", priority: 10, model: "gemini-2.0-flash", baseUrl: "https://generativelanguage.googleapis.com/v1beta", envKey: "GEMINI_API_KEY", envModel: "GEMINI_MODEL" },
  { name: "groq", kind: "openai", priority: 20, model: "llama-3.3-70b-versatile", baseUrl: "https://api.groq.com/openai/v1", envKey: "GROQ_API_KEY", envModel: "GROQ_MODEL" },
  { name: "openrouter", kind: "openai", priority: 30, model: "meta-llama/llama-3.3-70b-instruct:free", baseUrl: "https://openrouter.ai/api/v1", envKey: "OPENROUTER_API_KEY", envModel: "OPENROUTER_MODEL" },
  { name: "cerebras", kind: "openai", priority: 40, model: "llama3.1-8b", baseUrl: "https://api.cerebras.ai/v1", envKey: "CEREBRAS_API_KEY", envModel: "CEREBRAS_MODEL" },
  { name: "nvidia", kind: "openai", priority: 50, model: "meta/llama-3.1-8b-instruct", baseUrl: "https://integrate.api.nvidia.com/v1", envKey: "NVIDIA_API_KEY", envModel: "NVIDIA_MODEL" },
];

export async function ensureProviders(): Promise<void> {
  const db = getDb();
  for (const seed of SEEDS) {
    const apiKey = process.env[seed.envKey] ?? "";
    const baseUrl = (seed.envUrl ? process.env[seed.envUrl] : seed.baseUrl) || seed.baseUrl;
    const model = process.env[seed.envModel] || seed.model;
    if (seed.name === "openai-compatible" && (!apiKey || !baseUrl)) continue;
    const existing = await db.llmProvider.findUnique({ where: { name: seed.name } });
    if (!existing) {
      await db.llmProvider.create({
        data: {
          name: seed.name,
          enabled: Boolean(apiKey),
          baseUrl,
          model,
          secretEnc: encryptSecret(apiKey),
          keyHint: apiKey ? apiKey.slice(-4) : "",
          priority: seed.priority,
        },
      });
      continue;
    }
    await db.llmProvider.update({
      where: { name: seed.name },
      data: {
        ...(apiKey ? { secretEnc: encryptSecret(apiKey), keyHint: apiKey.slice(-4), enabled: true } : {}),
        ...(process.env[seed.envModel] ? { model } : {}),
        ...(baseUrl ? { baseUrl } : {}),
      },
    });
  }
}

export async function listUsage() {
  return getDb().llmUsage.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      provider: true,
      model: true,
      task: true,
      promptTokens: true,
      completionTokens: true,
      success: true,
      latencyMs: true,
      error: true,
      createdAt: true,
    },
  });
}

export async function providersConfigured(): Promise<boolean> {
  const count = await getDb().llmProvider.count({ where: { enabled: true, NOT: { secretEnc: "" } } });
  return count > 0;
}

export function publicProvider(provider: LlmProvider, role: string) {
  return {
    name: provider.name,
    enabled: provider.enabled,
    model: provider.model,
    baseUrl: provider.baseUrl,
    priority: provider.priority,
    configured: Boolean(provider.secretEnc),
    keyHint: role === "owner" ? provider.keyHint : "",
  };
}

export async function updateProvider(role: string, name: string, body: unknown) {
  if (role !== "owner") throw new HttpError(403, "FORBIDDEN", "Only the instance owner can change model provider keys.");
  const input = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const existing = await getDb().llmProvider.findUnique({ where: { name } });
  if (!existing) throw new HttpError(404, "PROVIDER_MISSING", "Unknown model provider.");
  const apiKey = typeof input.apiKey === "string" ? input.apiKey : undefined;
  const updated = await getDb().llmProvider.update({
    where: { name },
    data: {
      enabled: typeof input.enabled === "boolean" ? input.enabled : existing.enabled,
      model: typeof input.model === "string" ? input.model.slice(0, 160) : existing.model,
      baseUrl: typeof input.baseUrl === "string" ? input.baseUrl.slice(0, 300) : existing.baseUrl,
      ...(apiKey === undefined ? {} : apiKey === ""
        ? { secretEnc: "", keyHint: "" }
        : { secretEnc: encryptSecret(apiKey), keyHint: apiKey.slice(-4) }),
    },
  });
  return publicProvider(updated, role);
}

export async function completeText(input: {
  task: string;
  system: string;
  prompt: string;
  userId?: string;
  json?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{ text: string; provider: string; model: string } | null> {
  const providers = await getDb().llmProvider.findMany({
    where: { enabled: true, NOT: { secretEnc: "" } },
    orderBy: { priority: "asc" },
  });
  const fetchImpl = input.fetchImpl ?? fetch;
  for (const provider of providers) {
    const apiKey = decryptSecret(provider.secretEnc);
    if (!apiKey) continue;
    const started = Date.now();
    const model = process.env[`LLM_MODEL_${provider.name.toUpperCase().replace(/-/g, "_")}_${input.task.toUpperCase()}`] || provider.model;
    try {
      const result = provider.name === "gemini"
        ? await callGemini(fetchImpl, provider.baseUrl, apiKey, model, input)
        : await callOpenAI(fetchImpl, provider.baseUrl, apiKey, model, input, provider.name);
      await recordUsage(provider.name, model, input, true, Date.now() - started, "", result.promptTokens, result.completionTokens);
      return { text: result.text, provider: provider.name, model };
    } catch (error) {
      await recordUsage(provider.name, model, input, false, Date.now() - started, safeError(error));
    }
  }
  return null;
}

async function callGemini(
  fetchImpl: typeof fetch,
  baseUrl: string,
  apiKey: string,
  model: string,
  input: { system: string; prompt: string; json?: boolean },
): Promise<{ text: string; promptTokens?: number; completionTokens?: number }> {
  const url = `${baseUrl.replace(/\/$/, "")}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: `${input.system}\n\n${input.prompt}` }] }],
      generationConfig: input.json ? { responseMimeType: "application/json" } : undefined,
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(`Gemini request failed (${response.status})`);
  const body = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  if (!text.trim()) throw new Error("Gemini returned an empty response");
  return {
    text,
    promptTokens: body.usageMetadata?.promptTokenCount,
    completionTokens: body.usageMetadata?.candidatesTokenCount,
  };
}

async function callOpenAI(
  fetchImpl: typeof fetch,
  baseUrl: string,
  apiKey: string,
  model: string,
  input: { system: string; prompt: string; json?: boolean },
  providerName: string,
): Promise<{ text: string; promptTokens?: number; completionTokens?: number }> {
  const send = (jsonMode: boolean) => fetchImpl(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
      ...(providerName === "openrouter" ? { "HTTP-Referer": "http://localhost", "X-Title": "HuntO" } : {}),
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.prompt },
      ],
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(25000),
  });
  let response = await send(Boolean(input.json));
  if (response.status === 400 && input.json) response = await send(false);
  if (!response.ok) throw new Error(`${providerName} request failed (${response.status})`);
  const body = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = body.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new Error(`${providerName} returned an empty response`);
  return { text, promptTokens: body.usage?.prompt_tokens, completionTokens: body.usage?.completion_tokens };
}

async function recordUsage(
  provider: string,
  model: string,
  input: { task: string; userId?: string },
  success: boolean,
  latencyMs: number,
  error: string,
  promptTokens?: number,
  completionTokens?: number,
): Promise<void> {
  await getDb().llmUsage.create({
    data: {
      provider,
      model,
      task: input.task,
      success,
      latencyMs,
      error,
      promptTokens: promptTokens ?? null,
      completionTokens: completionTokens ?? null,
      userId: input.userId,
    },
  });
}
