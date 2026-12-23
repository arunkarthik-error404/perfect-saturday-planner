// Tool implementations shared by the LLM agent and the rule-based fallback.
// Every place the agent can put in a plan has to come out of these tools, and
// validatePlan() checks the plan in code (time, budget, constraints, hours).

import { curatedFor, currencyFor, priceTable, genericPlaces, KNOWN_CITIES } from './data.js';
import { geocode, fetchActivityElements, fetchFoodElements } from './osm.js';

// ---------- small helpers ----------

export const toMin = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const fromMin = (min) => {
  const m = Math.max(0, Math.round(min));
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export function km(a, b) {
  if (a?.lat == null || b?.lat == null) return null;
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function parseDurationMinutes(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v <= 16 ? Math.round(v * 60) : Math.round(v);
  const s = String(v).toLowerCase();
  if (/whole day|full day|all day/.test(s)) return 8 * 60;
  if (/half day|half-day/.test(s)) return 4 * 60;
  if (/afternoon/.test(s)) return 4 * 60;
  if (/evening/.test(s)) return 3 * 60;
  let total = 0, found = false;
  const h = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/.exec(s);
  if (h) { total += Number(h[1]) * 60; found = true; }
  const m = /(\d+)\s*(?:minutes?|mins?|m)\b/.exec(s);
  if (m) { total += Number(m[1]); found = true; }
  if (!found && /^\d+(\.\d+)?$/.test(s.trim())) return parseDurationMinutes(Number(s));
  return found ? Math.round(total) : null;
}

function parseClock(s) {
  const m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(String(s || ''));
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (!ap && h >= 1 && h <= 7) h += 12; // "from 4" on a Saturday means 4pm
  if (h > 23 || min > 59) return null;
  return fromMin(h * 60 + min);
}

// ---------- parsePreferences ----------

const INTEREST_WORDS = {
  food: ['food', 'eat', 'eating', 'foodie', 'cuisine', 'brunch', 'lunch', 'dinner', 'snack', 'dosa'],
  coffee: ['coffee', 'cafe', 'café', 'tea', 'chai'],
  music: ['music', 'concert', 'gig', 'jazz', 'live music', 'band'],
  walks: ['walk', 'walks', 'walking', 'stroll', 'hike', 'hiking', 'promenade'],
  nature: ['nature', 'park', 'garden', 'lake', 'green', 'outdoors', 'sunset'],
  art: ['art', 'gallery', 'galleries', 'painting', 'exhibition'],
  culture: ['culture', 'museum', 'heritage', 'history', 'historic'],
  books: ['book', 'books', 'reading', 'bookstore', 'bookshop', 'library'],
  theatre: ['theatre', 'theater', 'play', 'drama', 'standup', 'stand-up', 'comedy'],
  nightlife: ['bar', 'pub', 'nightlife', 'drinks', 'brewery'],
  movies: ['movie', 'movies', 'cinema', 'film'],
  shopping: ['shopping', 'shop', 'market', 'flea'],
};
const LOW_ENERGY = ['tired', 'exhausted', 'lazy', 'sleepy', 'chill', 'relaxed', 'low energy', 'drained', 'sore', 'hungover', 'calm', 'slow'];
const HIGH_ENERGY = ['energetic', 'adventurous', 'active', 'pumped', 'excited', 'hyper', 'restless'];

function words(s) { return ` ${String(s || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ')} `; }
function hasWord(text, w) { return text.includes(` ${w} `) || text.includes(` ${w}s `); }

export function parsePreferences(input = {}) {
  const free = String(input.free_text || '').trim();
  const t = words(free);
  const assumptions = [];

  // city
  let city = String(input.city || '').trim();
  if (!city && free) {
    city = KNOWN_CITIES.find((c) => t.includes(` ${c.toLowerCase()} `)) || '';
    if (!city) {
      const m = /\b(?:in|at|around)\s+([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)/.exec(free);
      if (m && !/^(The|A|My|Saturday|Morning|Evening|Afternoon)$/.test(m[1])) city = m[1];
    }
  }
  // A short answer to "Which city?" is the city itself.
  const answers = Array.isArray(input.answers) ? input.answers : [];
  if (!city) {
    const a = answers.find((x) => /city/i.test(x.q) && /^[\p{L}][\p{L} .'-]{1,40}$/u.test(x.a.trim()))?.a.trim() || '';
    city = KNOWN_CITIES.find((c) => words(a).includes(` ${c.toLowerCase()} `)) || a.replace(/^(i'?m |in |at )+/i, '');
  }

  // budget
  let budget = Number(input.budget);
  if (!Number.isFinite(budget) || budget <= 0) {
    budget = null;
    const m = /(?:₹|rs\.?|inr|\$|usd|£|€|budget(?:\s+(?:of|is))?)\s*([\d,]+)/i.exec(free) ||
      /([\d,]{3,})\s*(?:rs|rupees|inr|bucks|dollars|usd|eur|gbp)/i.exec(free);
    if (m) budget = Number(m[1].replace(/,/g, ''));
  }

  // time
  let available = parseDurationMinutes(input.available_time);
  if (available == null) available = parseDurationMinutes(free.match(/\d+(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?)\b|whole day|full day|half day|afternoon|evening/i)?.[0]);
  const timeMissing = available == null;
  if (timeMissing) { available = 240; assumptions.push('No time window given, assumed 4 hours.'); }
  available = Math.min(Math.max(available, 60), 12 * 60);

  let start = input.start_time ? parseClock(input.start_time) : null;
  if (!start) {
    const m = /(?:from|at|start(?:ing)?(?: at)?|after)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i.exec(free);
    if (m) start = parseClock(m[1]);
  }
  if (!start) {
    start = /morning/.test(t) ? '09:00' : /evening|night/.test(t) ? '17:00' : '15:00';
    assumptions.push(`No start time given, assumed ${start} on Saturday.`);
  }

  // mood / energy
  const mood = String(input.mood || '').trim() || (free ? free.slice(0, 160) : '');
  const mw = words(mood);
  let energy = 'medium';
  if (LOW_ENERGY.some((w) => mw.includes(` ${w} `) || mw.includes(` ${w}`))) energy = 'low';
  else if (HIGH_ENERGY.some((w) => mw.includes(` ${w}`))) energy = 'high';

  // interests
  const rawInterests = Array.isArray(input.interests) ? input.interests : String(input.interests || '').split(',');
  const interestText = words(rawInterests.join(' ') + ' ' + free);
  const interests = Object.keys(INTEREST_WORDS).filter((k) => INTEREST_WORDS[k].some((w) => hasWord(interestText, w)));

  // constraints
  const rawConstraints = (Array.isArray(input.constraints) ? input.constraints : String(input.constraints || '').split(','))
    .map((c) => String(c).trim()).filter(Boolean);
  const ct = words(rawConstraints.join(' ') + ' ' + free);
  const constraints = {
    vegetarian: /\b(veg|vegetarian|vegan|jain)\b/.test(ct),
    vegan: /\bvegan\b/.test(ct),
    avoid_crowds: /crowd|quiet|calm|peaceful|not busy|avoid busy/.test(ct),
    no_alcohol: /no alcohol|sober|teetotal|don t drink|dont drink|no drinks/.test(ct),
    accessible: /wheelchair|accessible|mobility|knee|can t walk much|cant walk much/.test(ct),
  };

  const missing = [];
  const questions = [];
  if (!city) { missing.push('city'); questions.push('Which city will you be in on Saturday?'); }
  // Ask about interests at most once; after any answer, plan with what we have.
  if (!answers.length && !interests.length && !String(input.mood || '').trim() && free.split(/\s+/).length < 6) {
    missing.push('interests');
    questions.push('What sounds fun right now: food, music, a walk, art, or something very low-key?');
  }

  return {
    city,
    budget,
    available_minutes: available,
    start_time: start,
    end_time: fromMin(toMin(start) + available),
    mood,
    energy,
    interests,
    constraints,
    raw_constraints: rawConstraints,
    missing,
    clarifying_questions: questions.slice(0, 2),
    needs_clarification: missing.length > 0,
    assumptions,
  };
}

// ---------- per-request context ----------

export class Ctx {
  constructor(prefs) {
    this.prefs = prefs;
    this.places = new Map();
    this.geo = null;
    this.currency = 'INR';
    this.sources = {};
  }
  get symbol() { return priceTable(this.currency).symbol; }
  remember(list) { for (const p of list) this.places.set(p.id, p); }
}

// Cache the promise, not the result: the agent calls the activity and food
// tools in parallel, and Nominatim allows ~1 request/second.
function resolveCity(ctx, city) {
  if (!ctx.resolving || ctx.resolving.city !== city) ctx.resolving = { city, promise: doResolveCity(ctx, city) };
  return ctx.resolving.promise;
}

async function doResolveCity(ctx, city) {
  const curated = curatedFor(city);
  let geo = null, geoError = null;
  try {
    geo = await geocode(city);
  } catch (e) {
    geoError = e.message;
  }
  if (!geo && curated) {
    const p = curated.places[0];
    geo = { name: city, lat: p.lat, lon: p.lon, countryCode: 'in', approx: true };
  }
  if (geo) geo.query = city;
  ctx.geo = geo;
  ctx.currency = curated?.currency || currencyFor(geo?.countryCode);
  if (ctx.prefs.budget == null) {
    ctx.prefs.budget = ctx.currency === 'INR' ? 2000 : 100;
    ctx.prefs.assumptions.push(`No budget given, assumed ${priceTable(ctx.currency).symbol}${ctx.prefs.budget} per person.`);
  }
  return { city, geo, geoError, curated };
}

// ---------- OSM element -> place ----------

const CAT_INFO = {
  park: { tags: ['walks', 'nature'], duration: 60 },
  garden: { tags: ['walks', 'nature'], duration: 60 },
  nature_reserve: { tags: ['walks', 'nature'], duration: 90, energy: 'high' },
  museum: { tags: ['culture'], duration: 75 },
  gallery: { tags: ['art', 'culture'], duration: 60 },
  viewpoint: { tags: ['walks', 'nature'], duration: 30, energy: 'medium' },
  attraction: { tags: ['culture', 'walks'], duration: 60, energy: 'medium' },
  arts_centre: { tags: ['art', 'music', 'culture', 'theatre'], duration: 90 },
  theatre: { tags: ['theatre', 'culture'], duration: 120 },
  music_venue: { tags: ['music', 'nightlife'], duration: 120 },
  cinema: { tags: ['movies'], duration: 150 },
  books: { tags: ['books', 'shopping'], duration: 40 },
  cafe: { tags: ['food', 'coffee'], duration: 45 },
  restaurant: { tags: ['food'], duration: 60 },
};

function osmToPlace(el, geo, currency) {
  const tg = el.tags || {};
  const category = tg.shop === 'books' ? 'books'
    : tg.leisure || (tg.tourism && tg.tourism) || tg.amenity;
  const info = CAT_INFO[category];
  if (!info || !tg.name) return null;
  const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
  const famous = Boolean(tg.wikidata || tg.wikipedia);
  const isFood = category === 'cafe' || category === 'restaurant';
  let crowd = 'low';
  if (famous) crowd = ['attraction', 'museum', 'restaurant'].includes(category) ? 'high' : 'medium';
  else if (tg.brand || category === 'cinema' || category === 'park') crowd = 'medium';
  let veg = undefined;
  if (isFood) {
    const dv = tg['diet:vegetarian'], cu = String(tg.cuisine || '').toLowerCase();
    veg = dv === 'only' || /vegetarian|vegan/.test(cu) ? 'only' : dv === 'yes' ? 'friendly' : dv === 'no' ? 'no' : 'unknown';
  }
  const dist = km(geo, { lat, lon });
  return {
    id: `osm-${el.type[0]}${el.id}`,
    name: tg.name,
    kind: isFood ? 'food' : 'activity',
    category,
    tags: info.tags,
    area: tg['addr:suburb'] || tg['addr:neighbourhood'] || tg['addr:street'] || (dist != null ? `${dist.toFixed(1)} km from centre` : ''),
    lat, lon,
    cost: priceTable(currency)[category] ?? null,
    cost_is_estimate: true,
    duration: info.duration,
    crowd,
    energy: info.energy || 'low',
    veg,
    hours: null,
    opening_hours_raw: tg.opening_hours || null,
    cuisine: tg.cuisine || undefined,
    note: [tg.cuisine && `Cuisine: ${tg.cuisine.replace(/;/g, ', ')}`, famous && 'Well-known spot', tg.website && 'Has a website'].filter(Boolean).join('. '),
    source: 'openstreetmap',
  };
}

// ---------- scoring ----------

export function scorePlace(p, prefs, budget) {
  let s = 0;
  const matched = (p.tags || []).filter((t) => prefs.interests.includes(t));
  s += matched.length * 3;
  if (prefs.constraints.avoid_crowds) s -= p.crowd === 'high' ? 5 : p.crowd === 'medium' ? 1 : -1;
  if (prefs.energy === 'low') s -= p.energy === 'high' ? 4 : p.energy === 'medium' ? 1 : -1;
  if (prefs.energy === 'high' && p.energy !== 'low') s += 1;
  if (p.cost != null && budget) s -= p.cost > budget * 0.6 ? 4 : p.cost > budget * 0.35 ? 1 : 0;
  if (p.source === 'curated') s += 1; // richer, verified-by-hand detail
  if (p.distance_km != null) s -= Math.min(p.distance_km, 15) / 4;
  return { score: Math.round(s * 10) / 10, matched };
}

function compact(p, ctx) {
  return {
    place_id: p.id,
    name: p.name,
    category: p.category,
    area: p.area,
    distance_from_centre_km: p.distance_km != null ? Number(p.distance_km.toFixed(1)) : null,
    est_cost_per_person: p.cost == null ? 'unknown' : `${ctx.symbol}${p.cost}`,
    typical_duration_min: p.duration,
    crowd_level: p.crowd,
    energy_needed: p.energy,
    vegetarian: p.veg,
    hours: p.hours ? `${p.hours[0]}-${p.hours[1]}` : p.opening_hours_raw || 'unknown',
    matches_interests: p.matched,
    note: p.note || undefined,
    source: p.source,
    fit_score: p.score,
  };
}

function dedupeByName(list) {
  // Curated entries come first, so they win over OSM duplicates like
  // "Cubbon Park" vs "Cubbon Park Circle". Junctions named "Circle" are dropped.
  const keys = [];
  return list.filter((p) => {
    if (p.source === 'openstreetmap' && /\b(circle|junction|signal)\b/i.test(p.name)) return false;
    const k = p.name.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]/g, '');
    if (keys.some((x) => x.startsWith(k) || k.startsWith(x))) return false;
    keys.push(k);
    return true;
  });
}

function rank(ctx, list) {
  return list
    .map((p) => {
      p.distance_km = ctx.geo && p.lat != null ? km(ctx.geo, p) : null;
      const { score, matched } = scorePlace(p, ctx.prefs, ctx.prefs.budget);
      return Object.assign(p, { score, matched });
    })
    .sort((a, b) => b.score - a.score);
}

// ---------- getActivityOptions ----------

export async function getActivityOptions(ctx, { city, interests }) {
  if (interests?.length) ctx.prefs.interests = [...new Set([...ctx.prefs.interests, ...interests.map((i) => i.toLowerCase())])];
  const { geo, geoError, curated } = await resolveCity(ctx, city);
  const curatedActs = (curated?.places || []).filter((p) => p.kind === 'activity').map((p) => ({ ...p, source: 'curated' }));
  let live = [], liveError = null;
  if (geo && !geo.approx) {
    try {
      live = (await fetchActivityElements(geo)).map((e) => osmToPlace(e, geo, ctx.currency)).filter(Boolean);
    } catch (e) {
      liveError = e.name === 'AbortError' ? 'OpenStreetMap timed out' : e.message;
    }
  } else if (geoError) liveError = `geocoding failed: ${geoError}`;

  let pool = dedupeByName([...curatedActs, ...live]);
  let source = live.length && curatedActs.length ? 'openstreetmap+curated' : live.length ? 'openstreetmap' : curatedActs.length ? 'curated' : 'generic';
  if (!pool.length) pool = genericPlaces(city).filter((p) => p.kind === 'activity').map((p) => ({ ...p, source: 'generic' }));

  const ranked = rank(ctx, pool);
  // Keep variety: at most 3 per category in what we show the model.
  const perCat = {};
  const top = ranked.filter((p) => (perCat[p.category] = (perCat[p.category] || 0) + 1) <= 3).slice(0, 12);
  ctx.remember(top);
  ctx.sources.activities = source;
  return {
    city: geo?.name || city,
    data_source: source,
    live_data_note: liveError ? `Live data unavailable (${liveError}); using ${source} data.` : undefined,
    currency: ctx.currency,
    options: top.map((p) => compact(p, ctx)),
  };
}

// ---------- getFoodOptions ----------

export async function getFoodOptions(ctx, { city, budget, constraints }) {
  if (budget) ctx.prefs.budget = budget;
  if (constraints?.length) {
    const c = words(constraints.join(' '));
    if (/veg|vegetarian|vegan|jain/.test(c)) ctx.prefs.constraints.vegetarian = true;
    if (/crowd|quiet|calm/.test(c)) ctx.prefs.constraints.avoid_crowds = true;
  }
  const { geo, curated } = await resolveCity(ctx, city);
  const vegOnly = ctx.prefs.constraints.vegetarian;
  const curatedFood = (curated?.places || []).filter((p) => p.kind === 'food').map((p) => ({ ...p, source: 'curated' }));
  let live = [], liveError = null;
  if (geo && !geo.approx) {
    try {
      live = (await fetchFoodElements(geo, { vegOnly })).map((e) => osmToPlace(e, geo, ctx.currency)).filter(Boolean);
    } catch (e) {
      liveError = e.name === 'AbortError' ? 'OpenStreetMap timed out' : e.message;
    }
  }
  let pool = dedupeByName([...curatedFood, ...live]);
  const excluded = [];
  pool = pool.filter((p) => {
    if (vegOnly && !['only', 'friendly'].includes(p.veg)) { excluded.push(`${p.name} (not confirmed vegetarian)`); return false; }
    if (p.cost != null && p.cost > ctx.prefs.budget * 0.75) { excluded.push(`${p.name} (too expensive)`); return false; }
    return true;
  });
  let source = live.length && curatedFood.length ? 'openstreetmap+curated' : live.length ? 'openstreetmap' : curatedFood.length ? 'curated' : 'generic';
  let fallbackNote;
  if (!pool.length) {
    pool = genericPlaces(city).filter((p) => p.kind === 'food' && (!vegOnly || p.veg)).map((p) => ({ ...p, source: 'generic' }));
    source = 'generic';
    fallbackNote = 'No specific places matched every constraint; returning generic options. Tell the user the plan is generic for food.';
  }
  const ranked = rank(ctx, pool);
  // Slightly prefer cafés for low-energy moods.
  if (ctx.prefs.energy === 'low') ranked.forEach((p) => { if (p.category === 'cafe') p.score += 0.5; });
  ranked.sort((a, b) => b.score - a.score);
  const top = ranked.slice(0, 8);
  ctx.remember(top);
  ctx.sources.food = source;
  return {
    data_source: source,
    live_data_note: liveError ? `Live data unavailable (${liveError}); using ${source} data.` : undefined,
    fallback_note: fallbackNote,
    filters_applied: { vegetarian_only: vegOnly, max_cost_per_person: `${ctx.symbol}${Math.round(ctx.prefs.budget * 0.75)}` },
    excluded_examples: excluded.slice(0, 4),
    options: top.map((p) => compact(p, ctx)),
  };
}

// ---------- estimateCost ----------

function legBetween(ctx, a, b) {
  const d = km(a, b);
  if (d == null) return { km: null, minutes: 20, cost: priceTable(ctx.currency).km * 5, mode: 'cab/auto (distance unknown, assumed 5 km)' };
  const road = d * 1.3;
  if (road <= 1.2) return { km: Number(road.toFixed(1)), minutes: Math.ceil((road / 4.5) * 60), cost: 0, mode: 'walk' };
  const speed = ctx.currency === 'INR' ? 18 : 22;
  return {
    km: Number(road.toFixed(1)),
    minutes: Math.ceil((road / speed) * 60) + 5,
    cost: Math.round(road * priceTable(ctx.currency).km),
    mode: ctx.currency === 'INR' ? 'auto/cab' : 'cab/transit',
  };
}

function placeCost(ctx, p) {
  if (p.cost != null) return p.cost;
  return priceTable(ctx.currency)[p.category] ?? 0;
}

export function estimateCost(ctx, { stops }) {
  const out = [];
  const legs = [];
  let total = 0;
  const unknown = [];
  (stops || []).forEach((s, i) => {
    const p = ctx.places.get(s.place_id);
    if (!p) { unknown.push(s.place_id); return; }
    const c = placeCost(ctx, p);
    total += c;
    out.push({ place_id: p.id, name: p.name, cost: c, estimate: p.cost == null || p.cost_is_estimate || p.source !== 'curated' });
    const next = ctx.places.get(stops[i + 1]?.place_id);
    if (next) {
      const leg = legBetween(ctx, p, next);
      total += leg.cost;
      legs.push({ from: p.name, to: next.name, ...leg });
    }
  });
  const budget = ctx.prefs.budget;
  return {
    currency: ctx.currency,
    stops: out,
    travel: legs,
    total: Math.round(total),
    budget,
    remaining: Math.round(budget - total),
    over_budget_by: total > budget ? Math.round(total - budget) : 0,
    unknown_place_ids: unknown.length ? unknown : undefined,
  };
}

// ---------- validatePlan ----------

export function validatePlan(ctx, { stops, tradeoffs = [] }) {
  const errors = [], warnings = [];
  const prefs = ctx.prefs;
  const seen = new Set();
  const start = toMin(prefs.start_time), limit = start + prefs.available_minutes;
  if (!stops?.length) errors.push('Plan has no stops.');
  let prev = null, prevPlace = null;
  for (const s of stops || []) {
    const p = ctx.places.get(s.place_id);
    if (!p) { errors.push(`"${s.place_id}" is not a place returned by the tools. Only use place_ids from get_activity_options / get_food_options.`); continue; }
    if (seen.has(p.id)) errors.push(`${p.name} appears twice.`);
    seen.add(p.id);
    const a = toMin(s.start_time), b = toMin(s.end_time);
    if (a == null || b == null || b <= a) { errors.push(`${p.name}: invalid times ${s.start_time}-${s.end_time} (use HH:MM, end after start).`); continue; }
    if (a < start - 5) errors.push(`${p.name} starts at ${s.start_time}, before the user's start time ${prefs.start_time}.`);
    if (b > limit + 15) errors.push(`${p.name} ends at ${s.end_time}, after the time window ends at ${fromMin(limit)}.`);
    if (b - a < p.duration * 0.5) warnings.push(`${p.name}: only ${b - a} min planned; it typically needs ~${p.duration} min.`);
    if (p.hours) {
      const [o, c] = p.hours.map(toMin);
      if (a < o || b > c) errors.push(`${p.name} is open ${p.hours[0]}-${p.hours[1]}, but the plan has it at ${s.start_time}-${s.end_time}.`);
    }
    if (prevPlace) {
      const leg = legBetween(ctx, prevPlace, p);
      if (a - prev < leg.minutes - 5) errors.push(`Only ${a - prev} min between ${prevPlace.name} and ${p.name}, but travel takes ~${leg.minutes} min (${leg.km ?? '?'} km).`);
      if (prefs.energy === 'low' && leg.km > 10) warnings.push(`Long ${leg.km} km hop to ${p.name} for a low-energy day.`);
    } else if (a < start - 5) {
      // already reported
    }
    if (prefs.constraints.vegetarian && (p.kind === 'food' || p.veg) && !['only', 'friendly'].includes(p.veg)) {
      errors.push(`${p.name} is not confirmed vegetarian-friendly.`);
    }
    if (prefs.constraints.avoid_crowds && p.crowd === 'high') warnings.push(`${p.name} is usually crowded on Saturdays, but the user wants to avoid crowds.`);
    if (prefs.energy === 'low' && p.energy === 'high') warnings.push(`${p.name} is physically demanding for a tired user.`);
    prev = b; prevPlace = p;
  }
  if (prefs.energy === 'low' && (stops?.length || 0) > 4) warnings.push('More than 4 stops is a lot for a low-energy day.');
  if (prefs.interests.includes('food') && prefs.available_minutes >= 180 && !(stops || []).some((s) => ctx.places.get(s.place_id)?.kind === 'food')) {
    warnings.push('User likes food and has 3+ hours, but no food stop is planned.');
  }
  const cost = estimateCost(ctx, { stops: stops || [] });
  if (cost.total > prefs.budget * 1.15) errors.push(`Total ${ctx.symbol}${cost.total} is more than 15% over the ${ctx.symbol}${prefs.budget} budget.`);
  else if (cost.total > prefs.budget) warnings.push(`Total ${ctx.symbol}${cost.total} is slightly over the ${ctx.symbol}${prefs.budget} budget.`);
  const lastEnd = prev;
  const needTradeoffs = warnings.length > 0 && !(tradeoffs || []).filter((x) => String(x).trim()).length;
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    trade_offs_required: warnings.length > 0,
    missing_trade_off_explanations: needTradeoffs || undefined,
    summary: {
      total_cost: cost.total,
      budget: prefs.budget,
      currency: ctx.currency,
      window: `${prefs.start_time}-${fromMin(limit)}`,
      plan_ends: lastEnd != null ? fromMin(lastEnd) : null,
    },
    cost,
  };
}

// ---------- submit (final plan, validated in code) ----------

export function finalizePlan(ctx, plan, { engine }) {
  const v = validatePlan(ctx, plan);
  const problems = [...v.errors];
  if (v.missing_trade_off_explanations) problems.push(`Explain these in "tradeoffs": ${v.warnings.join(' | ')}`);
  if (problems.length) return { ok: false, problems, validation: v };
  const legsByFrom = Object.fromEntries(v.cost.travel.map((l) => [l.from, l]));
  const stops = plan.stops.map((s) => {
    const p = ctx.places.get(s.place_id);
    const leg = legsByFrom[p.name];
    return {
      ...s,
      name: p.name,
      area: p.area,
      category: p.category,
      cost: placeCost(ctx, p),
      cost_is_estimate: p.cost == null || p.source !== 'curated',
      crowd: p.crowd,
      veg: p.veg,
      source: p.source,
      hours: p.hours ? `${p.hours[0]}-${p.hours[1]}` : p.opening_hours_raw,
      maps_url: p.lat != null ? `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=17/${p.lat}/${p.lon}` : null,
      travel_to_next: leg ? { km: leg.km, minutes: leg.minutes, cost: leg.cost, mode: leg.mode } : null,
    };
  });
  return {
    ok: true,
    plan: {
      title: plan.title,
      summary: plan.summary,
      stops,
      tradeoffs: plan.tradeoffs || [],
      backup_plan: plan.backup_plan,
      assumptions: [...new Set([...(ctx.prefs.assumptions || []), ...(plan.assumptions || [])])],
      warnings: v.warnings,
      totals: { cost: v.summary.total_cost, budget: ctx.prefs.budget, currency: ctx.currency, symbol: ctx.symbol, window: v.summary.window, ends: v.summary.plan_ends },
      data_sources: ctx.sources,
      engine,
    },
  };
}
