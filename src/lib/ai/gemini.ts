// Gemini REST API over fetch (no SDK). Server only: the key is the user's own (AI-12).
const BASE = "https://generativelanguage.googleapis.com/v1beta"
// Google's pick for new projects; fast and handles our tools. gemini-3.8-flash gave 503s/60 s stalls on a free key (Dec 2026).
// Set GEMINI_MODEL to try another, e.g. gemini-3.8-flash or gemini-4-hydrogen.
export const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"

export type Part =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { functionCall: { name: string; args?: Record<string, unknown> }; thoughtSignature?: string }
  | { functionResponse: { name: string; response: Record<string, unknown> } }
export type Content = { role: "user" | "model"; parts: Part[] }
export type FunctionDeclaration = { name: string; description: string; parametersJsonSchema: unknown }

/** "key": Google rejected the key; "limit": rate limit or quota of the user's key; "other": anything else. */
export class GeminiError extends Error {
  constructor(
    readonly kind: "key" | "limit" | "other",
    message: string,
  ) {
    super(message)
  }
}

async function call(apiKey: string, path: string, init?: RequestInit, timeoutMs = 60_000) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((e: unknown) => {
    throw new GeminiError("other", e instanceof Error ? e.message : "Network error")
  })
  if (res.ok) return res.json()
  const text = await res.text().catch(() => "")
  if (res.status === 429) throw new GeminiError("limit", "Gemini limit reached")
  if (res.status === 401 || res.status === 403 || (res.status === 400 && /API key|API_KEY/i.test(text)))
    throw new GeminiError("key", "Gemini rejected the API key")
  // never log or echo the request: it carries the key in a header
  throw new GeminiError("other", `Gemini error ${res.status}`)
}

/** A cheap call that only works with a valid key (AI-12 "Test key"). */
export async function testKey(apiKey: string) {
  await call(apiKey, "/models?pageSize=1")
}

export async function generate(
  apiKey: string,
  req: { system: string; contents: Content[]; tools?: FunctionDeclaration[]; json?: boolean; timeoutMs?: number },
): Promise<Content> {
  const body = {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: req.contents,
    ...(req.tools?.length ? { tools: [{ functionDeclarations: req.tools }] } : {}),
    // Gemini 3+ thinks at length by default; short app commands don't need it and it can run past the timeout
    generationConfig: { thinkingConfig: { thinkingLevel: "LOW" }, ...(req.json ? { responseMimeType: "application/json" } : {}) },
  }
  const r = (await call(apiKey, `/models/${encodeURIComponent(MODEL)}:generateContent`, { method: "POST", body: JSON.stringify(body) }, req.timeoutMs)) as {
    candidates?: { content?: Content }[]
  }
  return r.candidates?.[0]?.content ?? { role: "model", parts: [{ text: "" }] }
}
