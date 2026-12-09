import { haversineMeters, formatWalkDistance, formatWalkMinutes } from './offlineStore';

const GEMINI_KEY_STORAGE = 'ma_tour_gemini_api_key_v1';

export function getSavedGeminiKey() {
  try {
    const envKey = (import.meta.env.VITE_GEMINI_API_KEY || '').trim();
    if (envKey) return envKey;
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveGeminiKey(key) {
  try {
    localStorage.setItem(GEMINI_KEY_STORAGE, String(key || '').trim());
  } catch {}
}

export function clearGeminiKey() {
  try {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {}
}

function classifyOsmPlace(tags = {}) {
  const amenity = String(tags.amenity || '').toLowerCase();
  const tourism = String(tags.tourism || '').toLowerCase();
  const historic = String(tags.historic || '').toLowerCase();

  if (amenity === 'restaurant') {
    return {
      category: 'food',
      badge: '🍽️ Restaurante',
      cuisine: tags.cuisine ? String(tags.cuisine).replace(/;/g, ', ') : 'Cozinha local',
    };
  }
  if (amenity === 'cafe' || amenity === 'bar' || amenity === 'pub' || amenity === 'ice_cream') {
    return {
      category: 'cafe',
      badge: amenity === 'cafe' ? '☕ Café / Pastelaria' : '🍻 Esplanada / Bar',
      cuisine: tags.cuisine ? String(tags.cuisine).replace(/;/g, ', ') : 'Bebidas & petiscos',
    };
  }
  if (historic || ['museum', 'attraction', 'viewpoint', 'gallery', 'monument'].includes(tourism)) {
    const labelMap = {
      museum: '🏛️ Museu',
      viewpoint: '🌅 Miradouro',
      gallery: '🎨 Galeria',
    };
    return {
      category: 'sight',
      badge: labelMap[tourism] || (historic ? '🏰 Património Histórico' : '📍 Ponto de Interesse'),
      cuisine: tags.description || tags['heritage:operator'] || 'Visita cultural',
    };
  }
  return {
    category: 'other',
    badge: '📍 Local',
    cuisine: '',
  };
}

/**
 * Pesquisa restaurantes, cafés/esplanadas e monumentos/pontos de interesse num raio pedestre (default 900m) via Overpass OSM.
 */
export async function fetchNearbyPoisOsm(lat, lon, radiusMeters = 900) {
  const query = `[out:json][timeout:8];(
    node(around:${radiusMeters},${lat},${lon})["amenity"~"restaurant|cafe|bar|pub"]["name"];
    way(around:${radiusMeters},${lat},${lon})["amenity"~"restaurant|cafe|bar|pub"]["name"];
    node(around:${radiusMeters},${lat},${lon})["tourism"~"museum|attraction|viewpoint|gallery"]["name"];
    way(around:${radiusMeters},${lat},${lon})["tourism"~"museum|attraction|viewpoint|gallery"]["name"];
    node(around:${radiusMeters},${lat},${lon})["historic"]["name"];
    way(around:${radiusMeters},${lat},${lon})["historic"]["name"];
  );out center 40;`;

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(query)}`,
  });

  if (!res.ok) {
    throw new Error('Não foi possível consultar os locais próximos neste momento.');
  }

  const data = await res.json();
  const elements = data?.elements || [];
  const seenNames = new Set();
  const places = [];

  elements.forEach((el) => {
    const tags = el.tags || {};
    const name = String(tags.name || '').trim();
    if (!name) return;
    const normName = name.toLowerCase();
    if (seenNames.has(normName)) return;
    seenNames.add(normName);

    const pLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
    const pLon = typeof el.lon === 'number' ? el.lon : el.center?.lon;
    if (typeof pLat !== 'number' || typeof pLon !== 'number') return;

    const dist = Math.round(haversineMeters(lat, lon, pLat, pLon));
    const meta = classifyOsmPlace(tags);

    places.push({
      id: `${el.type}-${el.id}`,
      name,
      lat: pLat,
      lon: pLon,
      distanceMeters: dist,
      distanceText: formatWalkDistance(dist),
      walkTimeText: formatWalkMinutes(dist),
      category: meta.category,
      badge: meta.badge,
      detail: meta.cuisine,
      outdoorSeating: tags.outdoor_seating === 'yes',
      openingHours: tags.opening_hours || '',
      website: tags.website || tags['contact:website'] || '',
    });
  });

  return places.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/**
 * Gera recomendação personalizada (via Gemini AI se houver chave, ou curadoria inteligente local).
 */
export async function generateTourConciergeAdvice({
  places = [],
  filterCategory = 'all',
  userQuestion = '',
  cityContext = '',
  apiKey = '',
}) {
  const filtered =
    filterCategory === 'all'
      ? places
      : places.filter((p) => p.category === filterCategory);

  const topPlaces = filtered.slice(0, 12);
  if (topPlaces.length === 0) {
    return {
      adviceText:
        'Não encontrei locais registados nesta categoria a menos de 900 metros. Experimenta mudar o filtro para "Todos" ou alargar a zona.',
      source: 'local',
      recommendedPlaces: [],
    };
  }

  const nowHour = new Date().getHours();
  const mealPeriod =
    nowHour >= 12 && nowHour <= 15
      ? 'hora de almoço'
      : nowHour >= 19 && nowHour <= 22
      ? 'hora de jantar'
      : nowHour >= 15 && nowHour < 19
      ? 'tarde / lanche / visita cultural'
      : 'manhã / visita cultural';

  const trimmedKey = String(apiKey || '').trim();
  if (trimmedKey) {
    try {
      const candidatesSummary = topPlaces
        .map(
          (p, i) =>
            `${i + 1}. ${p.name} (${p.badge}, a ${p.distanceText} / ${p.walkTimeText}, especialidade/info: ${
              p.detail || 'n/d'
            }${p.outdoorSeating ? ', tem esplanada' : ''})`
        )
        .join('\n');

      const prompt = [
        'És um guia turístico e gastronómico local que acompanha um grupo de viajantes a pé, respondendo em Português de Portugal.',
        `Contexto atual: ${cityContext || 'Centro histórico'}, período do dia: ${mealPeriod}.`,
        'Com base APENAS nos locais reais detetados num raio de 900m listados abaixo, faz uma recomendação prática, acolhedora e objetiva (máximo 3 frases curtas, sem listas nem markdown).',
        userQuestion
          ? `Pedido específico do viajante: "${userQuestion}"`
          : 'Destaca as 2 ou 3 melhores opções mesmo ali perto para este momento do dia.',
        'Locais próximos reais:\n' + candidatesSummary,
      ].join('\n');

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          trimmedKey
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.45,
              maxOutputTokens: 200,
            },
          }),
        }
      );

      if (res.ok) {
        const json = await res.json();
        const aiText = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (aiText) {
          return {
            adviceText: aiText.replace(/[*#_]/g, ''),
            source: 'gemini',
            recommendedPlaces: topPlaces.slice(0, 8),
          };
        }
      }
    } catch {
      // Fallback para curadoria local
    }
  }

  // Curadoria local inteligente (sem chave)
  const picks = topPlaces.slice(0, 3);
  const picksPhrase = picks
    .map(
      (p) =>
        `${p.name} (${p.badge.replace(/^[^\s]+\s/, '')}, a ${p.distanceText}${
          p.outdoorSeating ? ', com esplanada' : ''
        })`
    )
    .join('; ');

  return {
    adviceText: `Para este momento (${mealPeriod}), as opções mais próximas da tua posição são: ${picksPhrase}. Toca num local abaixo para o marcar no mapa e caminhar até lá.`,
    source: 'local',
    recommendedPlaces: topPlaces.slice(0, 8),
  };
}
