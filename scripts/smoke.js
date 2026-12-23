// Smoke test: runs the agent end to end on three inputs and checks the output.
// Usage: npm test   (against a live URL: BASE_URL=https://... npm test)

import '../lib/env.js';

const BASE = process.env.BASE_URL;
// With a key (or EXPECT_LLM=1 against a live URL), a silent fallback to the
// rule-based planner counts as a failure.
const EXPECT_LLM = process.env.EXPECT_LLM === '1' || (!BASE && Boolean(process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY));
let runAgent;
if (!BASE) ({ runAgent } = await import('../lib/agent.js'));
console.log(`target: ${BASE || 'in-process'} | expecting ${EXPECT_LLM ? 'LLM agent' : 'rule-based planner'}`);

async function plan(input) {
  if (!BASE) {
    const events = [];
    const result = await runAgent(input, (e) => events.push(e));
    return { result, events };
  }
  const res = await fetch(`${BASE.replace(/\/$/, '')}/api/plan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  const lines = (await res.text()).trim().split('\n').map((l) => JSON.parse(l));
  const r = lines.find((l) => l.type === 'result');
  return { result: r && { ...r, type: r.result_type }, events: lines };
}

const cases = [
  {
    name: 'example input (Bangalore, veg, avoid crowds)',
    input: { city: 'Bangalore', budget: 2000, available_time: '4 hours', mood: 'tired but wants to do something fun', interests: ['food', 'music', 'walks'], constraints: ['vegetarian', 'avoid crowded places'] },
    check: (r) => {
      const p = r.plan;
      if (r.type !== 'plan') return 'expected a plan';
      if (!p.stops.length) return 'no stops';
      if (p.totals.cost > 2000 * 1.15) return `cost ${p.totals.cost} way over budget`;
      if (p.stops.some((s) => (s.category === 'restaurant' || s.category === 'cafe') && !['only', 'friendly'].includes(s.veg))) return 'non-veg food stop';
      if (p.stops.some((s) => !s.why_it_fits)) return 'missing why_it_fits';
    },
  },
  {
    name: 'vague input asks clarifying questions',
    input: { free_text: 'bored, plan something' },
    check: (r) => (r.type === 'clarify' && r.questions.length >= 1 && r.questions.length <= 2 ? null : `expected clarify, got ${r.type}`),
  },
  {
    name: 'unknown/small city still returns a plan',
    input: { city: 'Zzyzxville', budget: 50, available_time: '3 hours', mood: 'chill', interests: ['books', 'coffee'], constraints: [] },
    check: (r) => (r.type === 'plan' && r.plan.stops.length ? null : `expected a fallback plan, got ${r.type}`),
  },
];

let failed = 0;
for (const c of cases) {
  const t0 = Date.now();
  const { result, events } = await plan(c.input);
  const tools = events.filter((e) => e.type === 'tool_start').map((e) => e.tool);
  let err = result ? c.check(result) : 'no result event';
  if (!err && EXPECT_LLM) {
    if (result.type === 'plan' && !String(result.plan.engine).startsWith('llm:')) err = `plan came from ${result.plan.engine}, not the LLM`;
    if (result.type === 'clarify' && !tools.includes('ask_clarifying_questions')) err = 'clarify came from the fallback, not the LLM';
    const why = events.filter((e) => e.type === 'note' && e.level === 'warn').map((e) => e.text);
    if (err && why.length) err += `\n      notes: ${why.join(' | ')}`;
  }
  console.log(`${err ? 'FAIL' : 'PASS'}  ${c.name}  (${Date.now() - t0} ms; tools: ${tools.join(' > ')})${err ? '\n      ' + err : ''}`);
  if (result?.type === 'plan') {
    const p = result.plan;
    console.log(`      ${p.engine} | ${p.title} | ${p.totals.symbol}${p.totals.cost}/${p.totals.budget} | sources ${JSON.stringify(p.data_sources)}`);
    for (const s of p.stops) console.log(`      ${s.start_time}-${s.end_time} ${s.name} (${s.source}, ${p.totals.symbol}${s.cost})`);
  }
  if (err) failed++;
}
process.exit(failed ? 1 : 0);
