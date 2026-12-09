import React, { useState, useEffect } from 'react';
import {
  getSavedGeminiKey,
  saveGeminiKey,
  clearGeminiKey,
  fetchNearbyPoisOsm,
  generateTourConciergeAdvice,
} from '../utils/aiTourConcierge';
import { buildPedestrianNavUrl } from '../utils/geoUtils';

export default function LocalAiConciergeModal({
  isOpen,
  onClose,
  userPos = null,
  fallbackCoord = null,
  cityContext = '',
  initialCategory = 'all',
  onPinOnWalkMap,
}) {
  const [category, setCategory] = useState(initialCategory);
  const [places, setPlaces] = useState([]);
  const [advice, setAdvice] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [question, setQuestion] = useState('');

  const [showKeyBox, setShowKeyBox] = useState(false);
  const [keyInput, setKeyInput] = useState(() => getSavedGeminiKey());

  useEffect(() => {
    if (!isOpen) return;
    setCategory(initialCategory);
    runScan(initialCategory, '');
  }, [isOpen, initialCategory]);

  async function runScan(cat = category, userQ = '') {
    const coord = userPos || fallbackCoord;
    if (!coord || typeof coord.lat !== 'number') {
      setErrorMsg('Ativa o GPS do telemóvel para pesquisar restaurantes e locais perto de ti.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      let pool = places;
      if (pool.length === 0) {
        pool = await fetchNearbyPoisOsm(coord.lat, coord.lon, 900);
        setPlaces(pool);
      }

      const res = await generateTourConciergeAdvice({
        places: pool,
        filterCategory: cat,
        userQuestion: userQ,
        cityContext,
        apiKey: getSavedGeminiKey(),
      });
      setAdvice(res);
    } catch (err) {
      setErrorMsg(err.message || 'Erro ao pesquisar locais próximos.');
    } finally {
      setLoading(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto" style={{ background: 'var(--bg)' }}>
      {/* Cabeçalho */}
      <div
        className="df2-header safe-top px-4 pb-3 flex items-center justify-between gap-2 sticky top-0 z-10"
        style={{ borderRadius: 0 }}
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
            🤖 Concierge IA · Raio Pedestre 900 m
          </div>
          <h3 className="text-base font-bold m-0 truncate text-white">
            Restaurantes &amp; Locais na Zona
          </h3>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowKeyBox((v) => !v)}
            className="df2-header-btn px-2.5 py-2 rounded-xl text-xs font-bold"
            title="Configurar chave Google Gemini (opcional)"
          >
            🔑 {getSavedGeminiKey() ? 'Gemini ✓' : 'IA'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="df2-header-btn px-3 py-2 rounded-xl text-xs font-bold"
          >
            ✕ Fechar
          </button>
        </div>
      </div>

      <div className="p-4 pb-24 space-y-3.5 max-w-2xl mx-auto w-full">
        {showKeyBox && (
          <div className="df-card p-3.5 space-y-2 text-xs">
            <div className="font-bold">🔑 Chave Google Gemini (Opcional)</div>
            <p className="m-0" style={{ color: 'var(--muted)' }}>
              A pesquisa de restaurantes, cafés e monumentos próximos funciona automaticamente sem chave. Se inserires uma chave gratuita do Google AI Studio, o guia sintetiza recomendações personalizadas.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="AIzaSy..."
                className="df-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  saveGeminiKey(keyInput);
                  setShowKeyBox(false);
                  runScan(category, '');
                }}
                className="px-3 py-2 rounded-xl font-bold text-white"
                style={{ background: '#059669' }}
              >
                Guardar
              </button>
              {getSavedGeminiKey() && (
                <button
                  type="button"
                  onClick={() => {
                    clearGeminiKey();
                    setKeyInput('');
                  }}
                  className="px-2.5 py-2 rounded-xl font-bold bg-red-600/80 text-white"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>
        )}

        {/* Separadores de Categoria */}
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'food', label: '🍽️ Comer' },
            { id: 'cafe', label: '☕ Cafés' },
            { id: 'sight', label: '🏛️ Visitar' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCategory(tab.id);
                runScan(tab.id, '');
              }}
              className="py-2 px-2 rounded-xl text-xs font-bold transition"
              style={
                category === tab.id
                  ? { background: 'linear-gradient(135deg, #1E466E, #2B5B84)', color: '#fff' }
                  : { background: 'var(--surface)', color: 'var(--muted)', border: '1px solid var(--line)' }
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Pergunta Livre */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!question.trim()) return;
            runScan(category, question.trim());
            setQuestion('');
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ex: Restaurante típico com esplanada para o grupo..."
            className="df-input flex-1 px-3.5 py-2.5 text-xs"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-white shrink-0 disabled:opacity-50"
            style={{ background: '#059669' }}
          >
            Perguntar
          </button>
        </form>

        {errorMsg && (
          <div
            className="p-3 rounded-xl text-xs font-semibold"
            style={{ background: 'rgba(229,115,115,0.16)', color: 'var(--red)' }}
          >
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="df-card p-5 text-center text-xs font-bold" style={{ color: 'var(--accent-bright)' }}>
            ⏳ A analisar restaurantes, esplanadas e pontos de interesse na tua zona...
          </div>
        ) : (
          advice && (
            <div
              className="df-card p-4 space-y-1.5"
              style={{ borderLeft: '4px solid var(--gold)' }}
            >
              <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                ✨ Recomendação {advice.source === 'gemini' ? 'Gemini AI' : 'do Guia Local'}
              </div>
              <p className="text-xs leading-relaxed m-0">{advice.adviceText}</p>
            </div>
          )
        )}

        {advice?.recommendedPlaces?.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider px-1" style={{ color: 'var(--muted)' }}>
              Locais Encontrados Perto de Ti ({advice.recommendedPlaces.length})
            </div>
            {advice.recommendedPlaces.map((place) => (
              <div key={place.id} className="df-card p-3.5 flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold" style={{ color: 'var(--gold)' }}>
                    {place.badge}
                    {place.outdoorSeating ? ' · ☀️ Esplanada' : ''}
                  </div>
                  <div className="text-sm font-bold truncate mt-0.5">{place.name}</div>
                  {place.detail && (
                    <div className="text-xs truncate" style={{ color: 'var(--muted)' }}>
                      {place.detail}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0 space-y-1">
                  <div className="text-xs font-extrabold" style={{ color: 'var(--accent-bright)' }}>
                    {place.distanceText} · {place.walkTimeText}
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onPinOnWalkMap(place);
                        onClose();
                      }}
                      className="df-input px-2.5 py-1.5 rounded-lg text-[11px] font-bold"
                    >
                      🗺️ Mapa
                    </button>
                    <a
                      href={buildPedestrianNavUrl(place.lat, place.lon, place.name)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white"
                      style={{ background: '#059669' }}
                    >
                      🚶 Ir
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
