// Rule-based planner. Runs the same tools as the LLM agent and builds a plan
// greedily. Used when there is no API key, the model call fails, or the agent
// runs past its time budget, so the app never returns an empty screen.

import { getActivityOptions, getFoodOptions, estimateCost, validatePlan, finalizePlan, toMin, fromMin, km } from './tools.js';

function travelMinutes(ctx, a, b) {
  const d = km(a, b);
  if (d == null) return 20;
  const road = d * 1.3;
  if (road <= 1.2) return Math.ceil((road / 4.5) * 60);
  return Math.ceil((road / (ctx.currency === 'INR' ? 18 : 22)) * 60) + 5;
}

function openAt(p, a, b) {
  if (!p.hours) return true;
  const [o, c] = p.hours.map(toMin);
  return a >= o && b <= c;
}

function why(ctx, p) {
  const prefs = ctx.prefs;
  const bits = [];
  if (p.matched?.length) bits.push(`matches your interest in ${p.matched.join(' & ')}`);
  if (prefs.energy === 'low' && p.energy === 'low') bits.push('easy on energy');
  if (prefs.constraints.avoid_crowds && p.crowd === 'low') bits.push('usually quiet');
  if (prefs.constraints.vegetarian && p.veg === 'only') bits.push('fully vegetarian');
  else if (prefs.constraints.vegetarian && p.veg === 'friendly') bits.push('has vegetarian options');
  const c = p.cost ?? 0;
  bits.push(c === 0 ? 'free' : `about ${ctx.symbol}${c}`);
  return bits.join(', ').replace(/^./, (s) => s.toUpperCase()) + '.';
}

const DO = {
  park: 'Slow loop on the shaded paths, then sit by the water or lawn for a bit.',
  garden: 'Easy walk through the garden; find a bench and switch off.',
  street: 'Unhurried stroll; duck into whatever shop or café catches your eye.',
  museum: 'Pick one or two galleries rather than doing it all.',
  gallery: 'Browse the current exhibition at your own pace.',
  books: 'Browse the shelves and pick one book for later.',
  arts_centre: 'Check what is on today: a concert, talk or screening.',
  music_venue: 'Grab a seat early and settle in for the live set.',
  theatre: 'Catch the day\'s show; book at the counter or online.',
  cinema: 'Pick a film from today\'s listings.',
  cafe: 'Coffee and a light bite; a good spot to recharge.',
  restaurant: 'Sit-down meal; ask for the house speciality.',
  viewpoint: 'Take in the view; good around sunset.',
  attraction: 'Look around the main sights at a relaxed pace.',
};

export async function ruleBasedPlan(ctx, emit, { skipFetch = false } = {}) {
  const prefs = ctx.prefs;
  if (!skipFetch) {
    await traced(emit, 'get_activity_options', { city: prefs.city, interests: prefs.interests }, () => getActivityOptions(ctx, { city: prefs.city, interests: prefs.interests }));
    await traced(emit, 'get_food_options', { city: prefs.city, budget: prefs.budget, constraints: prefs.raw_constraints }, () => getFoodOptions(ctx, { city: prefs.city, budget: prefs.budget, constraints: prefs.raw_constraints }));
  }
  const all = [...ctx.places.values()];
  const acts = all.filter((p) => p.kind === 'activity').sort((a, b) => b.score - a.score);
  const foods = all.filter((p) => p.kind === 'food').sort((a, b) => b.score - a.score);

  const start = toMin(prefs.start_time), end = start + prefs.available_minutes;
  const maxStops = prefs.energy === 'low' ? 3 : 4;
  const wantFood = prefs.interests.includes('food') || prefs.available_minutes >= 180;

  // Pick an anchor activity, then a food stop and further activities nearest-first.
  const chosen = [];
  let budgetLeft = prefs.budget;
  const anchor = acts.find((p) => (p.cost ?? 0) <= budgetLeft * 0.6);
  if (anchor) { chosen.push(anchor); budgetLeft -= anchor.cost ?? 0; }
  const near = (from) => (a, b) => (km(from, a) ?? 99) - (km(from, b) ?? 99) - (a.score - b.score) / 3;
  if (wantFood) {
    const food = [...foods].sort(near(anchor || ctx.geo)).find((p) => (p.cost ?? 0) <= budgetLeft * 0.8);
    if (food) { chosen.push(food); budgetLeft -= food.cost ?? 0; }
  }
  for (const p of [...acts].sort(near(chosen[chosen.length - 1] || ctx.geo))) {
    if (chosen.length >= maxStops) break;
    if (chosen.includes(p) || p.score < 0) continue;
    if ((p.cost ?? 0) > budgetLeft * 0.8) continue;
    chosen.push(p); budgetLeft -= p.cost ?? 0;
  }

  // Order: activity first, food in the middle, then the rest; schedule and trim to fit.
  let order = chosen;
  let stops = [];
  while (order.length) {
    stops = [];
    let t = start;
    let ok = true;
    for (let i = 0; i < order.length; i++) {
      const p = order[i];
      if (i > 0) t += travelMinutes(ctx, order[i - 1], p);
      let dur = p.duration;
      // Wait for opening if needed.
      if (p.hours && t < toMin(p.hours[0])) t = toMin(p.hours[0]);
      if (!openAt(p, t, t + dur)) { ok = false; order = order.filter((x) => x !== p); break; }
      stops.push({ place_id: p.id, start_time: fromMin(t), end_time: fromMin(t + dur), what_to_do: [DO[p.category] || 'Spend some unhurried time here.', p.note].filter(Boolean).join(' '), why_it_fits: why(ctx, p) });
      t += dur;
    }
    if (!ok) continue;
    if (t <= end + 10) break;
    // Over time: shrink the last stop, otherwise drop the lowest-scoring one.
    const last = stops[stops.length - 1];
    const overflow = t - end;
    if (toMin(last.end_time) - toMin(last.start_time) - overflow >= 30) {
      last.end_time = fromMin(toMin(last.end_time) - overflow);
      break;
    }
    const weakest = [...order].sort((a, b) => a.score - b.score)[0];
    order = order.filter((x) => x !== weakest);
  }

  await traced(emit, 'estimate_cost', { stops: stops.map((s) => ({ place_id: s.place_id })) }, () => estimateCost(ctx, { stops }));
  const check = await traced(emit, 'validate_plan', { stops }, () => validatePlan(ctx, { stops }));
  const tradeoffs = check.warnings.map((w) => `${w} Kept because it was the best remaining match.`);
  const backup = acts.find((p) => !stops.some((s) => s.place_id === p.id) && p.crowd !== 'high');

  const city = ctx.geo?.name || prefs.city;
  const plan = {
    title: `A ${prefs.energy === 'low' ? 'slow, easy' : prefs.energy === 'high' ? 'packed' : 'relaxed'} Saturday in ${city}`,
    summary: `${stops.length} stops between ${prefs.start_time} and ${stops.at(-1)?.end_time || prefs.end_time}, chosen for ${prefs.interests.join(', ') || 'a mix of things'}${prefs.constraints.avoid_crowds ? ', away from crowds' : ''}.`,
    stops,
    tradeoffs,
    backup_plan: backup ? `If something is closed or busy, swap in ${backup.name} (${backup.area}).` : 'If a place is closed, pick the next option from the lists in the trace.',
    assumptions: ['Built by the rule-based planner (no LLM).'],
  };
  let result = finalizePlan(ctx, plan, { engine: 'rule-based' });
  if (!result.ok) {
    // Never fail silently: return the plan with problems listed as trade-offs.
    plan.tradeoffs = [...plan.tradeoffs, ...result.problems.map((p) => `Heads-up: ${p}`)];
    result = finalizePlan(ctx, plan, { engine: 'rule-based' });
    if (!result.ok) {
      result = { ok: true, plan: { ...plan, warnings: result.problems, totals: { cost: check.summary.total_cost, budget: prefs.budget, currency: ctx.currency, symbol: ctx.symbol, window: check.summary.window }, data_sources: ctx.sources, engine: 'rule-based', stops: stops.map((s) => ({ ...s, name: ctx.places.get(s.place_id)?.name })) } };
    }
  }
  return result.plan;
}

export async function traced(emit, tool, input, fn) {
  const t0 = Date.now();
  emit({ type: 'tool_start', tool, input });
  try {
    const out = await fn();
    emit({ type: 'tool_end', tool, ms: Date.now() - t0, output: out });
    return out;
  } catch (e) {
    emit({ type: 'tool_end', tool, ms: Date.now() - t0, error: e.message });
    throw e;
  }
}
