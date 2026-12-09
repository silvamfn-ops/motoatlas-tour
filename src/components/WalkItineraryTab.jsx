import React, { useState } from 'react';
import { buildPedestrianNavUrl, haversineMeters, formatWalkingDistance } from '../utils/geoUtils';

const WALK_TYPE_META = {
  parking_start: { label: 'Partida / Estac.', icon: '🅿️' },
  monument: { label: 'Monumento / Visita', icon: '🏛️' },
  restaurant: { label: 'Restaurante', icon: '🍽️' },
  viewpoint: { label: 'Praça / Miradouro', icon: '📷' },
  coffee: { label: 'Café / Esplanada', icon: '☕' },
  return_moto: { label: 'Regresso às Motas', icon: '🏍️' },
};

const WP_TYPE_ICON = {
  moto_parking: '🅿️',
  fuel: '⛽',
  restaurant: '🍽️',
  coffee_stop: '☕',
  toll: '🛣️',
  workshop: '🔧',
  hotel: '🏨',
  viewpoint: '📷',
  zbe_warning: '⚠️',
  meeting_point: '📍',
};

export default function WalkItineraryTab({
  stages = [],
  selectedStageIndex = 0,
  onSelectStageIndex,
  waypointsByStage = {},
  pois = [],
  userPos = null,
  visitedSteps = {},
  onToggleStep,
  onOpenWalkMap,
  onOpenPoiDetail,
}) {
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'walk_only'

  const stage = stages[selectedStageIndex] || stages[0] || null;
  if (!stage) {
    return (
      <div className="df-card p-6 text-center text-sm" style={{ color: 'var(--muted)' }}>
        Ainda não existem etapas carregadas nesta viagem.
      </div>
    );
  }

  const waypoints = waypointsByStage[stage.id] || [];
  const displayedWaypoints =
    filterMode === 'walk_only'
      ? waypoints.filter((w) => Array.isArray(w.sub_itinerary) && w.sub_itinerary.length > 0)
      : waypoints;

  function findMatchingPoi(stepTitle = '', poiId = '') {
    if (poiId) {
      const byId = pois.find((p) => p.id === poiId);
      if (byId) return byId;
    }
    const clean = stepTitle.toLowerCase().trim();
    if (!clean) return null;
    return (
      pois.find(
        (p) =>
          clean.includes(p.name.toLowerCase()) ||
          p.name.toLowerCase().includes(clean)
      ) || null
    );
  }

  return (
    <div className="space-y-4">
      {/* Seletor de Dia */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {stages.map((st, idx) => {
          const active = idx === selectedStageIndex;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => onSelectStageIndex(idx)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition"
              style={
                active
                  ? {
                      background: 'linear-gradient(135deg, #1E466E, #2B5B84)',
                      color: '#ffffff',
                    }
                  : {
                      background: 'var(--surface)',
                      color: 'var(--muted)',
                      border: '1px solid var(--line)',
                    }
              }
            >
              Dia {st.day_number} · {st.destination_name || st.title}
            </button>
          );
        })}
      </div>

      {/* Cabeçalho Editorial da Etapa */}
      <div className="df-card p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
              Dia {stage.day_number}
              {stage.stage_date
                ? ` · ${new Date(`${stage.stage_date}T00:00:00`).toLocaleDateString('pt-PT', {
                    day: '2-digit',
                    month: 'short',
                  })}`
                : ''}
            </div>
            <h2 className="text-base font-bold m-0 mt-0.5">{stage.title}</h2>
            <div className="text-xs mt-0.5" style={{ color: 'var(--accent-bright)' }}>
              {stage.road_type === 'walking' || stage.origin_name === stage.destination_name
                ? `🥾 Exploração a Pé: ${stage.origin_name}`
                : `🏍️ ${stage.origin_name} → ${stage.destination_name} (${stage.estimated_distance_km} km)`}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenWalkMap}
            className="px-3 py-2 rounded-xl text-xs font-bold text-white shrink-0 shadow"
            style={{ background: '#1E466E' }}
          >
            🗺️ Ver Mapa
          </button>
        </div>

        {stage.editorial_narrative && (
          <details className="rounded-xl p-3 text-xs" style={{ background: 'var(--surface-2)' }}>
            <summary className="font-bold cursor-pointer" style={{ color: 'var(--accent-bright)' }}>
              📖 Ler apresentação do dia
            </summary>
            <p className="mt-2 mb-0 whitespace-pre-line leading-relaxed" style={{ color: 'var(--text)' }}>
              {stage.editorial_narrative}
            </p>
          </details>
        )}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="px-3 py-1.5 rounded-lg text-xs font-bold"
            style={
              filterMode === 'all'
                ? { background: 'var(--accent)', color: '#fff' }
                : { background: 'var(--surface-2)', color: 'var(--muted)' }
            }
          >
            Todas as paragens ({waypoints.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('walk_only')}
            className="px-3 py-1.5 rounded-lg text-xs font-bold"
            style={
              filterMode === 'walk_only'
                ? { background: '#059669', color: '#fff' }
                : { background: 'var(--surface-2)', color: 'var(--muted)' }
            }
          >
            🚶 Só Roteiros a Pé
          </button>
        </div>
      </div>

      {/* Lista de Waypoints e Sub-Roteiros a Pé */}
      {displayedWaypoints.length === 0 ? (
        <div className="df-card p-5 text-center text-xs" style={{ color: 'var(--muted)' }}>
          Nenhuma paragem encontrada para este filtro neste dia.
        </div>
      ) : (
        <div className="space-y-3">
          {displayedWaypoints.map((wp, wpIdx) => {
            const subs = Array.isArray(wp.sub_itinerary) ? wp.sub_itinerary : [];
            const wpIcon = WP_TYPE_ICON[wp.waypoint_type] || '📍';
            const distFromUser =
              userPos && typeof wp.latitude === 'number'
                ? haversineMeters(userPos.lat, userPos.lon, wp.latitude, wp.longitude)
                : null;

            return (
              <div key={wp.id} className="df-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-mono" style={{ color: 'var(--good)' }}>
                      <span>{wpIcon}</span>
                      <span>
                        {wp.arrival_time || wp.departure_time || '--:--'}
                        {wp.departure_time && wp.departure_time !== wp.arrival_time
                          ? ` → ${wp.departure_time}`
                          : ''}
                      </span>
                      {distFromUser !== null && (
                        <span style={{ color: 'var(--muted)' }}>· a {formatWalkingDistance(distFromUser)}</span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold m-0 mt-0.5">
                      {wpIdx + 1}. {wp.name}
                    </h3>
                  </div>

                  {typeof wp.latitude === 'number' && typeof wp.longitude === 'number' && (
                    <a
                      href={buildPedestrianNavUrl(wp.latitude, wp.longitude, wp.name)}
                      target="_blank"
                      rel="noreferrer"
                      className="df-input px-3 py-1.5 rounded-xl text-xs font-bold shrink-0"
                    >
                      🧭 Ir
                    </a>
                  )}
                </div>

                {wp.notes && (
                  <p className="text-xs m-0 whitespace-pre-line leading-relaxed" style={{ color: 'var(--muted)' }}>
                    {wp.notes}
                  </p>
                )}

                {/* Cronograma Detalhado a Pé (sub_itinerary) */}
                {subs.length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--accent-bright)' }}>
                      🚶 Passos a Pé ({subs.length})
                    </div>

                    {subs.map((st, sIdx) => {
                      const stepKey = `${wp.id}::${st.id || sIdx}`;
                      const isDone = Boolean(visitedSteps[stepKey]);
                      const tMeta = WALK_TYPE_META[st.type] || WALK_TYPE_META.monument;
                      const matchedPoi = findMatchingPoi(st.title, st.poi_id);
                      const targetLat = typeof st.latitude === 'number' ? st.latitude : matchedPoi?.latitude;
                      const targetLon = typeof st.longitude === 'number' ? st.longitude : matchedPoi?.longitude;

                      return (
                        <div
                          key={stepKey}
                          className="rounded-xl p-3 space-y-2 transition"
                          style={{
                            background: 'var(--surface-2)',
                            border: isDone ? '1px solid var(--good)' : '1px solid var(--line)',
                            opacity: isDone ? 0.78 : 1,
                          }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold">
                                <span style={{ color: 'var(--good)' }}>
                                  {st.time || '--:--'}
                                  {st.end_time ? ` – ${st.end_time}` : ''}
                                </span>
                                <span style={{ color: 'var(--muted)' }}>
                                  · {tMeta.icon} {tMeta.label}
                                </span>
                              </div>
                              <div className={`text-sm font-bold mt-0.5 ${isDone ? 'line-through' : ''}`}>
                                {st.title}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onToggleStep(stepKey)}
                              className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-bold shrink-0"
                              style={
                                isDone
                                  ? { background: '#059669', color: '#fff' }
                                  : { background: 'var(--surface)', border: '1px solid var(--line-strong)', color: 'var(--muted)' }
                              }
                              title={isDone ? 'Desmarcar visita' : 'Marcar como visitado'}
                            >
                              ✓
                            </button>
                          </div>

                          {st.walk_to_next_label && (
                            <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-bright)' }}>
                              👣 {st.walk_to_next_label}
                            </div>
                          )}

                          {st.notes && (
                            <p className="text-xs m-0 whitespace-pre-line leading-relaxed" style={{ color: 'var(--text)' }}>
                              {st.notes}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {typeof targetLat === 'number' && typeof targetLon === 'number' && (
                              <a
                                href={buildPedestrianNavUrl(targetLat, targetLon, st.title)}
                                target="_blank"
                                rel="noreferrer"
                                className="df-input px-3 py-1.5 rounded-lg text-[11px] font-bold"
                              >
                                🚶 Navegar a pé
                              </a>
                            )}
                            {matchedPoi && (
                              <button
                                type="button"
                                onClick={() => onOpenPoiDetail(matchedPoi)}
                                className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white"
                                style={{ background: 'linear-gradient(135deg, #1E466E, #2B5B84)' }}
                              >
                                🏛️ Abrir Ficha Cultural
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
