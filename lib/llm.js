// LLM providers behind one small interface so the agent loop stays the same:
//   const s = createSession({ system, tools, userText });
//   const turn = await s.next(toolResults, { timeoutMs });
//   turn -> { calls: [{ id, name, input }], texts: [string], stop: 'tool'|'end'|'blocked' }
// Provider is picked by LLM_PROVIDER, else whichever key is set (Gemini first).

import Anthropic from '@anthropic-ai/sdk';

export class LLMError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

export function pickProvider() {
  const forced = (process.env.LLM_PROVIDER || '').toLowerCase();
  if (forced === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (forced === 'anthropic' && process.env.ANTHROPIC_API_KEY) return 'anthropic';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  return null;
}

export function createSession(provider, opts) {
  return provider === 'gemini' ? geminiSession(opts) : anthropicSession(opts);
}

// ---------- Gemini (REST generateContent) ----------

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-helium';
const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';

// Gemini takes an OpenAPI subset: drop JSON-Schema-only keys.
function toGeminiSchema(s) {
  if (Array.isArray(s)) return s.map(toGeminiSchema);
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'additionalProperties' || k === 'strict') continue;
    out[k] = typeof v === 'object' ? toGeminiSchema(v) : v;
  }
  return out;
}

function geminiSession({ system, tools, userText }) {
  const contents = [{ role: 'user', parts: [{ text: userText }] }];
  const body = () => ({
    systemInstruction: { parts: [{ text: system }] },
    contents,
    tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parameters: toGeminiSchema(t.input_schema) })) }],
    toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
  });
  let model = GEMINI_MODEL;

  async function call(timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify(body()),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new LLMError(e.name === 'AbortError' ? 'model call timed out' : 'could not reach the API', e.message);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    if (!res.ok) {
      const msg = (() => { try { return JSON.parse(text).error?.message || text; } catch { return text; } })().slice(0, 200);
      const kind = res.status === 429 ? 'rate limited'
        : res.status === 400 && /api key/i.test(msg) ? 'invalid API key'
        : res.status === 401 || res.status === 403 ? 'invalid API key'
        : res.status === 404 ? 'model not found'
        : `API error ${res.status}`;
      throw new LLMError(kind, msg);
    }
    return JSON.parse(text);
  }

  return {
    get model() { return `gemini/${model}`; },
    async next(results, { timeoutMs }) {
      if (results?.length) {
        contents.push({
          role: 'user',
          parts: results.map((r) => ({
            functionResponse: { name: r.name, ...(r.id ? { id: r.id } : {}), response: r.is_error ? { error: r.output } : { result: r.output } },
          })),
        });
      }
      let json;
      try {
        json = await call(timeoutMs);
      } catch (e) {
        // Free-tier quota or a retired model ID: try the lighter model once.
        if (e instanceof LLMError && ['rate limited', 'model not found', 'API error 503'].includes(e.kind) && model !== GEMINI_FALLBACK_MODEL) {
          model = GEMINI_FALLBACK_MODEL;
          json = await call(timeoutMs);
        } else throw e;
      }
      const cand = json.candidates?.[0];
      if (!cand?.content) return { calls: [], texts: [], stop: 'blocked', reason: json.promptFeedback?.blockReason || cand?.finishReason || 'empty response' };
      // Keep the model turn exactly as returned (thought signatures included).
      contents.push(cand.content);
      const parts = cand.content.parts || [];
      const calls = parts.filter((p) => p.functionCall).map((p) => ({ id: p.functionCall.id, name: p.functionCall.name, input: p.functionCall.args || {} }));
      const texts = parts.filter((p) => p.text && !p.thought).map((p) => p.text);
      if (!calls.length && ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'RECITATION'].includes(cand.finishReason)) {
        return { calls, texts, stop: 'blocked', reason: cand.finishReason };
      }
      return { calls, texts, stop: calls.length ? 'tool' : 'end' };
    },
    nudge(text) { contents.push({ role: 'user', parts: [{ text }] }); },
  };
}

// ---------- Anthropic (Claude) ----------

const CLAUDE_MODEL = process.env.PLANNER_MODEL || 'claude-opus-5-5';
const CLAUDE_EFFORT = process.env.PLANNER_EFFORT || 'low';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

function anthropicSession({ system, tools, userText }) {
  const client = new Anthropic({ maxRetries: 0 });
  const messages = [{ role: 'user', content: userText }];
  let useServerFallback = true;
  let pending = null;

  async function create(timeoutMs) {
    const params = {
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      system,
      tools,
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: CLAUDE_EFFORT },
      messages,
    };
    return useServerFallback
      ? client.beta.messages.create({ ...params, betas: [FALLBACK_BETA], fallbacks: 'default' }, { timeout: timeoutMs })
      : client.beta.messages.create(params, { timeout: timeoutMs });
  }

  return {
    get model() { return `anthropic/${CLAUDE_MODEL}`; },
    async next(results, { timeoutMs }) {
      if (results?.length) {
        messages.push({
          role: 'user',
          content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: JSON.stringify(r.output), ...(r.is_error ? { is_error: true } : {}) })),
        });
      }
      let response;
      try {
        try {
          response = await create(timeoutMs);
        } catch (e) {
          // Some accounts don't accept server-side fallbacks; retry once without.
          if (!(useServerFallback && e instanceof Anthropic.BadRequestError)) throw e;
          useServerFallback = false;
          response = await create(timeoutMs);
        }
      } catch (e) {
        const kind = e instanceof Anthropic.AuthenticationError ? 'invalid API key'
          : e instanceof Anthropic.RateLimitError ? 'rate limited'
          : e instanceof Anthropic.APIConnectionTimeoutError ? 'model call timed out'
          : e instanceof Anthropic.APIConnectionError ? 'could not reach the API'
          : e instanceof Anthropic.APIError ? `API error ${e.status ?? ''}`.trim()
          : 'unexpected error';
        throw new LLMError(kind, String(e.message || '').slice(0, 200));
      }
      const texts = [];
      for (const b of response.content) {
        if (b.type === 'thinking' && b.thinking?.trim()) texts.push(b.thinking.trim());
        if (b.type === 'text' && b.text.trim()) texts.push(b.text.trim());
      }
      if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') {
        return { calls: [], texts, stop: 'blocked', reason: response.stop_reason };
      }
      messages.push({ role: 'assistant', content: response.content });
      const calls = response.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input }));
      if (response.stop_reason === 'pause_turn') return { calls: [], texts, stop: 'tool' };
      return { calls, texts, stop: calls.length ? 'tool' : 'end' };
    },
    nudge(text) { messages.push({ role: 'user', content: text }); },
  };
}
