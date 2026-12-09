import React, { useState, useEffect } from 'react';
import { buildPedestrianNavUrl, haversineMeters, formatWalkingDistance } from '../utils/geoUtils';

export default function CulturalGuideTab({
  pois = [],
  userPos = null,
  selectedPoi = null,
  onSelectPoi,
  onOpenAiConcierge,
}) {
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('ALL');
  const [speakingId, setSpeakingId] = useState(null);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const cities = Array.from(new Set(pois.map((p) => (p.city || '').trim()).filter(Boolean)));

  const filteredPois = pois.filter((p) => {
    const matchesCity = cityFilter === 'ALL' || (p.city || '').trim() === cityFilter;
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      (p.name || '').toLowerCase().includes(q) ||
      (p.city || '').toLowerCase().includes(q) ||
      (p.classification || '').toLowerCase().includes(q);
    return matchesCity && matchesQ;
  });

  function handleSpeakPoi(poi) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      alert('O teu navegador não suporta leitura de áudio.');
      return;
    }

    if (speakingId === poi.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }

    window.speechSynthesis.cancel();
    const parts = [
      `${poi.name}, em ${poi.city}.`,
      poi.classification ? `Classificação: ${poi.classification}.` : '',
      poi.construction_period ? `Período de construção: ${poi.construction_period}.` : '',
      poi.curiosities ? `História e curiosidades: ${poi.curiosities}` : '',
      poi.visitor_tips ? `Dicas de visita: ${poi.visitor_tips}` : '',
    ].filter(Boolean);

    const utter = new SpeechSynthesisUtterance(parts.join(' '));
    utter.lang = 'pt-PT';
    utter.rate = 0.98;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(poi.id);
    window.speechSynthesis.speak(utter);
  }

  return (
    <div className="space-y-4">
      {/* Barra de pesquisa e filtro por cidade */}
      <div className="df-card p-3.5 space-y-2.5">
        <input
          placeholder="🔍 Pesquisar monumento, cidade ou estilo..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="df-input w-full px-3.5 py-2.5 text-sm"
        />

        {cities.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setCityFilter('ALL')}
              className="px-3 py-1 rounded-lg text-xs font-bold shrink-0"
              style={
                cityFilter === 'ALL'
                  ? { background: 'var(--accent)', color: '#fff' }
                  : { background: 'var(--surface-2)', color: 'var(--muted)' }
              }
            >
              Todas ({pois.length})
            </button>
            {cities.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCityFilter(c)}
                className="px-3 py-1 rounded-lg text-xs font-bold shrink-0"
                style={
                  cityFilter === c
                    ? { background: 'var(--accent)', color: '#fff' }
                    : { background: 'var(--surface-2)', color: 'var(--muted)' }
                }
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Atalho Concierge IA na Zona Atual */}
      {typeof onOpenAiConcierge === 'function' && (
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onOpenAiConcierge('food')}
            className="df-card py-2.5 px-2 text-xs font-bold text-center active:scale-[0.99] transition"
          >
            🍽️ Restaurantes IA
          </button>
          <button
            type="button"
            onClick={() => onOpenAiConcierge('cafe')}
            className="df-card py-2.5 px-2 text-xs font-bold text-center active:scale-[0.99] transition"
          >
            ☕ Cafés Perto
          </button>
          <button
            type="button"
            onClick={() => onOpenAiConcierge('sight')}
            className="df-card py-2.5 px-2 text-xs font-bold text-center active:scale-[0.99] transition"
          >
            🏛️ Visitar Zona
          </button>
        </div>
      )}

      {/* Lista de Fichas Culturais */}
      {filteredPois.length === 0 ? (
        <div className="df-card p-6 text-center text-xs" style={{ color: 'var(--muted)' }}>
          Nenhuma ficha cultural encontrada para esta pesquisa.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPois.map((poi) => {
            const dist =
              userPos && typeof poi.latitude === 'number'
                ? haversineMeters(userPos.lat, userPos.lon, poi.latitude, poi.longitude)
                : null;

            return (
              <div
                key={poi.id}
                onClick={() => onSelectPoi(poi)}
                className="df-card overflow-hidden cursor-pointer active:scale-[0.99] transition"
              >
                {poi.hero_photo_url && (
                  <img
                    src={poi.hero_photo_url}
                    alt={poi.name}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className="w-full h-44 object-cover block border-b"
                    style={{ borderColor: 'var(--line)' }}
                  />
                )}
                <div className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold" style={{ color: 'var(--accent-bright)' }}>
                        📍 {poi.city}
                        {poi.scheduled_time ? ` · 🕒 ${String(poi.scheduled_time).slice(0, 5)}` : ''}
                        {dist !== null ? ` · a ${formatWalkingDistance(dist)}` : ''}
                      </div>
                      <h3 className="text-base font-bold m-0 mt-0.5">{poi.name}</h3>
                    </div>
                  </div>

                  {poi.classification && (
                    <div
                      className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                      style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}
                    >
                      {poi.classification}
                    </div>
                  )}

                  {poi.curiosities && (
                    <p className="text-xs m-0 line-clamp-2" style={{ color: 'var(--muted)' }}>
                      {poi.curiosities}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSpeakPoi(poi);
                      }}
                      className="df-input px-3 py-1.5 rounded-xl text-xs font-bold"
                    >
                      {speakingId === poi.id ? '⏹️ Parar Áudio' : '🔊 Ouvir Guia'}
                    </button>
                    {typeof poi.latitude === 'number' && typeof poi.longitude === 'number' && (
                      <a
                        href={buildPedestrianNavUrl(poi.latitude, poi.longitude, poi.name)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="df-input px-3 py-1.5 rounded-xl text-xs font-bold"
                      >
                        🚶 Ir a pé
                      </a>
                    )}
                    <span className="ml-auto text-xs font-bold" style={{ color: 'var(--accent-bright)' }}>
                      Ler ficha →
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Leitura Completa da Ficha Cultural */}
      {selectedPoi && (
        <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto" style={{ background: 'var(--bg)' }}>
          <div
            className="df2-header safe-top px-4 pb-3 flex items-center justify-between gap-2 sticky top-0 z-10"
            style={{ borderRadius: 0 }}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                🏛️ {selectedPoi.city}
              </div>
              <h3 className="text-base font-bold m-0 truncate text-white">{selectedPoi.name}</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
                setSpeakingId(null);
                onSelectPoi(null);
              }}
              className="df2-header-btn px-3.5 py-2 rounded-xl text-xs font-bold shrink-0"
            >
              ✕ Fechar
            </button>
          </div>

          <div className="p-4 pb-24 space-y-4 max-w-2xl mx-auto w-full">
            {selectedPoi.hero_photo_url && (
              <img
                src={selectedPoi.hero_photo_url}
                alt={selectedPoi.name}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="w-full max-h-64 object-cover rounded-2xl border"
                style={{ borderColor: 'var(--line)' }}
              />
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSpeakPoi(selectedPoi)}
                className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-white shadow"
                style={{ background: 'linear-gradient(135deg, #1E466E, #2B5B84)' }}
              >
                {speakingId === selectedPoi.id ? '⏹️ Parar Áudio-Guia' : '🔊 Ouvir Áudio-Guia PT-PT'}
              </button>
              {typeof selectedPoi.latitude === 'number' && typeof selectedPoi.longitude === 'number' && (
                <a
                  href={buildPedestrianNavUrl(selectedPoi.latitude, selectedPoi.longitude, selectedPoi.name)}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2.5 px-4 rounded-xl text-xs font-bold text-white shadow"
                  style={{ background: '#059669' }}
                >
                  🚶 Navegar a Pé
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {selectedPoi.location_details && (
                <div className="df-card p-3">
                  <div className="text-[10px] font-extrabold uppercase" style={{ color: 'var(--muted)' }}>
                    Localização
                  </div>
                  <div className="text-xs font-semibold mt-0.5">{selectedPoi.location_details}</div>
                </div>
              )}
              {selectedPoi.classification && (
                <div className="df-card p-3">
                  <div className="text-[10px] font-extrabold uppercase" style={{ color: 'var(--muted)' }}>
                    Classificação Patrimonial
                  </div>
                  <div className="text-xs font-semibold mt-0.5">{selectedPoi.classification}</div>
                </div>
              )}
              {selectedPoi.construction_period && (
                <div className="df-card p-3">
                  <div className="text-[10px] font-extrabold uppercase" style={{ color: 'var(--muted)' }}>
                    Período de Construção
                  </div>
                  <div className="text-xs font-semibold mt-0.5">{selectedPoi.construction_period}</div>
                </div>
              )}
              {selectedPoi.architectural_styles && (
                <div className="df-card p-3">
                  <div className="text-[10px] font-extrabold uppercase" style={{ color: 'var(--muted)' }}>
                    Estilos Arquitetónicos
                  </div>
                  <div className="text-xs font-semibold mt-0.5">{selectedPoi.architectural_styles}</div>
                </div>
              )}
            </div>

            {selectedPoi.dimensions_specs && (
              <div className="df-card p-3.5">
                <div className="text-[10px] font-extrabold uppercase" style={{ color: 'var(--muted)' }}>
                  📐 Dimensões &amp; Especificações
                </div>
                <div className="text-xs mt-1 whitespace-pre-line">{selectedPoi.dimensions_specs}</div>
              </div>
            )}

            {selectedPoi.curiosities && (
              <div className="df-card p-4 space-y-1.5">
                <div className="text-xs font-extrabold uppercase" style={{ color: 'var(--accent-bright)' }}>
                  📜 História &amp; Curiosidades
                </div>
                <p className="text-sm m-0 whitespace-pre-line leading-relaxed">{selectedPoi.curiosities}</p>
              </div>
            )}

            {selectedPoi.visitor_tips && (
              <div
                className="df-card p-4 space-y-1.5"
                style={{ borderLeft: '4px solid var(--good)' }}
              >
                <div className="text-xs font-extrabold uppercase" style={{ color: 'var(--good)' }}>
                  🧭 Dicas Práticas de Visita
                </div>
                <p className="text-sm m-0 whitespace-pre-line leading-relaxed">{selectedPoi.visitor_tips}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
