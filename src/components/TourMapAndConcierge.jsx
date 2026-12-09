import React, { useState, useEffect, useRef } from 'react';
import L from 'leaflet';
import { getSupabaseClient } from '../lib/supabase';
import {
  haversineMeters,
  formatWalkDistance,
  formatWalkMinutes,
} from '../utils/offlineStore';
import {
  getSavedGeminiKey,
  fetchNearbyPoisOsm,
  generateTourConciergeAdvice,
} from '../utils/aiTourConcierge';

const GROUP_COLORS = [
  '#2563eb', // Azul
  '#d97706', // Âmbar
  '#9333ea', // Roxo
  '#e11d48', // Carmim
  '#0891b2', // Ciano
  '#65a30d', // Lima
];

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VJ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function TourMapAndConcierge({
  tripId,
  tripTitle,
  currentUserProfile,
  stage,
  walkingStops = [],
  focusedStop = null,
  onSelectStopFromMap,
}) {
  const supabase = getSupabaseClient();
  const [myGps, setMyGps] = useState(null);
  const [gpsError, setGpsError] = useState('');

  // Grupo em Tempo Real (Supabase Realtime Presence)
  const [shareMyLocation, setShareMyLocation] = useState(true);
  const [groupMembers, setGroupMembers] = useState([]);
  const [realtimeStatus, setRealtimeStatus] = useState('connecting');

  // Concierge IA Local (Restaurantes, Cafés & Pontos de Interesse)
  const [showConcierge, setShowConcierge] = useState(false);
  const [poiFilter, setPoiFilter] = useState('all'); // 'all' | 'food' | 'cafe' | 'sight'
  const [nearbyPlaces, setNearbyPlaces] = useState([]);
  const [conciergeAdvice, setConciergeAdvice] = useState(null);
  const [conciergeLoading, setConciergeLoading] = useState(false);
  const [conciergeError, setConciergeError] = useState('');
  const [customQuestion, setCustomQuestion] = useState('');
  const [pinnedPoi, setPinnedPoi] = useState(null);

  const mapElRef = useRef(null);
  const mapInstRef = useRef(null);
  const meMarkerRef = useRef(null);
  const groupLayerRef = useRef(null);
  const stopsLayerRef = useRef(null);
  const poiMarkerRef = useRef(null);
  const channelRef = useRef(null);
  const lastBroadcastAtRef = useRef(0);

  const myKey = currentUserProfile?.id || currentUserProfile?.email || 'walker';
  const myDisplayName = currentUserProfile?.displayName || 'Viajante';

  // GPS contínuo pedestre
  useEffect(() => {
    if (!navigator.geolocation) {
      setGpsError('GPS não disponível neste dispositivo.');
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError('');
        setMyGps({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        setGpsError(err.message || 'Sem sinal GPS');
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // Subscrição ao Canal Supabase Realtime Presence do Grupo da Viagem
  useEffect(() => {
    if (!supabase || !tripId) {
      setRealtimeStatus('offline');
      return;
    }

    const channelName = `motoatlas-tour-grupo-${tripId}`;
    const channel = supabase.channel(channelName, {
      config: {
        presence: {
          key: myKey,
        },
      },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const others = [];
        Object.entries(state).forEach(([presenceKey, metas]) => {
          if (presenceKey === myKey) return;
          const latest = Array.isArray(metas) && metas.length > 0 ? metas[metas.length - 1] : null;
          if (
            latest &&
            latest.sharing !== false &&
            typeof latest.lat === 'number' &&
            typeof latest.lon === 'number'
          ) {
            others.push({
              key: presenceKey,
              displayName: latest.displayName || 'Companheiro',
              lat: latest.lat,
              lon: latest.lon,
              updatedAt: latest.updatedAt || new Date().toISOString(),
            });
          }
        });
        setGroupMembers(others);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setRealtimeStatus('offline');
        }
      });

    channelRef.current = channel;

    return () => {
      channel.untrack().catch(() => {});
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [supabase, tripId, myKey]);

  // Publica a posição pedestre no canal do grupo a cada ~8s
  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || realtimeStatus !== 'connected') return;

    if (!shareMyLocation) {
      channel.untrack().catch(() => {});
      return;
    }

    if (!myGps || typeof myGps.lat !== 'number') return;

    const now = Date.now();
    if (now - lastBroadcastAtRef.current < 7500) return;
    lastBroadcastAtRef.current = now;

    channel
      .track({
        sharing: true,
        displayName: myDisplayName,
        lat: myGps.lat,
        lon: myGps.lon,
        updatedAt: new Date().toISOString(),
      })
      .catch(() => {});
  }, [myGps?.lat, myGps?.lon, shareMyLocation, realtimeStatus, myDisplayName]);

  const membersWithDistance = groupMembers
    .map((m, idx) => ({
      ...m,
      color: GROUP_COLORS[idx % GROUP_COLORS.length],
      distanceMeters:
        myGps && typeof myGps.lat === 'number'
          ? Math.round(haversineMeters(myGps.lat, myGps.lon, m.lat, m.lon))
          : null,
    }))
    .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));

  // Inicialização do Mapa Leaflet
  useEffect(() => {
    if (!mapElRef.current) return;

    if (mapInstRef.current) {
      mapInstRef.current.remove();
      mapInstRef.current = null;
    }

    const firstStop = walkingStops[0];
    const center = myGps
      ? [myGps.lat, myGps.lon]
      : firstStop
      ? [firstStop.latitude, firstStop.longitude]
      : [38.4232, -6.4189];

    const map = L.map(mapElRef.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView(center, 16);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    stopsLayerRef.current = L.layerGroup().addTo(map);
    groupLayerRef.current = L.layerGroup().addTo(map);

    const meIcon = L.divIcon({
      className: '',
      html: `<div style="width:28px;height:28px;border-radius:999px;background:#10b981;color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:900;box-shadow:0 0 0 6px rgba(16,185,129,0.28);">EU</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });
    meMarkerRef.current = L.marker(center, { icon: meIcon, zIndexOffset: 500 })
      .addTo(map)
      .bindPopup(`<b>🚶 ${myDisplayName} (Tu)</b>`);

    mapInstRef.current = map;
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      if (mapInstRef.current) {
        mapInstRef.current.remove();
        mapInstRef.current = null;
      }
      stopsLayerRef.current = null;
      groupLayerRef.current = null;
      poiMarkerRef.current = null;
    };
  }, [stage?.id]);

  // Desenha os pontos do roteiro cultural da etapa
  useEffect(() => {
    if (!stopsLayerRef.current || !mapInstRef.current) return;
    const layer = stopsLayerRef.current;
    layer.clearLayers();

    const coords = [];
    walkingStops.forEach((st, idx) => {
      if (typeof st.latitude !== 'number' || typeof st.longitude !== 'number') return;
      coords.push([st.latitude, st.longitude]);

      const pin = L.divIcon({
        className: '',
        html: `<div style="width:26px;height:26px;border-radius:999px;background:#1E466E;color:#f3dfae;border:2px solid #f3dfae;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;box-shadow:0 2px 6px rgba(0,0,0,0.45);">${idx + 1}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });

      const marker = L.marker([st.latitude, st.longitude], { icon: pin }).addTo(layer);
      marker.bindPopup(`<b>${idx + 1}. ${st.name}</b>`);
      marker.on('click', () => {
        if (typeof onSelectStopFromMap === 'function') {
          onSelectStopFromMap(st);
        }
      });
    });

    if (coords.length >= 2) {
      L.polyline(coords, {
        color: '#38bdf8',
        weight: 3.5,
        dashArray: '6, 6',
        opacity: 0.85,
      }).addTo(layer);
    }

    if (!myGps && coords.length > 0) {
      mapInstRef.current.fitBounds(L.latLngBounds(coords), { padding: [40, 40], maxZoom: 16 });
    }
  }, [walkingStops]);

  // Atualiza marcador da própria posição GPS
  useEffect(() => {
    if (mapInstRef.current && meMarkerRef.current && myGps) {
      meMarkerRef.current.setLatLng([myGps.lat, myGps.lon]);
    }
  }, [myGps]);

  // Centra no ponto cultural selecionado na lista
  useEffect(() => {
    if (
      mapInstRef.current &&
      focusedStop &&
      typeof focusedStop.latitude === 'number' &&
      typeof focusedStop.longitude === 'number'
    ) {
      mapInstRef.current.setView([focusedStop.latitude, focusedStop.longitude], 17, {
        animate: true,
      });
    }
  }, [focusedStop?.id]);

  // Atualiza marcadores dos restantes viajantes do grupo em tempo real
  useEffect(() => {
    if (!groupLayerRef.current) return;
    const layer = groupLayerRef.current;
    layer.clearLayers();

    membersWithDistance.forEach((m) => {
      const initials = getInitials(m.displayName);
      const distText = m.distanceMeters != null ? formatWalkDistance(m.distanceMeters) : '';
      const walkText = m.distanceMeters != null ? formatWalkMinutes(m.distanceMeters) : '';

      const icon = L.divIcon({
        className: '',
        html: `<div style="display:flex;flex-direction:column;align-items:center;">
          <div style="width:30px;height:30px;border-radius:999px;background:${m.color};color:#fff;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;box-shadow:0 3px 8px rgba(0,0,0,0.45);">${initials}</div>
          <div style="margin-top:2px;background:rgba(11,23,38,0.9);color:#fff;padding:1px 5px;border-radius:6px;font-size:9.5px;font-weight:800;white-space:nowrap;border:1px solid rgba(255,255,255,0.2);">${m.displayName.split(' ')[0]}${distText ? ` · ${distText}` : ''}</div>
        </div>`,
        iconSize: [74, 46],
        iconAnchor: [37, 15],
      });

      L.marker([m.lat, m.lon], { icon, zIndexOffset: 420 })
        .addTo(layer)
        .bindPopup(
          `<div style="font-size:12px;">
            <b>🚶 ${m.displayName}</b>
            ${distText ? `<br/>Distância a ti: <b>${distText}</b> (${walkText})` : ''}
          </div>`
        );
    });
  }, [membersWithDistance]);

  // Marca destino escolhido no Concierge IA (restaurante / café / monumento)
  useEffect(() => {
    if (!mapInstRef.current) return;
    if (poiMarkerRef.current) {
      poiMarkerRef.current.remove();
      poiMarkerRef.current = null;
    }
    if (!pinnedPoi) return;

    const poiIcon = L.divIcon({
      className: '',
      html: `<div style="width:32px;height:32px;border-radius:999px;background:#dc2626;color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,0.5);">🍽️</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
    poiMarkerRef.current = L.marker([pinnedPoi.lat, pinnedPoi.lon], {
      icon: poiIcon,
      zIndexOffset: 600,
    })
      .addTo(mapInstRef.current)
      .bindPopup(
        `<b>${pinnedPoi.name}</b><br/>${pinnedPoi.badge} · ${pinnedPoi.distanceText} (${pinnedPoi.walkTimeText})`
      )
      .openPopup();

    mapInstRef.current.setView([pinnedPoi.lat, pinnedPoi.lon], 17, { animate: true });
  }, [pinnedPoi]);

  function handleFitGroup() {
    if (!mapInstRef.current) return;
    const pts = [];
    if (myGps) pts.push([myGps.lat, myGps.lon]);
    membersWithDistance.forEach((m) => pts.push([m.lat, m.lon]));
    if (pts.length >= 2) {
      mapInstRef.current.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 17 });
    } else if (pts.length === 1) {
      mapInstRef.current.setView(pts[0], 16, { animate: true });
    }
  }

  async function runConciergeScan(nextCategory = poiFilter, questionText = '') {
    const refCoord =
      myGps ||
      (walkingStops[0]
        ? { lat: walkingStops[0].latitude, lon: walkingStops[0].longitude }
        : null);

    if (!refCoord) {
      setConciergeError('Ativa o GPS do telemóvel para pesquisar restaurantes e locais perto de ti.');
      return;
    }

    setConciergeLoading(true);
    setConciergeError('');
    try {
      let pool = nearbyPlaces;
      if (pool.length === 0) {
        pool = await fetchNearbyPoisOsm(refCoord.lat, refCoord.lon, 900);
        setNearbyPlaces(pool);
      }

      const advice = await generateTourConciergeAdvice({
        places: pool,
        filterCategory: nextCategory,
        userQuestion: questionText,
        cityContext: stage?.destination_name || stage?.title || tripTitle || '',
        apiKey: getSavedGeminiKey(),
      });
      setConciergeAdvice(advice);
    } catch (err) {
      setConciergeError(err.message || 'Erro ao consultar locais próximos.');
    } finally {
      setConciergeLoading(false);
    }
  }

  function handleOpenConcierge(category = 'all') {
    setPoiFilter(category);
    setShowConcierge(true);
    runConciergeScan(category, '');
  }

  return (
    <div className="space-y-3">
      {/* Barra de Controlo do Grupo em Tempo Real & Concierge IA */}
      <div className="df-card p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-extrabold flex items-center gap-1.5" style={{ color: 'var(--gold)' }}>
              <span>👥 Grupo no Mapa ({membersWithDistance.length + 1})</span>
              <span
                className="inline-block w-2 h-2 rounded-full"
                style={{
                  background: realtimeStatus === 'connected' ? '#10b981' : '#f59e0b',
                }}
              />
            </div>
            <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--muted)' }}>
              {membersWithDistance.length === 0
                ? shareMyLocation
                  ? 'A partilhar a tua posição (aguarda companheiros)'
                  : 'Partilha de localização pausada'
                : membersWithDistance
                    .map(
                      (m) =>
                        `${m.displayName.split(' ')[0]} (${
                          m.distanceMeters != null ? formatWalkDistance(m.distanceMeters) : '--'
                        })`
                    )
                    .join(' · ')}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {membersWithDistance.length > 0 && (
              <button
                type="button"
                onClick={handleFitGroup}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-sky-700 text-white"
                title="Enquadrar todos os participantes"
              >
                🎯 Grupo
              </button>
            )}
            <button
              type="button"
              onClick={() => setShareMyLocation((v) => !v)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold"
              style={
                shareMyLocation
                  ? { background: '#059669', color: '#fff' }
                  : { background: 'var(--surface-2)', color: 'var(--muted)' }
              }
            >
              {shareMyLocation ? '📡 Visível' : '🙈 Oculto'}
            </button>
          </div>
        </div>

        {/* Atalhos Rápidos do Concierge IA Local */}
        <div className="grid grid-cols-3 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => handleOpenConcierge('food')}
            className="py-2 px-2 rounded-xl text-[11px] font-extrabold text-white flex items-center justify-center gap-1"
            style={{ background: 'linear-gradient(135deg, #1E466E, #2B5B84)' }}
          >
            🍽️ Restaurantes IA
          </button>
          <button
            type="button"
            onClick={() => handleOpenConcierge('cafe')}
            className="py-2 px-2 rounded-xl text-[11px] font-extrabold text-white flex items-center justify-center gap-1"
            style={{ background: 'linear-gradient(135deg, #1E466E, #2B5B84)' }}
          >
            ☕ Cafés / Esplanada
          </button>
          <button
            type="button"
            onClick={() => handleOpenConcierge('sight')}
            className="py-2 px-2 rounded-xl text-[11px] font-extrabold text-white flex items-center justify-center gap-1"
            style={{ background: 'linear-gradient(135deg, #1E466E, #2B5B84)' }}
          >
            🏛️ Visitar Perto
          </button>
        </div>
      </div>

      {/* Mapa Interativo */}
      <div className="relative w-full h-72 rounded-2xl overflow-hidden border border-slate-700 shadow-lg">
        <div ref={mapElRef} className="w-full h-full" />

        {gpsError && (
          <div className="absolute bottom-2 left-2 right-2 z-[400] px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-950/90 text-amber-200 border border-amber-500/40">
            📡 {gpsError}
          </div>
        )}

        {pinnedPoi && (
          <div
            className="absolute top-2 left-2 right-2 z-[400] px-3 py-2 rounded-xl flex items-center justify-between gap-2 shadow-lg"
            style={{ background: 'rgba(11,23,38,0.94)', border: '1px solid rgba(243,223,174,0.4)' }}
          >
            <div className="min-w-0 text-xs">
              <div className="font-extrabold text-amber-300 truncate">
                🎯 Destino: {pinnedPoi.name}
              </div>
              <div className="text-[11px] text-slate-300">
                {pinnedPoi.distanceText} · {pinnedPoi.walkTimeText}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPinnedPoi(null)}
              className="px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800 text-slate-200 shrink-0"
            >
              Limpar
            </button>
          </div>
        )}
      </div>

      {/* Modal do Concierge IA Local (Restaurantes, Cafés & Pontos de Interesse) */}
      {showConcierge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
          <div className="df-card w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden">
            <div
              className="px-4 py-3 flex items-center justify-between gap-2 shrink-0"
              style={{
                background: 'linear-gradient(135deg, #0b1726, #1a3a5c)',
                borderBottom: '1px solid rgba(255,255,255,0.14)',
              }}
            >
              <div>
                <h3 className="text-base font-extrabold text-white m-0">
                  🤖 Concierge IA · Na Tua Zona
                </h3>
                <div className="text-[11px] text-sky-200">
                  {conciergeAdvice?.source === 'gemini'
                    ? 'Curadoria ativa via Google Gemini AI'
                    : 'Pesquisa local OpenStreetMap + Curadoria Inteligente'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowConcierge(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/15 text-white"
              >
                Fechar
              </button>
            </div>

            {/* Filtros por Categoria */}
            <div className="px-4 pt-3 flex items-center gap-1.5 shrink-0">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'food', label: '🍽️ Restaurantes' },
                { id: 'cafe', label: '☕ Cafés' },
                { id: 'sight', label: '🏛️ Visitar' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setPoiFilter(tab.id);
                    runConciergeScan(tab.id, '');
                  }}
                  className="flex-1 py-1.5 px-2 rounded-xl text-[11px] font-extrabold transition"
                  style={
                    poiFilter === tab.id
                      ? { background: '#1E466E', color: '#fff' }
                      : { background: 'var(--surface-2)', color: 'var(--muted)' }
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Corpo */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* Pergunta personalizada ao Guia IA */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!customQuestion.trim()) return;
                  runConciergeScan(poiFilter, customQuestion.trim());
                  setCustomQuestion('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={customQuestion}
                  onChange={(e) => setCustomQuestion(e.target.value)}
                  placeholder="Ex: Restaurante típico com esplanada aqui perto..."
                  className="df-input flex-1 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={conciergeLoading || !customQuestion.trim()}
                  className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 text-white disabled:opacity-50"
                >
                  Perguntar
                </button>
              </form>

              {conciergeError && (
                <div className="p-2.5 rounded-xl text-xs font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                  {conciergeError}
                </div>
              )}

              {/* Recomendação IA */}
              {conciergeLoading ? (
                <div className="p-4 rounded-xl text-center text-xs font-bold bg-slate-900/70 text-sky-300">
                  ⏳ A procurar restaurantes e pontos de interesse num raio de 900 m...
                </div>
              ) : (
                conciergeAdvice && (
                  <div
                    className="p-3 rounded-xl text-xs leading-relaxed"
                    style={{
                      background: 'rgba(30, 70, 110, 0.35)',
                      border: '1px solid rgba(243, 223, 174, 0.35)',
                    }}
                  >
                    <div className="font-extrabold text-amber-300 mb-1">
                      ✨ Sugestão do Guia IA
                    </div>
                    <div className="text-slate-100">{conciergeAdvice.adviceText}</div>
                  </div>
                )
              )}

              {/* Lista de Locais Encontrados */}
              {conciergeAdvice?.recommendedPlaces?.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="text-[11px] font-extrabold uppercase tracking-wider"
                    style={{ color: 'var(--muted)' }}
                  >
                    Locais Mais Próximos (Raio 900 m)
                  </div>
                  {conciergeAdvice.recommendedPlaces.map((place) => (
                    <div
                      key={place.id}
                      className="p-3 rounded-xl flex items-center justify-between gap-2"
                      style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
                    >
                      <div className="min-w-0">
                        <div className="text-[10.5px] font-extrabold text-amber-300">
                          {place.badge}
                          {place.outdoorSeating ? ' · ☀️ Esplanada' : ''}
                        </div>
                        <div className="text-sm font-bold text-white truncate">{place.name}</div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                          {place.detail}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-extrabold text-sky-300">
                          {place.distanceText}
                        </div>
                        <div className="text-[10px] text-slate-400">{place.walkTimeText}</div>
                        <button
                          type="button"
                          onClick={() => {
                            setPinnedPoi(place);
                            setShowConcierge(false);
                          }}
                          className="mt-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-600 text-white"
                        >
                          📍 Ver no Mapa
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
