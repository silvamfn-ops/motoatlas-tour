const TRIPS_CACHE_KEY = 'ma_tour_trips_v1';
const BUNDLE_PREFIX = 'ma_tour_bundle_';

export function saveCachedTripsList(trips) {
  try {
    localStorage.setItem(TRIPS_CACHE_KEY, JSON.stringify(trips || []));
  } catch {}
}

export function loadCachedTripsList() {
  try {
    const raw = localStorage.getItem(TRIPS_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveTripBundleOffline(tripId, bundle) {
  if (!tripId) return;
  try {
    localStorage.setItem(
      `${BUNDLE_PREFIX}${tripId}`,
      JSON.stringify({ ...bundle, savedAt: new Date().toISOString() })
    );
  } catch {}
}

export function loadTripBundleOffline(tripId) {
  if (!tripId) return null;
  try {
    const raw = localStorage.getItem(`${BUNDLE_PREFIX}${tripId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatWalkDistance(meters) {
  if (meters == null || isNaN(meters)) return '--';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatWalkMinutes(meters) {
  if (meters == null || isNaN(meters)) return '--';
  const mins = Math.max(1, Math.round(meters / 75)); // ~4.5 km/h passo turístico
  if (mins < 60) return `${mins} min a pé`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h${String(m).padStart(2, '0')}m a pé`;
}
