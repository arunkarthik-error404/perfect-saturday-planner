// Live place data from OpenStreetMap: Nominatim for geocoding, Overpass for
// places. Both are free and keyless; both are rate-limited and sometimes slow,
// so every call has a hard timeout and callers fall back to curated data.

const UA = 'PerfectSaturdayPlanner/1.0 (demo; https://github.com/arunkarthik-error404/perfect-saturday-planner)';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

async function fetchJson(url, opts = {}, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal, headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

const geoCache = new Map();

export async function geocode(city) {
  const key = city.trim().toLowerCase();
  if (geoCache.has(key)) return geoCache.get(key);
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&featuretype=city&q=${encodeURIComponent(city)}`;
  let rows = await fetchJson(url, {}, 6000);
  if (!rows.length) rows = await fetchJson(url.replace('&featuretype=city', ''), {}, 6000);
  if (!rows.length) return null;
  const r = rows[0];
  const geo = {
    name: r.address?.city || r.address?.town || r.name || city,
    lat: Number(r.lat),
    lon: Number(r.lon),
    countryCode: r.address?.country_code || '',
    displayName: r.display_name,
  };
  geoCache.set(key, geo);
  return geo;
}

async function overpass(query, timeoutMs = 9000) {
  let lastErr;
  for (const endpoint of OVERPASS) {
    try {
      return await fetchJson(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
      }, timeoutMs);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

function around(geo, radius) {
  return `(around:${radius},${geo.lat},${geo.lon})`;
}

export async function fetchActivityElements(geo, radius = 6000) {
  const a = around(geo, radius);
  const q = `[out:json][timeout:8];
(
  nwr${a}["leisure"~"^(park|garden|nature_reserve)$"]["name"];
  nwr${a}["tourism"~"^(museum|gallery|viewpoint|attraction)$"]["name"];
  nwr${a}["amenity"~"^(arts_centre|theatre|music_venue|cinema)$"]["name"];
  nwr${a}["shop"="books"]["name"];
);
out center tags 250;`;
  const json = await overpass(q);
  return json.elements || [];
}

export async function fetchFoodElements(geo, { vegOnly }, radius = 5000) {
  const a = around(geo, radius);
  const veg = `nwr${a}["amenity"~"^(restaurant|cafe)$"]["name"]["diet:vegetarian"~"^(yes|only)$"];
  nwr${a}["amenity"~"^(restaurant|cafe)$"]["name"]["cuisine"~"vegetarian|vegan",i];`;
  const all = `nwr${a}["amenity"="cafe"]["name"];
  nwr${a}["amenity"="restaurant"]["name"]["cuisine"];`;
  const q = `[out:json][timeout:8];
(
  ${veg}
  ${vegOnly ? '' : all}
);
out center tags 250;`;
  const json = await overpass(q);
  return json.elements || [];
}
