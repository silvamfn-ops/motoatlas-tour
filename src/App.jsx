import React, { useState, useEffect } from 'react';
import {
  applyMagicLinkIfPresent,
  getSupabaseConfig,
  saveSupabaseConfig,
  clearSupabaseConfig,
  getSupabaseClient,
} from './lib/supabase';
import {
  saveCachedTripsList,
  loadCachedTripsList,
  saveTripBundleOffline,
  loadTripBundleOffline,
} from './utils/offlineStore';
import {
  getSavedGeminiKey,
  saveGeminiKey,
  clearGeminiKey,
} from './utils/aiTourConcierge';
import TourMapAndConcierge from './components/TourMapAndConcierge';

const APP_VERSION = '1.1.0';

applyMagicLinkIfPresent();

function MotoAtlasTourLogo({ size = 34 }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className="block">
      <defs>
        <linearGradient id="tLogoBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0b1726" />
          <stop offset="100%" stopColor="#1a3a5c" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#tLogoBg)" />
      <circle cx="32" cy="32" r="21" fill="none" stroke="#f3dfae" strokeWidth="2.5" />
      <polygon points="32,12 36,32 32,28 28,32" fill="#10b981" />
      <polygon points="32,52 36,32 32,36 28,32" fill="#f3dfae" />
      <circle cx="32" cy="32" r="3" fill="#0b1726" stroke="#f3dfae" strokeWidth="1.5" />
    </svg>
  );
}

export default function App() {
  const [config, setConfig] = useState(() => getSupabaseConfig());
  const [setupUrl, setSetupUrl] = useState(config.url || '');
  const [setupKey, setSetupKey] = useState(config.key || '');

  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncing, setSyncing] = useState(false);

  const [trips, setTrips] = useState(() => loadCachedTripsList());
  const [selectedTripId, setSelectedTripId] = useState(
    () => localStorage.getItem('ma_tour_selected_trip') || ''
  );

  const [stages, setStages] = useState([]);
  const [walkingStopsByStage, setWalkingStopsByStage] = useState({});
  const [travelers, setTravelers] = useState([]);
  const [selectedStageId, setSelectedStageId] = useState('');
  const [focusedStop, setFocusedStop] = useState(null);
  const [speakingStopId, setSpeakingStopId] = useState(null);

  const [showAiConfig, setShowAiConfig] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState(() => getSavedGeminiKey());

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const supabase = getSupabaseClient();

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data?.session || null);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
    });
    return () => sub?.subscription?.unsubscribe();
  }, [config.url, config.key]);

  useEffect(() => {
    if (!session || !supabase) return;
    loadTripsForUser();
  }, [session, isOnline]);

  useEffect(() => {
    if (!selectedTripId) return;
    localStorage.setItem('ma_tour_selected_trip', selectedTripId);
    const cached = loadTripBundleOffline(selectedTripId);
    if (cached) {
      const stList = cached.stages || [];
      setStages(stList);
      setWalkingStopsByStage(cached.walkingStopsByStage || {});
      setTravelers(cached.travelers || []);
      if (stList.length > 0 && !stList.some((s) => s.id === selectedStageId)) {
        setSelectedStageId(stList[0].id);
      }
    }
    if (session && supabase && isOnline) {
      syncTripFromSupabase(selectedTripId);
    }
  }, [selectedTripId, session, isOnline]);

  async function loadTripsForUser() {
    if (!isOnline || !supabase) return;
    try {
      const userEmail = (session?.user?.email || '').toLowerCase().trim();
      const userId = session?.user?.id;

      const { data: ownedTrips } = await supabase
        .from('trips')
        .select('*')
        .eq('user_id', userId)
        .order('start_date', { ascending: true });

      let invitedTripIds = [];
      if (userEmail) {
        const { data: travRows } = await supabase
          .from('trip_travelers')
          .select('trip_id, tour_access')
          .ilike('email', userEmail)
          .eq('tour_access', true);
        invitedTripIds = (travRows || []).map((r) => r.trip_id).filter(Boolean);
      }

      let invitedTrips = [];
      if (invitedTripIds.length > 0) {
        const { data: invData } = await supabase
          .from('trips')
          .select('*')
          .in('id', invitedTripIds)
          .order('start_date', { ascending: true });
        invitedTrips = invData || [];
      }

      const map = new Map();
      [...(ownedTrips || []), ...invitedTrips].forEach((t) => map.set(t.id, t));
      const finalTrips = Array.from(map.values());

      setTrips(finalTrips);
      saveCachedTripsList(finalTrips);

      if (finalTrips.length > 0 && (!selectedTripId || !finalTrips.some((t) => t.id === selectedTripId))) {
        setSelectedTripId(finalTrips[0].id);
      }
    } catch (e) {
      console.warn('Falha ao carregar viagens:', e);
    }
  }

  async function syncTripFromSupabase(tripId) {
    if (!supabase || !tripId) return;
    setSyncing(true);
    try {
      const [stagesRes, travRes] = await Promise.all([
        supabase.from('stages').select('*').eq('trip_id', tripId).order('day_number', { ascending: true }),
        supabase.from('trip_travelers').select('*').eq('trip_id', tripId).order('created_at', { ascending: true }),
      ]);

      const stagesList = stagesRes.data || [];
      const travelersList = travRes.data || [];
      const stageIds = stagesList.map((s) => s.id);
      const walkMap = {};

      if (stageIds.length > 0) {
        const { data: walkData } = await supabase
          .from('walking_tour_stops')
          .select('*')
          .in('stage_id', stageIds)
          .order('stop_order', { ascending: true });

        (walkData || []).forEach((w) => {
          if (!walkMap[w.stage_id]) walkMap[w.stage_id] = [];
          walkMap[w.stage_id].push(w);
        });
      }

      saveTripBundleOffline(tripId, {
        stages: stagesList,
        walkingStopsByStage: walkMap,
        travelers: travelersList,
      });
      setStages(stagesList);
      setWalkingStopsByStage(walkMap);
      setTravelers(travelersList);
      if (stagesList.length > 0 && !stagesList.some((s) => s.id === selectedStageId)) {
        setSelectedStageId(stagesList[0].id);
      }
    } finally {
      setSyncing(false);
    }
  }

  function handleSpeakStopNotes(stop) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingStopId === stop.id) {
      window.speechSynthesis.cancel();
      setSpeakingStopId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const text = [stop.name, stop.historical_notes || stop.description || '']
      .filter(Boolean)
      .join('. ');
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'pt-PT';
    utter.rate = 1.0;
    utter.onend = () => setSpeakingStopId(null);
    setSpeakingStopId(stop.id);
    window.speechSynthesis.speak(utter);
  }

  async function handleLogin(e) {
    e.preventDefault();
    if (!supabase) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
    } catch (err) {
      setAuthError(err.message || 'Falha ao iniciar sessão.');
    } finally {
      setAuthBusy(false);
    }
  }

  function handleSaveConfigSubmit(e) {
    e.preventDefault();
    if (!setupUrl.trim() || !setupKey.trim()) return;
    saveSupabaseConfig(setupUrl, setupKey);
    setConfig(getSupabaseConfig());
  }

  const userEmailLower = (session?.user?.email || '').toLowerCase().trim();
  const matchedTraveler = travelers.find(
    (t) => (t.email || '').toLowerCase().trim() === userEmailLower
  );
  const currentUserProfile = {
    id: session?.user?.id || userEmailLower || 'walker',
    email: session?.user?.email || '',
    displayName:
      matchedTraveler?.nickname ||
      matchedTraveler?.full_name ||
      (session?.user?.email ? session.user.email.split('@')[0] : 'Viajante'),
  };

  const activeTrip = trips.find((t) => t.id === selectedTripId) || null;
  const activeStage = stages.find((s) => s.id === selectedStageId) || stages[0] || null;
  const activeWalkingStops = activeStage ? walkingStopsByStage[activeStage.id] || [] : [];

  if (!config.url || !config.key) {
    return (
      <div className="min-h-screen flex items-center justify-center p-5">
        <form onSubmit={handleSaveConfigSubmit} className="df-card p-6 w-full max-w-md space-y-4">
          <div className="flex items-center gap-3">
            <MotoAtlasTourLogo size={42} />
            <div>
              <h1 className="text-lg font-extrabold m-0">MotoAtlas Tour</h1>
              <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                Ligação ao projeto Supabase da viagem
              </p>
            </div>
          </div>
          <input
            required
            placeholder="https://xxxxx.supabase.co"
            value={setupUrl}
            onChange={(e) => setSetupUrl(e.target.value)}
            className="df-input w-full px-3.5 py-2.5 text-sm"
          />
          <input
            required
            placeholder="Supabase Anon Public Key (eyJ...)"
            value={setupKey}
            onChange={(e) => setSetupKey(e.target.value)}
            className="df-input w-full px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            className="w-full py-3 rounded-xl text-sm font-bold text-white shadow"
            style={{ background: 'linear-gradient(135deg, #1E466E, #2B5B84)' }}
          >
            Guardar Ligação
          </button>
        </form>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm font-semibold">
        ⏳ A iniciar MotoAtlas Tour...
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center p-5">
        <form onSubmit={handleLogin} className="df-card p-6 w-full max-w-md space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <MotoAtlasTourLogo size={42} />
              <div>
                <h1 className="text-lg font-extrabold m-0">MotoAtlas Tour</h1>
                <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
                  Copiloto Pedestre &amp; Guia Cultural
                </p>
              </div>
            </div>
            <span className="df2-version-badge">v{APP_VERSION}</span>
          </div>

          {authError && (
            <div
              className="p-3 rounded-xl text-xs font-semibold"
              style={{ background: 'rgba(248,113,113,0.16)', color: 'var(--red)' }}
            >
              {authError}
            </div>
          )}

          <input
            type="email"
            required
            placeholder="E-mail do viajante"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="df-input w-full px-3.5 py-3 text-sm"
          />
          <input
            type="password"
            required
            placeholder="Palavra-passe"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="df-input w-full px-3.5 py-3 text-sm"
          />

          <button
            type="submit"
            disabled={authBusy}
            className="w-full py-3 rounded-xl text-sm font-bold text-white shadow"
            style={{ background: 'linear-gradient(135deg, #1E466E, #2B5B84)' }}
          >
            {authBusy ? '⏳ A entrar...' : 'Entrar no Guia da Viagem'}
          </button>

          {!config.isFromEnv && (
            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setSetupUrl(config.url);
                  setSetupKey(config.key);
                  clearSupabaseConfig();
                  setConfig(getSupabaseConfig());
                }}
                className="text-xs underline"
                style={{ color: 'var(--muted)' }}
              >
                Alterar servidor Supabase
              </button>
            </div>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col pb-10">
      <header className="df2-header px-4 py-3.5 sticky top-0 z-30">
        <div className="max-w-lg mx-auto space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <MotoAtlasTourLogo size={34} />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold text-sm text-white">MotoAtlas Tour</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    style={
                      isOnline
                        ? { background: 'rgba(16,185,129,0.2)', color: '#6ee7b7' }
                        : { background: 'rgba(245,158,11,0.22)', color: '#fde68a' }
                    }
                  >
                    {isOnline ? '● Online' : '● Offline'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300">{currentUserProfile.displayName}</div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowAiConfig((v) => !v)}
                className="df2-header-btn px-2.5 py-1.5 rounded-xl text-xs font-bold"
                title="Configurar chave Gemini AI (opcional)"
              >
                🤖 {getSavedGeminiKey() ? 'IA ✓' : 'IA'}
              </button>
              <button
                type="button"
                disabled={!isOnline || syncing || !selectedTripId}
                onClick={() => syncTripFromSupabase(selectedTripId)}
                className="df2-header-btn px-2.5 py-1.5 rounded-xl text-xs font-bold disabled:opacity-45"
                title="Sincronizar roteiro"
              >
                {syncing ? '⏳' : '🔄'}
              </button>
              <button
                type="button"
                onClick={() => supabase?.auth.signOut()}
                className="df2-header-btn px-2.5 py-1.5 rounded-xl text-xs font-bold"
              >
                Sair
              </button>
            </div>
          </div>

          {trips.length > 0 && (
            <select
              value={selectedTripId}
              onChange={(e) => setSelectedTripId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-white/10 text-white border border-white/20 focus:outline-none"
            >
              {trips.map((t) => (
                <option key={t.id} value={t.id} className="text-slate-900">
                  🧭 {t.title}
                </option>
              ))}
            </select>
          )}

          {stages.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {stages.map((st) => {
                const isSel = activeStage?.id === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setSelectedStageId(st.id);
                      setFocusedStop(null);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition"
                    style={
                      isSel
                        ? { background: '#f3dfae', color: '#0b1726' }
                        : { background: 'rgba(255,255,255,0.08)', color: '#cbd5e1' }
                    }
                  >
                    Dia {st.day_number} · {st.destination_name || st.title}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 px-4 pt-4 max-w-lg mx-auto w-full space-y-4">
        {showAiConfig && (
          <div className="df-card p-3.5 space-y-2 text-xs">
            <div className="font-extrabold">🤖 Concierge IA · Chave Google Gemini (Opcional)</div>
            <p className="m-0" style={{ color: 'var(--muted)' }}>
              A pesquisa de restaurantes, cafés e monumentos próximos funciona automaticamente sem chave. Se inserires uma chave gratuita do Google AI Studio, o guia sintetiza recomendações gastronómicas e culturais personalizadas.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                value={geminiKeyInput}
                onChange={(e) => setGeminiKeyInput(e.target.value)}
                placeholder="AIzaSy..."
                className="df-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  saveGeminiKey(geminiKeyInput);
                  setShowAiConfig(false);
                }}
                className="px-3 py-2 rounded-xl font-extrabold text-white"
                style={{ background: '#059669' }}
              >
                Guardar
              </button>
              {getSavedGeminiKey() && (
                <button
                  type="button"
                  onClick={() => {
                    clearGeminiKey();
                    setGeminiKeyInput('');
                  }}
                  className="px-2.5 py-2 rounded-xl font-bold bg-red-600/80 text-white"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mapa Interativo com Localização do Grupo em Tempo Real + Concierge IA Local */}
        <TourMapAndConcierge
          tripId={selectedTripId}
          tripTitle={activeTrip?.title || ''}
          currentUserProfile={currentUserProfile}
          stage={activeStage}
          walkingStops={activeWalkingStops}
          focusedStop={focusedStop}
          onSelectStopFromMap={(st) => setFocusedStop(st)}
        />

        {/* Roteiro Pedestre & Cultural do Dia */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold uppercase tracking-wider m-0" style={{ color: 'var(--gold)' }}>
              🏛️ Roteiro Pedestre ({activeWalkingStops.length} paragens)
            </h2>
            {activeStage && (
              <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
                Dia {activeStage.day_number}
              </span>
            )}
          </div>

          {activeWalkingStops.length === 0 ? (
            <div className="df-card p-5 text-center text-xs" style={{ color: 'var(--muted)' }}>
              Ainda não existem pontos turísticos pedestres definidos para este dia no Studio, mas podes usar o mapa de grupo e o <b>Concierge IA</b> acima para explorar a zona.
            </div>
          ) : (
            activeWalkingStops.map((stop, idx) => {
              const isSelected = focusedStop?.id === stop.id;
              const isSpeaking = speakingStopId === stop.id;
              return (
                <div
                  key={stop.id}
                  className="df-card p-3.5 space-y-2 transition"
                  style={isSelected ? { borderColor: '#f3dfae' } : {}}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setFocusedStop(stop)}
                      className="text-left min-w-0 flex-1"
                    >
                      <div className="text-[11px] font-extrabold text-amber-300">
                        Paragem #{idx + 1}
                        {stop.visit_duration_minutes ? ` · ~${stop.visit_duration_minutes} min` : ''}
                      </div>
                      <h3 className="text-sm font-extrabold text-white m-0 mt-0.5">
                        {stop.name}
                      </h3>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setFocusedStop(stop)}
                        className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-sky-800/80 text-white"
                        title="Centrar no mapa"
                      >
                        📍
                      </button>
                      {(stop.historical_notes || stop.description) && (
                        <button
                          type="button"
                          onClick={() => handleSpeakStopNotes(stop)}
                          className="px-2.5 py-1.5 rounded-xl text-xs font-bold"
                          style={
                            isSpeaking
                              ? { background: '#059669', color: '#fff' }
                              : { background: 'var(--surface-2)', color: '#f3dfae' }
                          }
                          title="Ouvir guia áudio"
                        >
                          {isSpeaking ? '⏹️' : '🔊 Guia'}
                        </button>
                      )}
                    </div>
                  </div>

                  {(stop.historical_notes || stop.description) && (
                    <p className="text-xs leading-relaxed m-0 text-slate-300">
                      {stop.historical_notes || stop.description}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
