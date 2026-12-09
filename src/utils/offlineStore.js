const TRIP_BUNDLE_PREFIX = 'ma_tour_bundle_v1_';
const TRIPS_LIST_KEY = 'ma_tour_trips_list_v1';
const PARKED_MOTO_PREFIX = 'ma_tour_parked_moto_v1_';
const VISITED_STEPS_PREFIX = 'ma_tour_visited_steps_v1_';

export function saveCachedTripsList(trips) {
  try {
    localStorage.setItem(TRIPS_LIST_KEY, JSON.stringify(trips || []));
  } catch (e) {
    console.warn('Falha ao guardar lista de viagens offline:', e);
  }
}

export function loadCachedTripsList() {
  try {
    const raw = localStorage.getItem(TRIPS_LIST_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveTripBundleOffline(tripId, bundle) {
  if (!tripId || !bundle) return;
  try {
    const payload = {
      ...bundle,
      syncedAt: new Date().toISOString(),
    };
    localStorage.setItem(`${TRIP_BUNDLE_PREFIX}${tripId}`, JSON.stringify(payload));
  } catch (e) {
    console.warn('Quota de armazenamento local atingida ao guardar viagem offline:', e);
  }
}

export function loadTripBundleOffline(tripId) {
  if (!tripId) return null;
  try {
    const raw = localStorage.getItem(`${TRIP_BUNDLE_PREFIX}${tripId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveParkedMotoPin(tripId, pinObj) {
  if (!tripId) return;
  try {
    if (!pinObj) {
      localStorage.removeItem(`${PARKED_MOTO_PREFIX}${tripId}`);
    } else {
      localStorage.setItem(`${PARKED_MOTO_PREFIX}${tripId}`, JSON.stringify(pinObj));
    }
  } catch (e) {
    console.warn('Erro ao guardar pino da mota estacionada:', e);
  }
}

export function loadParkedMotoPin(tripId) {
  if (!tripId) return null;
  try {
    const raw = localStorage.getItem(`${PARKED_MOTO_PREFIX}${tripId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function loadVisitedSteps(tripId) {
  if (!tripId) return {};
  try {
    const raw = localStorage.getItem(`${VISITED_STEPS_PREFIX}${tripId}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function toggleVisitedStep(tripId, stepKey) {
  if (!tripId || !stepKey) return {};
  const current = loadVisitedSteps(tripId);
  const updated = { ...current };
  if (updated[stepKey]) {
    delete updated[stepKey];
  } else {
    updated[stepKey] = new Date().toISOString();
  }
  try {
    localStorage.setItem(`${VISITED_STEPS_PREFIX}${tripId}`, JSON.stringify(updated));
  } catch {
    // ignorar
  }
  return updated;
}
