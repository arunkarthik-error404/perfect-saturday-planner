// Curated fallback dataset. Real places; prices, hours and crowd levels are
// approximate hand estimates (per person, local currency) and are labelled as
// such in the UI. Used when OpenStreetMap is slow/unavailable, and to enrich
// live results for cities we know well.

const A = 'activity';
const F = 'food';

export const CURATED = {
  bangalore: {
    currency: 'INR',
    places: [
      { id: 'blr-cubbon', name: 'Cubbon Park', kind: A, category: 'park', tags: ['walks', 'nature'], area: 'Central (MG Road)', lat: 12.9763, lon: 77.5929, cost: 0, duration: 60, crowd: 'medium', energy: 'low', hours: ['06:00', '18:00'], note: 'Shaded lanes; the inner paths away from the bandstand stay quiet.' },
      { id: 'blr-lalbagh', name: 'Lalbagh Botanical Garden', kind: A, category: 'park', tags: ['walks', 'nature'], area: 'Lalbagh', lat: 12.9507, lon: 77.5848, cost: 30, duration: 75, crowd: 'medium', energy: 'medium', hours: ['06:00', '19:00'], note: 'Large garden with a lake and glasshouse; west gate side is calmer.' },
      { id: 'blr-sankey', name: 'Sankey Tank', kind: A, category: 'park', tags: ['walks', 'nature'], area: 'Malleshwaram', lat: 13.0094, lon: 77.5733, cost: 0, duration: 45, crowd: 'low', energy: 'low', hours: ['05:30', '20:00'], note: 'Lakeside walking track, good at sunset.' },
      { id: 'blr-ngma', name: 'National Gallery of Modern Art', kind: A, category: 'gallery', tags: ['art', 'culture'], area: 'Palace Road', lat: 12.9907, lon: 77.5866, cost: 20, duration: 75, crowd: 'low', energy: 'low', hours: ['10:00', '17:00'], note: 'Indoor, air-conditioned, rarely crowded.' },
      { id: 'blr-vitm', name: 'Visvesvaraya Industrial & Technological Museum', kind: A, category: 'museum', tags: ['culture', 'science'], area: 'Kasturba Road', lat: 12.9752, lon: 77.5963, cost: 85, duration: 90, crowd: 'high', energy: 'medium', hours: ['09:30', '18:00'], note: 'Busy with families on weekends.' },
      { id: 'blr-blossom', name: 'Blossom Book House', kind: A, category: 'books', tags: ['books', 'shopping'], area: 'Church Street', lat: 12.9751, lon: 77.6050, cost: 0, duration: 45, crowd: 'medium', energy: 'low', hours: ['10:30', '21:00'], note: 'Three floors of new and used books; browsing is free.' },
      { id: 'blr-bic', name: 'Bangalore International Centre', kind: A, category: 'arts_centre', tags: ['music', 'culture', 'art'], area: 'Domlur', lat: 12.9611, lon: 77.6413, cost: 200, duration: 90, crowd: 'low', energy: 'low', hours: ['10:00', '21:00'], note: 'Concerts, talks and screenings; check the weekend calendar.' },
      { id: 'blr-windmills', name: 'Windmills Craftworks (live jazz)', kind: A, category: 'music_venue', tags: ['music', 'nightlife', 'food'], area: 'Whitefield', lat: 12.9800, lon: 77.7200, cost: 1500, duration: 120, crowd: 'medium', energy: 'low', hours: ['12:00', '23:30'], veg: 'friendly', note: 'Seated live jazz with food; far east of the city.' },
      { id: 'blr-rangashankara', name: 'Ranga Shankara', kind: A, category: 'theatre', tags: ['culture', 'theatre'], area: 'JP Nagar', lat: 12.9116, lon: 77.5859, cost: 300, duration: 120, crowd: 'medium', energy: 'low', hours: ['11:00', '21:30'], note: 'Theatre with evening shows, usually ~19:30.' },
      { id: 'blr-churchst', name: 'Church Street stroll', kind: A, category: 'street', tags: ['walks', 'shopping', 'books', 'nightlife'], area: 'Church Street', lat: 12.9749, lon: 77.6045, cost: 0, duration: 45, crowd: 'high', energy: 'medium', hours: ['00:00', '23:59'], note: 'Lively pedestrian street; packed on Saturday evenings.' },
      { id: 'blr-mtr', name: 'Mavalli Tiffin Rooms (MTR)', kind: F, category: 'restaurant', tags: ['food'], area: 'Lalbagh Road', lat: 12.9553, lon: 77.5856, cost: 300, duration: 60, crowd: 'high', energy: 'low', veg: 'only', hours: ['06:30', '21:00'], note: 'Iconic South Indian meals; weekend queues are common.' },
      { id: 'blr-vb', name: 'Vidyarthi Bhavan', kind: F, category: 'restaurant', tags: ['food'], area: 'Basavanagudi', lat: 12.9450, lon: 77.5714, cost: 200, duration: 45, crowd: 'high', energy: 'low', veg: 'only', hours: ['06:30', '21:00'], note: 'Famous crisp dosas; expect a wait on weekends.' },
      { id: 'blr-brahmins', name: "Brahmin's Coffee Bar", kind: F, category: 'cafe', tags: ['food', 'coffee'], area: 'Shankarapuram', lat: 12.9530, lon: 77.5670, cost: 100, duration: 30, crowd: 'medium', energy: 'low', veg: 'only', hours: ['06:00', '19:00'], note: 'Standing-only idli-vada-coffee spot.' },
      { id: 'blr-dyu', name: 'Dyu Art Cafe', kind: F, category: 'cafe', tags: ['food', 'coffee', 'art'], area: 'Koramangala', lat: 12.9343, lon: 77.6272, cost: 600, duration: 75, crowd: 'low', energy: 'low', veg: 'friendly', hours: ['10:00', '22:00'], note: 'Quiet courtyard café in an old house.' },
      { id: 'blr-greentheory', name: 'Green Theory', kind: F, category: 'restaurant', tags: ['food'], area: 'Residency Road', lat: 12.9690, lon: 77.6030, cost: 1000, duration: 75, crowd: 'low', energy: 'low', veg: 'only', hours: ['12:00', '23:00'], note: 'Calm all-vegetarian restaurant with a garden feel.' },
      { id: 'blr-koshys', name: "Koshy's", kind: F, category: 'restaurant', tags: ['food', 'coffee'], area: 'St Marks Road', lat: 12.9752, lon: 77.6011, cost: 600, duration: 60, crowd: 'medium', energy: 'low', veg: 'friendly', hours: ['09:00', '23:00'], note: 'Old-school café-restaurant with veg options.' },
      { id: 'blr-rameshwaram', name: 'The Rameshwaram Cafe', kind: F, category: 'restaurant', tags: ['food'], area: 'Indiranagar', lat: 12.9784, lon: 77.6408, cost: 250, duration: 40, crowd: 'high', energy: 'low', veg: 'only', hours: ['06:30', '23:00'], note: 'Very popular; long lines most of the day.' },
      { id: 'blr-thirdwave', name: 'Third Wave Coffee (Church Street)', kind: F, category: 'cafe', tags: ['food', 'coffee'], area: 'Church Street', lat: 12.9752, lon: 77.6048, cost: 350, duration: 45, crowd: 'medium', energy: 'low', veg: 'friendly', hours: ['08:00', '23:00'], note: 'Coffee and light veg bites.' },
    ],
  },
  mumbai: {
    currency: 'INR',
    places: [
      { id: 'bom-marinedrive', name: 'Marine Drive promenade', kind: A, category: 'street', tags: ['walks', 'nature'], area: 'Churchgate', lat: 18.9432, lon: 72.8236, cost: 0, duration: 60, crowd: 'medium', energy: 'low', hours: ['00:00', '23:59'], note: 'Sea-facing walk; best around sunset.' },
      { id: 'bom-sgnp', name: 'Sanjay Gandhi National Park', kind: A, category: 'park', tags: ['walks', 'nature'], area: 'Borivali', lat: 19.2147, lon: 72.9106, cost: 80, duration: 150, crowd: 'medium', energy: 'high', hours: ['07:30', '18:30'], note: 'Forest trails; a trek to Kanheri caves is tiring.' },
      { id: 'bom-kalaghoda', name: 'Kala Ghoda & Jehangir Art Gallery', kind: A, category: 'gallery', tags: ['art', 'culture', 'walks'], area: 'Fort', lat: 18.9276, lon: 72.8317, cost: 0, duration: 60, crowd: 'medium', energy: 'low', hours: ['11:00', '19:00'], note: 'Free galleries and heritage streets.' },
      { id: 'bom-ncpa', name: 'NCPA (National Centre for the Performing Arts)', kind: A, category: 'arts_centre', tags: ['music', 'culture', 'theatre'], area: 'Nariman Point', lat: 18.9256, lon: 72.8206, cost: 500, duration: 120, crowd: 'low', energy: 'low', hours: ['10:00', '22:00'], note: 'Concerts and recitals; check the weekend schedule.' },
      { id: 'bom-carterroad', name: 'Carter Road promenade', kind: A, category: 'street', tags: ['walks'], area: 'Bandra West', lat: 19.0660, lon: 72.8225, cost: 0, duration: 45, crowd: 'medium', energy: 'low', hours: ['00:00', '23:59'], note: 'Seaside walk with cafés nearby.' },
      { id: 'bom-prithvi', name: 'Prithvi Theatre', kind: A, category: 'theatre', tags: ['theatre', 'culture'], area: 'Juhu', lat: 19.1063, lon: 72.8260, cost: 400, duration: 120, crowd: 'medium', energy: 'low', hours: ['10:00', '22:00'], note: 'Intimate theatre; shows sell out on weekends.' },
      { id: 'bom-swati', name: 'Swati Snacks', kind: F, category: 'restaurant', tags: ['food'], area: 'Tardeo', lat: 18.9706, lon: 72.8150, cost: 600, duration: 60, crowd: 'high', energy: 'low', veg: 'only', hours: ['11:00', '22:30'], note: 'Gujarati snacks; queues on weekends.' },
      { id: 'bom-soam', name: 'Soam', kind: F, category: 'restaurant', tags: ['food'], area: 'Babulnath', lat: 18.9586, lon: 72.8095, cost: 700, duration: 60, crowd: 'medium', energy: 'low', veg: 'only', hours: ['08:00', '23:00'], note: 'Calmer all-veg Gujarati/Rajasthani.' },
      { id: 'bom-kyani', name: 'Kyani & Co.', kind: F, category: 'cafe', tags: ['food', 'coffee'], area: 'Marine Lines', lat: 18.9457, lon: 72.8270, cost: 300, duration: 45, crowd: 'medium', energy: 'low', veg: 'friendly', hours: ['07:00', '21:00'], note: 'Old Irani café; bun maska and chai.' },
      { id: 'bom-prithvicafe', name: 'Prithvi Cafe', kind: F, category: 'cafe', tags: ['food', 'coffee'], area: 'Juhu', lat: 19.1063, lon: 72.8262, cost: 400, duration: 45, crowd: 'medium', energy: 'low', veg: 'friendly', hours: ['10:00', '22:30'], note: 'Open-air café under trees.' },
    ],
  },
  delhi: {
    currency: 'INR',
    places: [
      { id: 'del-lodhi', name: 'Lodhi Garden', kind: A, category: 'park', tags: ['walks', 'nature', 'history'], area: 'Lodhi Road', lat: 28.5931, lon: 77.2197, cost: 0, duration: 60, crowd: 'medium', energy: 'low', hours: ['06:00', '20:00'], note: 'Tombs and lawns; calm in the afternoon.' },
      { id: 'del-sunder', name: 'Sunder Nursery', kind: A, category: 'park', tags: ['walks', 'nature', 'history'], area: 'Nizamuddin', lat: 28.5933, lon: 77.2443, cost: 100, duration: 90, crowd: 'medium', energy: 'low', hours: ['07:00', '19:00'], note: 'Landscaped heritage park; weekend ticket is pricier.' },
      { id: 'del-ngma', name: 'National Gallery of Modern Art', kind: A, category: 'gallery', tags: ['art', 'culture'], area: 'India Gate', lat: 28.6105, lon: 77.2345, cost: 20, duration: 75, crowd: 'low', energy: 'low', hours: ['10:00', '17:00'], note: 'Quiet, indoor, air-conditioned.' },
      { id: 'del-hauzkhas', name: 'Hauz Khas Fort & Lake', kind: A, category: 'attraction', tags: ['walks', 'history', 'nature'], area: 'Hauz Khas', lat: 28.5535, lon: 77.1940, cost: 25, duration: 60, crowd: 'medium', energy: 'medium', hours: ['10:00', '18:00'], note: 'Ruins over a lake; the village gets busy after dark.' },
      { id: 'del-pianoman', name: 'The Piano Man Jazz Club', kind: A, category: 'music_venue', tags: ['music', 'nightlife'], area: 'Safdarjung Enclave', lat: 28.5610, lon: 77.1960, cost: 1500, duration: 120, crowd: 'medium', energy: 'low', hours: ['19:00', '23:59'], veg: 'friendly', note: 'Seated live jazz in the evenings.' },
      { id: 'del-ihc', name: 'India Habitat Centre', kind: A, category: 'arts_centre', tags: ['music', 'culture', 'art'], area: 'Lodhi Road', lat: 28.5893, lon: 77.2251, cost: 0, duration: 90, crowd: 'low', energy: 'low', hours: ['10:00', '21:00'], note: 'Free exhibitions and frequent evening performances.' },
      { id: 'del-saravana', name: 'Saravana Bhavan (Connaught Place)', kind: F, category: 'restaurant', tags: ['food'], area: 'Connaught Place', lat: 28.6315, lon: 77.2167, cost: 400, duration: 45, crowd: 'high', energy: 'low', veg: 'only', hours: ['08:00', '22:30'], note: 'South Indian veg; busy at peak hours.' },
      { id: 'del-ich', name: 'Indian Coffee House', kind: F, category: 'cafe', tags: ['food', 'coffee'], area: 'Connaught Place', lat: 28.6324, lon: 77.2187, cost: 200, duration: 45, crowd: 'medium', energy: 'low', veg: 'friendly', hours: ['09:00', '21:00'], note: 'Nostalgic rooftop café, cheap veg snacks.' },
      { id: 'del-haldirams', name: "Haldiram's (Connaught Place)", kind: F, category: 'restaurant', tags: ['food'], area: 'Connaught Place', lat: 28.6328, lon: 77.2195, cost: 400, duration: 40, crowd: 'high', energy: 'low', veg: 'only', hours: ['08:00', '23:00'], note: 'Fast veg chaat and thalis.' },
    ],
  },
};

const CITY_ALIASES = {
  bengaluru: 'bangalore', blr: 'bangalore', bombay: 'mumbai', 'new delhi': 'delhi', ncr: 'delhi',
};

export function curatedFor(city) {
  const key = (city || '').trim().toLowerCase();
  return CURATED[CITY_ALIASES[key] || key] || null;
}

// Cities the free-text parser recognises without a geocoder.
export const KNOWN_CITIES = [
  'Bangalore', 'Bengaluru', 'Mumbai', 'Bombay', 'Delhi', 'New Delhi', 'Chennai', 'Hyderabad', 'Pune', 'Kolkata',
  'Goa', 'Jaipur', 'Kochi', 'Mysore', 'Ahmedabad', 'London', 'Paris', 'Berlin', 'New York', 'San Francisco',
  'Singapore', 'Dubai', 'Tokyo', 'Sydney', 'Toronto', 'Amsterdam', 'Barcelona', 'Lisbon',
];

// Rough per-person price levels by country (local currency). Used to estimate
// costs for live OpenStreetMap places, which carry no prices.
const PRICE_TABLES = {
  INR: { park: 0, garden: 0, street: 0, viewpoint: 0, gallery: 0, museum: 50, attraction: 100, books: 0, arts_centre: 200, theatre: 400, music_venue: 600, cinema: 300, cafe: 300, restaurant: 500, fast_food: 250, km: 20, symbol: '₹' },
  USD: { park: 0, garden: 0, street: 0, viewpoint: 0, gallery: 0, museum: 20, attraction: 25, books: 0, arts_centre: 10, theatre: 60, music_venue: 30, cinema: 15, cafe: 12, restaurant: 30, fast_food: 15, km: 2.5, symbol: '$' },
  GBP: { park: 0, garden: 0, street: 0, viewpoint: 0, gallery: 0, museum: 0, attraction: 20, books: 0, arts_centre: 10, theatre: 40, music_venue: 25, cinema: 12, cafe: 8, restaurant: 25, fast_food: 10, km: 2, symbol: '£' },
  EUR: { park: 0, garden: 0, street: 0, viewpoint: 0, gallery: 0, museum: 12, attraction: 15, books: 0, arts_centre: 8, theatre: 35, music_venue: 25, cinema: 11, cafe: 8, restaurant: 25, fast_food: 10, km: 2, symbol: '€' },
};
const EURO = ['de', 'fr', 'es', 'it', 'nl', 'pt', 'ie', 'be', 'at', 'fi', 'gr', 'lu', 'si', 'sk', 'ee', 'lv', 'lt', 'mt', 'cy', 'hr'];

export function currencyFor(countryCode) {
  const cc = (countryCode || '').toLowerCase();
  if (cc === 'in') return 'INR';
  if (cc === 'gb') return 'GBP';
  if (EURO.includes(cc)) return 'EUR';
  return 'USD';
}

export function priceTable(currency) {
  return PRICE_TABLES[currency] || PRICE_TABLES.USD;
}

// Last-resort generic options when we know nothing about the city.
export function genericPlaces(city) {
  const c = city || 'your city';
  return [
    { id: 'gen-park', name: `A large park in ${c}`, kind: A, category: 'park', tags: ['walks', 'nature'], area: 'nearest', cost: 0, duration: 60, crowd: 'medium', energy: 'low', hours: ['06:00', '19:00'], note: 'Generic suggestion: no live data for this city.' },
    { id: 'gen-museum', name: `The city museum or art gallery in ${c}`, kind: A, category: 'museum', tags: ['art', 'culture'], area: 'central', cost: null, duration: 75, crowd: 'low', energy: 'low', hours: ['10:00', '17:00'], note: 'Generic suggestion: check local listings.' },
    { id: 'gen-books', name: `An independent bookstore in ${c}`, kind: A, category: 'books', tags: ['books'], area: 'central', cost: 0, duration: 40, crowd: 'low', energy: 'low', hours: ['10:00', '20:00'], note: 'Generic suggestion.' },
    { id: 'gen-music', name: `A live-music café or open-mic in ${c}`, kind: A, category: 'music_venue', tags: ['music', 'nightlife'], area: 'central', cost: null, duration: 90, crowd: 'medium', energy: 'low', hours: ['18:00', '23:00'], note: 'Generic suggestion: check event listings.' },
    { id: 'gen-cafe', name: `A quiet neighbourhood café in ${c}`, kind: F, category: 'cafe', tags: ['food', 'coffee'], area: 'nearest', cost: null, duration: 45, crowd: 'low', energy: 'low', veg: 'friendly', hours: ['08:00', '22:00'], note: 'Generic suggestion.' },
    { id: 'gen-veg', name: `A well-rated vegetarian restaurant in ${c}`, kind: F, category: 'restaurant', tags: ['food'], area: 'central', cost: null, duration: 60, crowd: 'medium', energy: 'low', veg: 'only', hours: ['12:00', '22:30'], note: 'Generic suggestion.' },
  ];
}
