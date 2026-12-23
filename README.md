# Saturday Planner

You tell the agent your city, budget, time, mood, interests and constraints, and it plans a Saturday around them. It pulls **real places from OpenStreetMap**, builds a timed plan, checks that plan in code against your constraints, and streams a trace of every tool call while it works.

**Live:** `<LIVE_URL>`

## How it works

```
browser ──POST /api/plan──▶ api/plan.js ──▶ lib/agent.js  (LLM tool-use loop; lib/llm.js: Gemini or Claude)
   ▲                                          │
   └──── NDJSON stream of trace events ◀──────┤ tools (lib/tools.js)
                                              │  parse_preferences
                                              │  get_activity_options ─┐ OpenStreetMap (Nominatim + Overpass)
                                              │  get_food_options ─────┘ + curated list (lib/data.js)
                                              │  estimate_cost      (place cost + travel legs)
                                              │  validate_plan      (time, hours, travel, budget, veg, crowds, energy)
                                              │  submit_final_plan  (re-validated in code; rejected → model revises)
                                              │  ask_clarifying_questions
                                              └─ fallback: lib/planner.js (rule-based, same tools, no LLM)
```

* **The model drives the steps.** Gemini (`gemini-helium`, on the free tier) decides which tools to call. If it hits a rate limit, the agent retries once on `gemini-3.5-flash-lite`. Setting `LLM_PROVIDER=anthropic` switches to Claude without code changes. Activity and food lookups run in parallel. A plan only counts once `submit_final_plan` passes validation. The validator rejects any place_id the tools never returned, so the model can't invent places.
* **The data is real.** Activity and food options come live from OpenStreetMap: parks, galleries, museums, music venues, bookshops, and cafés and restaurants tagged vegetarian. Bangalore, Mumbai and Delhi also have a hand-curated list with prices, crowd levels and hours. OSM carries no prices, so live places use a price table per country. The UI labels every price as an estimate.
* **It explains itself.** Every stop gets a "why it fits" line. When the validator raises warnings (a busy place, slightly over budget, a long hop on a tired day), the model has to explain them as trade-offs before the plan is accepted. Each plan also comes with a backup.

### Failure handling

| Situation | What happens |
|---|---|
| Vague input ("bored, plan something") | The agent asks 1–2 clarifying questions, then plans from your answers |
| OpenStreetMap slow or down | 7–9 s timeout, a second Overpass mirror, then the curated list |
| Unknown or tiny city | Generic plan, clearly labelled as generic |
| Nothing matches the diet or budget filters | Generic fallback options, with a note saying so |
| Plan breaks a rule (closed place, impossible travel, over budget) | `submit_final_plan` rejects it and the model fixes it |
| No API key, bad key, rate limit, API outage, blocked response | Rule-based planner over the same tools. The trace says "LLM unavailable" |
| Agent runs past 45 s (each model call is capped to the time remaining) | Finishes with the rule-based planner, reusing the data already fetched |

## Run locally

Requires Node 20 or newer.

```bash
npm install
cp .env.example .env    # add GEMINI_API_KEY (free at aistudio.google.com); without it the rule-based planner runs
npm start               # http://localhost:3000
```

Test (about 5 s without a key; about 1 min with one, since it calls the LLM):

```bash
npm test                                   # runs the agent in-process on 3 cases
BASE_URL=https://<your-deploy> npm test    # same checks against a live deployment
```

Optional env vars:

* `GEMINI_MODEL` (default `gemini-helium`)
* `GEMINI_FALLBACK_MODEL` (default `gemini-3.5-flash-lite`)
* `PLANNER_DEADLINE_MS` (default `45000`)
* For Claude: `LLM_PROVIDER=anthropic` plus `ANTHROPIC_API_KEY`. `PLANNER_MODEL` and `PLANNER_EFFORT` tune the Claude call.

With a key present, `npm test` fails if any case quietly falls back to the rule-based planner. Add `EXPECT_LLM=1` to get the same check against a live URL.

## Deploy (Vercel)

```bash
npx vercel link
npx vercel env add GEMINI_API_KEY production
npx vercel --prod
```

No framework or build step. Vercel serves `public/` and runs `api/plan.js` as a Node function (60 s max).

## Decisions and trade-offs

* **Plain Node, no framework.** That's two runtime files plus one HTML page, so there's less to break in two hours.
* **I wrote the agent loop by hand instead of using an SDK runner,** so every call, revision and fallback streams to the trace as it happens.
* **Validation lives in code, not in the prompt.** Time windows, travel time between stops, opening hours, budget, veg and crowd rules are all checked deterministically, and the LLM has to satisfy them.
* **Gemini over REST, with no SDK.** It's free to run, so graders can click as much as they like. A single interface in `lib/llm.js` keeps the agent loop independent of the provider. Model turns are passed back unchanged, which also returns Gemini's thought signatures as the API requires.
* **Known limits:** OSM hours are passed through raw, and only curated places get hard hours checks. Crowd levels for live places are a heuristic (well-known places count as busier). Travel time is straight-line distance × 1.3 at city speeds.

## How I used AI tools

I built this with Claude Code in a single session. Claude wrote most of the code from my spec: the tool set, the validator-in-the-loop design, OSM with curated and generic fallbacks, and the rule-based safety net. I set the architecture and the failure cases to cover, then checked each path with the smoke test before deploying.
