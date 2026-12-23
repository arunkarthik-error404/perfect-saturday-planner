// POST /api/plan -> NDJSON stream of trace events, ending with a
// {type:"result"} line holding the plan or clarifying questions.

import { runAgent } from '../lib/agent.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    return res.end(JSON.stringify({ error: 'POST only' }));
  }
  let input = req.body;
  if (typeof input === 'string') {
    try { input = JSON.parse(input); } catch { input = null; }
  }
  if (!input || typeof input !== 'object') {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: 'Send a JSON body' }));
  }
  input = sanitize(input);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  const t0 = Date.now();
  const emit = (ev) => res.write(JSON.stringify({ t: Date.now() - t0, ...ev }) + '\n');

  try {
    const result = await runAgent(input, emit);
    emit({ ...result, result_type: result.type, type: 'result' });
  } catch (e) {
    console.error(e);
    emit({ type: 'error', message: `Something broke while planning: ${e.message}` });
  }
  res.end();
}

function sanitize(b) {
  const str = (v, n = 300) => (v == null ? '' : String(v).slice(0, n));
  const list = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((x) => str(x, 60).trim()).filter(Boolean).slice(0, 12);
  return {
    city: str(b.city, 80).trim(),
    budget: b.budget === '' || b.budget == null ? null : Number(b.budget),
    available_time: str(b.available_time, 40),
    start_time: str(b.start_time, 10),
    mood: str(b.mood, 200),
    interests: list(b.interests),
    constraints: list(b.constraints),
    free_text: str(b.free_text, 1000),
    answers: Array.isArray(b.answers)
      ? b.answers.filter((x) => x && typeof x === 'object').map((x) => ({ q: str(x.q, 200), a: str(x.a, 300) })).filter((x) => x.a).slice(0, 4)
      : [],
  };
}
