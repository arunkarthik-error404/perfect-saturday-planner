// The planning agent: Claude drives a manual tool-use loop over our tools.
// Every tool call is streamed to the UI as a trace event. Falls back to the
// rule-based planner if the key is missing, the API fails or time runs out.

import Anthropic from '@anthropic-ai/sdk';
import { Ctx, parsePreferences, getActivityOptions, getFoodOptions, estimateCost, validatePlan, finalizePlan } from './tools.js';
import { ruleBasedPlan, traced } from './planner.js';

const MODEL = process.env.PLANNER_MODEL || 'claude-opus-5-5';
const EFFORT = process.env.PLANNER_EFFORT || 'low';
const MAX_TURNS = 8;
// Vercel kills the function at 60 s; leave room for the rule-based finish.
const DEADLINE_MS = Number(process.env.PLANNER_DEADLINE_MS || 45000);
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const STOP = { type: 'object', additionalProperties: false, required: ['place_id'], properties: { place_id: { type: 'string' } } };
const TIMED_STOP = {
  type: 'object', additionalProperties: false,
  required: ['place_id', 'start_time', 'end_time'],
  properties: { place_id: { type: 'string' }, start_time: { type: 'string', description: 'HH:MM, 24h' }, end_time: { type: 'string', description: 'HH:MM, 24h' } },
};

const TOOLS = [
  {
    name: 'parse_preferences',
    description: 'Normalise the user request into structured preferences: city, budget, time window, energy level from mood, interests and constraints. Reports missing info and suggested clarifying questions. Call this first.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['request_text'],
      properties: { request_text: { type: 'string', description: 'The full user request, verbatim.' } },
    },
  },
  {
    name: 'get_activity_options',
    description: 'Real things to do in the city (live OpenStreetMap data merged with a curated list), ranked for the user. Returns place_ids with cost, typical duration, crowd level, energy needed and opening hours.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['city', 'interests'],
      properties: { city: { type: 'string' }, interests: { type: 'array', items: { type: 'string' } } },
    },
  },
  {
    name: 'get_food_options',
    description: 'Real places to eat, filtered by dietary constraints and budget. Returns place_ids with cost, crowd level, vegetarian status and hours.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['city', 'budget', 'constraints'],
      properties: { city: { type: 'string' }, budget: { type: 'number' }, constraints: { type: 'array', items: { type: 'string' } } },
    },
  },
  {
    name: 'estimate_cost',
    description: 'Per-stop and travel cost (with distance and travel minutes between consecutive stops) for an ordered list of place_ids, compared with the budget.',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['stops'], properties: { stops: { type: 'array', items: STOP } } },
  },
  {
    name: 'validate_plan',
    description: 'Check a timed draft plan against the time window, travel times, opening hours, budget, dietary and crowd constraints and energy level. Returns errors (must fix) and warnings (must be explained as trade-offs).',
    strict: true,
    input_schema: { type: 'object', additionalProperties: false, required: ['stops'], properties: { stops: { type: 'array', items: TIMED_STOP } } },
  },
  {
    name: 'submit_final_plan',
    description: 'Submit the final plan. It is validated again in code; if it fails you get the problems back and must fix them and resubmit.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false,
      required: ['title', 'summary', 'stops', 'tradeoffs', 'backup_plan', 'assumptions'],
      properties: {
        title: { type: 'string', description: 'Short, warm plan title.' },
        summary: { type: 'string', description: '1-2 sentences on the shape of the day.' },
        stops: {
          type: 'array',
          items: {
            type: 'object', additionalProperties: false,
            required: ['place_id', 'start_time', 'end_time', 'what_to_do', 'why_it_fits'],
            properties: {
              place_id: { type: 'string' },
              start_time: { type: 'string' },
              end_time: { type: 'string' },
              what_to_do: { type: 'string', description: 'Concrete: what to order, see or do there.' },
              why_it_fits: { type: 'string', description: 'Why this fits this user: mood, interests, constraints, budget.' },
            },
          },
        },
        tradeoffs: { type: 'array', items: { type: 'string' }, description: 'Honest trade-offs, e.g. slightly over budget but better for the mood.' },
        backup_plan: { type: 'string', description: 'What to do if a place is closed, full or too busy.' },
        assumptions: { type: 'array', items: { type: 'string' } },
      },
    },
  },
  {
    name: 'ask_clarifying_questions',
    description: 'Use ONLY when the request is too vague to plan (no city, or no idea what the user enjoys). Ends the turn and shows the questions to the user.',
    strict: true,
    input_schema: {
      type: 'object', additionalProperties: false, required: ['questions'],
      properties: { questions: { type: 'array', items: { type: 'string' }, description: '1-2 short questions.' } },
    },
  },
];

const SYSTEM = `You are a Saturday planner agent. You build one realistic, specific plan for a Saturday that fits the user's city, budget, time window, mood, interests and constraints.

How to work:
1. Call parse_preferences with the user's request. If it reports needs_clarification, call ask_clarifying_questions with at most 2 questions and stop.
2. Call get_activity_options and get_food_options in the same turn.
3. Draft an ordered, timed plan. Call estimate_cost and validate_plan on the draft in the same turn. Fix every error.
4. Call submit_final_plan. If it returns problems, fix them and resubmit.

Rules:
- Only use place_ids returned by the tools. Never invent places, prices or hours.
- Respect the time window and leave the travel time estimate_cost reports between stops.
- Read the mood. A tired user gets few stops, short hops, seated or gentle activities.
- Prefer low-crowd places when the user wants to avoid crowds. If you keep a busier place, say why in tradeoffs.
- Each why_it_fits names the specific preference it serves. Each what_to_do is concrete (dish, gallery, path, show).
- Say when data is generic or estimated. Put every validator warning you accept into tradeoffs.
- Keep text between tool calls to one short sentence.`;

function summarize(tool, out) {
  if (!out || typeof out !== 'object') return out;
  if (tool === 'get_activity_options' || tool === 'get_food_options') {
    return { ...out, options: out.options?.map((o) => ({ place_id: o.place_id, name: o.name, cost: o.est_cost_per_person, crowd: o.crowd_level, score: o.fit_score })) };
  }
  if (tool === 'validate_plan') return { ok: out.ok, errors: out.errors, warnings: out.warnings, summary: out.summary };
  return out;
}

export async function runAgent(input, emit) {
  const t0 = Date.now();
  if (input.answers?.length) input = { ...input, free_text: [input.free_text, ...input.answers.map((x) => x.a)].filter(Boolean).join('. ') };
  const requestText = describe(input);
  const prefs = parsePreferences(input);
  const ctx = new Ctx(prefs);

  if (!process.env.ANTHROPIC_API_KEY) {
    emit({ type: 'note', level: 'warn', text: 'No ANTHROPIC_API_KEY configured: running the rule-based planner (same tools, no LLM).' });
    return fallback(ctx, emit, prefs);
  }

  // No SDK retries: each call gets whatever is left of the deadline instead.
  const client = new Anthropic({ maxRetries: 0 });
  const messages = [{ role: 'user', content: requestText }];
  let useServerFallback = true;

  emit({ type: 'note', text: `Agent started (${MODEL}, effort ${EFFORT}).` });

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (Date.now() - t0 > DEADLINE_MS) {
      emit({ type: 'note', level: 'warn', text: 'Agent ran past its time budget; finishing with the rule-based planner using the data already fetched.' });
      return fallback(ctx, emit, prefs, { skipFetch: ctx.places.size > 0 });
    }
    let response;
    try {
      const params = {
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM,
        tools: TOOLS,
        thinking: { type: 'adaptive', display: 'summarized' },
        output_config: { effort: EFFORT },
        messages,
      };
      const opts = { timeout: Math.max(5000, DEADLINE_MS - (Date.now() - t0)) };
      response = useServerFallback
        ? await client.beta.messages.create({ ...params, betas: [FALLBACK_BETA], fallbacks: 'default' }, opts)
        : await client.beta.messages.create(params, opts);
    } catch (e) {
      if (useServerFallback && e instanceof Anthropic.BadRequestError && turn === 0) {
        // Account or model may not accept server-side fallbacks; retry once without.
        useServerFallback = false;
        turn--;
        continue;
      }
      const kind = e instanceof Anthropic.AuthenticationError ? 'invalid API key'
        : e instanceof Anthropic.RateLimitError ? 'rate limited'
        : e instanceof Anthropic.APIConnectionTimeoutError ? 'model call timed out'
        : e instanceof Anthropic.APIConnectionError ? 'could not reach the API'
        : e instanceof Anthropic.APIError ? `API error ${e.status ?? ''}`.trim()
        : 'unexpected error';
      const detail = String(e.message || '').slice(0, 200);
      emit({ type: 'note', level: 'warn', text: `LLM unavailable (${kind}${detail ? ': ' + detail : ''}); switching to the rule-based planner.` });
      return fallback(ctx, emit, prefs, { skipFetch: ctx.places.size > 0 });
    }

    for (const b of response.content) {
      if (b.type === 'thinking' && b.thinking?.trim()) emit({ type: 'thinking', text: b.thinking.trim() });
      if (b.type === 'text' && b.text.trim()) emit({ type: 'thinking', text: b.text.trim() });
    }

    if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') {
      emit({ type: 'note', level: 'warn', text: `Model stopped (${response.stop_reason}); switching to the rule-based planner.` });
      return fallback(ctx, emit, prefs, { skipFetch: ctx.places.size > 0 });
    }

    messages.push({ role: 'assistant', content: response.content });
    if (response.stop_reason === 'pause_turn') continue;

    const calls = response.content.filter((b) => b.type === 'tool_use');
    if (!calls.length) {
      messages.push({ role: 'user', content: 'Please finish by calling submit_final_plan (or ask_clarifying_questions if you truly cannot plan).' });
      continue;
    }

    const results = await Promise.all(calls.map(async (call) => {
      try {
        const out = await runTool(ctx, call, emit);
        if (out.final) return { call, final: out.final };
        return { call, content: JSON.stringify(out.result), is_error: out.is_error };
      } catch (e) {
        return { call, content: JSON.stringify({ error: e.message }), is_error: true };
      }
    }));

    const final = results.find((r) => r.final);
    if (final) {
      emit({ type: 'done', ms: Date.now() - t0 });
      return final.final;
    }
    messages.push({
      role: 'user',
      content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.call.id, content: r.content, ...(r.is_error ? { is_error: true } : {}) })),
    });
  }

  emit({ type: 'note', level: 'warn', text: 'Agent did not converge in time; finishing with the rule-based planner.' });
  return fallback(ctx, emit, prefs, { skipFetch: ctx.places.size > 0 });
}

async function runTool(ctx, call, emit) {
  const { name, input } = call;
  if (name === 'submit_final_plan') {
    const res = await traced(emit, name, { stops: input.stops?.length, title: input.title }, async () => finalizePlan(ctx, input, { engine: `llm:${MODEL}` }));
    if (res.ok) return { final: { type: 'plan', plan: res.plan, prefs: ctx.prefs } };
    return { result: { accepted: false, problems: res.problems }, is_error: true };
  }
  if (name === 'ask_clarifying_questions') {
    emit({ type: 'tool_start', tool: name, input });
    emit({ type: 'tool_end', tool: name, ms: 0, output: { asked: input.questions } });
    return { final: { type: 'clarify', questions: (input.questions || []).slice(0, 2), prefs: ctx.prefs } };
  }
  const t0 = Date.now();
  emit({ type: 'tool_start', tool: name, input });
  let out;
  try {
    if (name === 'parse_preferences') {
      // Form fields are authoritative; the model's text is parsed for gaps.
      out = ctx.prefs;
    } else if (name === 'get_activity_options') out = await getActivityOptions(ctx, input);
    else if (name === 'get_food_options') out = await getFoodOptions(ctx, input);
    else if (name === 'estimate_cost') out = estimateCost(ctx, input);
    else if (name === 'validate_plan') out = validatePlan(ctx, input);
    else throw new Error(`Unknown tool ${name}`);
  } catch (e) {
    emit({ type: 'tool_end', tool: name, ms: Date.now() - t0, error: e.message });
    throw e;
  }
  emit({ type: 'tool_end', tool: name, ms: Date.now() - t0, output: summarize(name, out) });
  if (name === 'validate_plan') return { result: { ok: out.ok, errors: out.errors, warnings: out.warnings, summary: out.summary } };
  return { result: out };
}

async function fallback(ctx, emit, prefs, opts) {
  if (!opts?.skipFetch) {
    emit({ type: 'tool_start', tool: 'parse_preferences', input: { source: 'form + free text' } });
    emit({ type: 'tool_end', tool: 'parse_preferences', ms: 0, output: prefs });
  }
  if (prefs.needs_clarification) return { type: 'clarify', questions: prefs.clarifying_questions, prefs };
  const plan = await ruleBasedPlan(ctx, emit, opts);
  emit({ type: 'done' });
  return { type: 'plan', plan, prefs };
}

function describe(input) {
  const parts = [];
  if (input.free_text) parts.push(`Request: ${input.free_text}`);
  const fields = ['city', 'budget', 'available_time', 'start_time', 'mood', 'interests', 'constraints'];
  const form = Object.fromEntries(fields.filter((f) => input[f] != null && String(input[f]).length).map((f) => [f, input[f]]));
  if (Object.keys(form).length) parts.push(`Form: ${JSON.stringify(form)}`);
  for (const x of input.answers || []) parts.push(`You asked: ${x.q} / User answered: ${x.a}`);
  parts.push('Day: Saturday.');
  return parts.join('\n');
}
