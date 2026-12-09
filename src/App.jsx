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
  saveParkedMotoPin,
  loadParkedMotoPin,
  loadVisitedSteps,
  toggleVisitedStep,
} from './utils/offlineStore';
import TodayCopilotTab from './components/TodayCopilotTab';
import WalkItineraryTab from './components/WalkItineraryTab';
import CulturalGuideTab from './components/CulturalGuideTab';
import VaultAndStaysTab from './components/VaultAndStaysTab';
import GroupAndSosTab from './components/GroupAndSosTab';
import WalkingMapModal from './components/WalkingMapModal';
import LocalAiConciergeModal from './components/LocalAiConciergeModal';

const APP_VERSION = '1.2.2';

applyMagicLinkIfPresent();

function MotoAtlasTourLogo({ size = 34 }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className="block">
      <defs>
        <linearGradient id="tourBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#11253c" />
          <stop offset="100%" stopColor="#1e4466" />
        </linearGradient>
        <linearGradient id="tourGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f3dfae" />
          <stop offset="100%" stopColor="#b8934f" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#tourBg)" />
      <circle cx="32" cy="30" r="15" fill="none" stroke="url(#tourGold)" strokeWidth="2.5" />
      <path d="M32 13 L35 27 L49 30 L35 33 L32 47 L29 33 L15 30 L29 27 Z" fill="url(#tourGold)" />
      <circle cx="32" cy="30" r="3.2" fill="#11253c" />
    </svg>
  );
}

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('ma_tour_theme') || 'dark');
  const [config, setConfig] = useState(() => getSupabaseConfig());
  const [setupUrl, setSetupUrl] = useState(config.url || '');
  const [setupKey, setSetupKey] = useState(config.key || '');
  const [showSetupModal, setShowSetupModal] = useState(false);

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
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const [trips, setTrips] = useState(() => loadCachedTripsList());
  const [selectedTripId, setSelectedTripId] = useState(
    () => localStorage.getItem('ma_tour_selected_trip') || ''
  );
  const [selectedStageIndex, setSelectedStageIndex] = useState(0);

  // Dados sincronizados da viagem ativa
  const [stages, setStages] = useState([]);
  const [waypointsByStage, setWaypointsByStage] = useState({});
  const [pois, setPois] = useState([]);
  const [docs, setDocs] = useState([]);
  const [stays, setStays] = useState([]);
  const [travelers, setTravelers] = useState([]);

  // Estado local do telemóvel (pino da mota estacionada + visitas concluídas)
  const [parkedMoto, setParkedMoto] = useState(null);
  const [visitedSteps, setVisitedSteps] = useState({});

  // GPS atual do telemóvel
  const [userPos, setUserPos] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('idle');

  // Navegação por separadores inferiores
  const [activeTab, setActiveTab] = useState('hoje'); // 'hoje' | 'roteiro' | 'guia' | 'cofre' | 'comitiva'
  const [selectedPoiModal, setSelectedPoiModal] = useState(null);
  const [isWalkMapOpen, setIsWalkMapOpen] = useState(false);
  const [aiConciergeOpen, setAiConciergeOpen] = useState(false);
  const [aiConciergeCategory, setAiConciergeCategory] = useState('all');
  const [pinnedAiPlace, setPinnedAiPlace] = useState(null);

  // Grupo em Tempo Real (Supabase Realtime Presence)
  const [shareGroupPos, setShareGroupPos] = useState(true);
  const [liveGroupMembers, setLiveGroupMembers] = useState([]);
  const groupChannelRef = React.useRef(null);
  const lastGroupBroadcastRef = React.useRef(0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('ma_tour_theme', theme);
  }, [theme]);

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

  // Carrega lista de viagens (online com fallback offline)
  useEffect(() => {
    if (!session || !supabase) return;
    loadTripsForUser();
  }, [session, isOnline]);

  // Carrega o pacote completo da viagem selecionada (primeiro da cache offline para abrir instantaneamente, depois sincroniza online)
  useEffect(() => {
    if (!selectedTripId) return;
    localStorage.setItem('ma_tour_selected_trip', selectedTripId);
    setSelectedStageIndex(0);
    setParkedMoto(loadParkedMotoPin(selectedTripId));
    setVisitedSteps(loadVisitedSteps(selectedTripId));

    const cachedBundle = loadTripBundleOffline(selectedTripId);
    if (cachedBundle) {
      applyTripBundle(cachedBundle);
    }

    if (session && supabase && isOnline) {
      syncTripBundleFromSupabase(selectedTripId);
    }
  }, [selectedTripId, session, isOnline]);

  // Normaliza registo da base de dados (trip_parked_vehicles) para o formato do Tour
  function mapDbParkedRowToPin(row) {
    if (!row || typeof row.latitude !== 'number' || typeof row.longitude !== 'number') return null;
    return {
      label: row.label || 'Mota Estacionada',
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      accuracy: row.accuracy || null,
      note: row.note || '',
      photo: row.photo_data || '',
      savedAt: row.updated_at || new Date().toISOString(),
      updatedBy: row.updated_by || '',
      sourceApp: row.source_app || 'road',
      stageId: row.stage_id || null,
      isPlanned: false,
    };
  }

  async function fetchParkedMotoFromSupabase(tripId) {
    if (!supabase || !tripId) return;
    try {
      const { data, error } = await supabase
        .from('trip_parked_vehicles')
        .select('*')
        .eq('trip_id', tripId)
        .maybeSingle();

      if (error) return;
      if (data) {
        const mapped = mapDbParkedRowToPin(data);
        if (mapped) {
          saveParkedMotoPin(tripId, mapped);
          setParkedMoto(mapped);
        }
      }
    } catch {
      // fallback silencioso para cache local
    }
  }

  async function handlePersistParkedMoto(pin) {
    if (!selectedTripId) return;

    if (!pin) {
      saveParkedMotoPin(selectedTripId, null);
      setParkedMoto(null);
      if (supabase && session && isOnline) {
        try {
          await supabase.from('trip_parked_vehicles').delete().eq('trip_id', selectedTripId);
        } catch {}
      }
      return;
    }

    const userEmailLower = (session?.user?.email || '').toLowerCase().trim();
    const meTrav = travelers.find((t) => (t.email || '').toLowerCase().trim() === userEmailLower);
    const authorName =
      meTrav?.nickname ||
      meTrav?.full_name ||
      (session?.user?.email ? session.user.email.split('@')[0] : 'Comitiva');

    const enrichedPin = {
      ...pin,
      updatedBy: authorName,
      sourceApp: 'tour',
      savedAt: pin.savedAt || new Date().toISOString(),
    };

    saveParkedMotoPin(selectedTripId, enrichedPin);
    setParkedMoto(enrichedPin);

    if (supabase && session && isOnline) {
      try {
        await supabase.from('trip_parked_vehicles').upsert(
          {
            trip_id: selectedTripId,
            stage_id: activeStage?.id || null,
            latitude: enrichedPin.latitude,
            longitude: enrichedPin.longitude,
            accuracy: enrichedPin.accuracy || null,
            label: enrichedPin.label || 'Mota Estacionada',
            note: enrichedPin.note || '',
            photo_data: enrichedPin.photo || '',
            updated_by: authorName,
            source_app: 'tour',
            updated_at: enrichedPin.savedAt,
          },
          { onConflict: 'trip_id' }
        );
      } catch (err) {
        console.warn('Falha ao sincronizar mota estacionada com Supabase (guardado offline):', err);
      }
    }
  }

  // Subscrição em tempo real às alterações da mota estacionada (vinda do Road ou de outro membro no Tour)
  useEffect(() => {
    if (!supabase || !session || !selectedTripId) return;

    fetchParkedMotoFromSupabase(selectedTripId);

    const parkedChannel = supabase
      .channel(`trip-parked-moto-${selectedTripId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'trip_parked_vehicles',
          filter: `trip_id=eq.${selectedTripId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            saveParkedMotoPin(selectedTripId, null);
            setParkedMoto(null);
          } else if (payload.new) {
            const mapped = mapDbParkedRowToPin(payload.new);
            if (mapped) {
              saveParkedMotoPin(selectedTripId, mapped);
              setParkedMoto(mapped);
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(parkedChannel);
    };
  }, [supabase, session, selectedTripId]);

  function applyTripBundle(bundle) {
    setStages(bundle.stages || []);
    setWaypointsByStage(bundle.waypointsByStage || {});
    setPois(bundle.pois || []);
    setDocs(bundle.docs || []);
    setStays(bundle.stays || []);
    setTravelers(bundle.travelers || []);
    setLastSyncedAt(bundle.syncedAt || null);
  }

  async function loadTripsForUser() {
    const cached = loadCachedTripsList();
    if (cached.length > 0 && trips.length === 0) {
      setTrips(cached);
    }
    if (!isOnline || !supabase) return;

    try {
      const userEmail = (session?.user?.email || '').toLowerCase().trim();
      const userId = session?.user?.id;

      // 1. Viagens criadas pelo próprio utilizador
      const { data: ownedTrips } = await supabase
        .from('trips')
        .select('*')
        .eq('user_id', userId)
        .order('start_date', { ascending: true });

      // 2. Viagens onde o utilizador foi convidado na comitiva com tour_access = true
      let invitedTripIds = [];
      if (userEmail) {
        const { data: travelerRows } = await supabase
          .from('trip_travelers')
          .select('trip_id, tour_access')
          .ilike('email', userEmail)
          .eq('tour_access', true);
        invitedTripIds = (travelerRows || []).map((r) => r.trip_id).filter(Boolean);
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

      const mergedMap = new Map();
      [...(ownedTrips || []), ...invitedTrips].forEach((t) => mergedMap.set(t.id, t));
      const finalTrips = Array.from(mergedMap.values());

      setTrips(finalTrips);
      saveCachedTripsList(finalTrips);

      if (finalTrips.length > 0 && (!selectedTripId || !finalTrips.some((t) => t.id === selectedTripId))) {
        setSelectedTripId(finalTrips[0].id);
      }
    } catch (e) {
      console.warn('Falha ao atualizar lista de viagens (a usar cache offline):', e);
    }
  }

  async function syncTripBundleFromSupabase(tripId) {
    if (!supabase || !tripId) return;
    setSyncing(true);
    try {
      const [stagesRes, poisRes, docsRes, staysRes, travRes] = await Promise.all([
        supabase.from('stages').select('*').eq('trip_id', tripId).order('day_number', { ascending: true }),
        supabase.from('pois').select('*').eq('trip_id', tripId).order('created_at', { ascending: true }),
        supabase.from('vault_documents').select('*').eq('trip_id', tripId).order('created_at', { ascending: false }),
        supabase.from('accommodations').select('*').eq('trip_id', tripId).order('check_in_date', { ascending: true }),
        supabase.from('trip_travelers').select('*').eq('trip_id', tripId).order('created_at', { ascending: true }),
      ]);

      const loadedStages = stagesRes.data || [];
      const stageIds = loadedStages.map((s) => s.id);
      const wpMap = {};

      if (stageIds.length > 0) {
        const { data: wpsData } = await supabase
          .from('route_waypoints')
          .select('*')
          .in('stage_id', stageIds)
          .order('km_from_start', { ascending: true });

        (wpsData || []).forEach((w) => {
          if (!wpMap[w.stage_id]) wpMap[w.stage_id] = [];
          wpMap[w.stage_id].push(w);
        });
      }

      const bundle = {
        stages: loadedStages,
        waypointsByStage: wpMap,
        pois: poisRes.data || [],
        docs: docsRes.data || [],
        stays: staysRes.data || [],
        travelers: travRes.data || [],
        syncedAt: new Date().toISOString(),
      };

      saveTripBundleOffline(tripId, bundle);
      applyTripBundle(bundle);
    } catch (err) {
      console.warn('Erro na sincronização offline:', err);
    } finally {
      setSyncing(false);
    }
  }

  function requestUserGps() {
    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      return;
    }
    setGpsStatus('loading');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPos({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGpsStatus('ready');
      },
      () => {
        setGpsStatus('error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  useEffect(() => {
    if (session && selectedTripId) {
      requestUserGps();
    }
  }, [session, selectedTripId]);


  // Atualiza posição GPS continuamente para o Radar da Mota e partilha com o Grupo
  useEffect(() => {
    if (!session || !selectedTripId || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setUserPos({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGpsStatus('ready');
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [session, selectedTripId]);

  // Canal Supabase Realtime Presence para visualizar todos os participantes da viagem no mapa
  useEffect(() => {
    if (!supabase || !session || !selectedTripId) {
      setLiveGroupMembers([]);
      return;
    }

    const userEmailLower = (session.user?.email || '').toLowerCase().trim();
    const meTrav = travelers.find((t) => (t.email || '').toLowerCase().trim() === userEmailLower);
    const myKey = session.user?.id || userEmailLower || 'walker';
    const myName =
      meTrav?.nickname ||
      meTrav?.full_name ||
      (session.user?.email ? session.user.email.split('@')[0] : 'Viajante');

    const channel = supabase.channel(`motoatlas-tour-grupo-${selectedTripId}`, {
      config: { presence: { key: myKey } },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const others = [];
        Object.entries(state).forEach(([pKey, metas]) => {
          if (pKey === myKey) return;
          const latest = Array.isArray(metas) && metas.length > 0 ? metas[metas.length - 1] : null;
          if (
            latest &&
            latest.sharing !== false &&
            typeof latest.lat === 'number' &&
            typeof latest.lon === 'number'
          ) {
            others.push({
              key: pKey,
              email: latest.email || '',
              displayName: latest.displayName || 'Companheiro',
              lat: latest.lat,
              lon: latest.lon,
              updatedAt: latest.updatedAt || new Date().toISOString(),
            });
          }
        });
        setLiveGroupMembers(others);
      })
      .subscribe();

    groupChannelRef.current = { channel, myName, myEmail: session.user?.email || '' };

    return () => {
      channel.untrack().catch(() => {});
      supabase.removeChannel(channel);
      groupChannelRef.current = null;
    };
  }, [supabase, session, selectedTripId, travelers]);

  // Publica posição atual no canal do grupo a cada ~8 segundos
  useEffect(() => {
    const entry = groupChannelRef.current;
    if (!entry?.channel) return;
    if (!shareGroupPos) {
      entry.channel.untrack().catch(() => {});
      return;
    }
    if (!userPos || typeof userPos.lat !== 'number') return;

    const now = Date.now();
    if (now - lastGroupBroadcastRef.current < 7500) return;
    lastGroupBroadcastRef.current = now;

    entry.channel
      .track({
        sharing: true,
        email: entry.myEmail,
        displayName: entry.myName,
        lat: userPos.lat,
        lon: userPos.lon,
        updatedAt: new Date().toISOString(),
      })
      .catch(() => {});
  }, [userPos?.lat, userPos?.lon, shareGroupPos]);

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
    setShowSetupModal(false);
  }

  // Ecrã 1: Configuração inicial do Supabase (caso não tenha vindo por Link Mágico nem .env)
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

          <p className="text-xs leading-relaxed m-0" style={{ color: 'var(--muted)' }}>
            Podes abrir o <b>Link Mágico</b> gerado no separador <i>Comitiva &amp; Convites</i> do MotoAtlas Studio, ou colar abaixo o URL e a Chave Anon do projeto Supabase.
          </p>

          <input
            required
            placeholder="https://xxxxx.supabase.co"
            value={setupUrl}
            onChange={(e) => setSetupUrl(e.target.value)}
            className="df-input w-full px-3.5 py-2.5 text-sm"
          />
          <input
            required
            placeholder="Supabase Anon Public Key"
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

  // Ecrã 2: Login do Viajante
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
              style={{ background: 'rgba(229,115,115,0.15)', color: 'var(--red)' }}
            >
              {authError}
            </div>
          )}

          <input
            type="email"
            required
            placeholder="O teu e-mail da comitiva"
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

  const activeTrip = trips.find((t) => t.id === selectedTripId) || trips[0] || null;
  const activeStage = stages[selectedStageIndex] || stages[0] || null;
  const integralRoadbookDoc = docs.find((d) => d.doc_type === 'roadbook_pdf') || null;

  async function handleOpenIntegralRoadbook(doc) {
    if (!doc?.storage_path || !supabase) return;
    try {
      const { data, error } = await supabase.storage
        .from('mototour-vault')
        .createSignedUrl(doc.storage_path, 3600);
      if (error) throw error;
      if (data?.signedUrl) {
        window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      alert('Não foi possível abrir o Roadbook PDF: ' + err.message);
    }
  }

  // Prepara marcadores para o Mapa Pedestre Interativo do dia selecionado
  const mapMarkersForStage = [];
  if (activeStage) {
    const wps = waypointsByStage[activeStage.id] || [];
    wps.forEach((wp) => {
      if (typeof wp.latitude === 'number' && typeof wp.longitude === 'number') {
        mapMarkersForStage.push({
          name: wp.name,
          subtitle: wp.arrival_time ? `Paragem às ${wp.arrival_time}` : '',
          latitude: wp.latitude,
          longitude: wp.longitude,
          color: wp.waypoint_type === 'moto_parking' ? '#059669' : '#1E466E',
        });
      }
      const subs = Array.isArray(wp.sub_itinerary) ? wp.sub_itinerary : [];
      subs.forEach((st, idx) => {
        if (typeof st.latitude === 'number' && typeof st.longitude === 'number') {
          mapMarkersForStage.push({
            name: st.title,
            subtitle: st.time ? `${st.time}${st.end_time ? ` – ${st.end_time}` : ''}` : '',
            latitude: st.latitude,
            longitude: st.longitude,
            badge: idx + 1,
            color: '#7c3aed',
          });
        }
      });
    });
  }

  return (
    <div className="min-h-screen flex flex-col pb-24">
      {/* Cabeçalho Mobile Compacto (coerente com MotoAtlas Studio) */}
      <header className="df2-header safe-top px-4 pb-3.5 sticky top-0 z-30">
        <div className="max-w-2xl mx-auto space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="df2-brandmark shrink-0">
                <MotoAtlasTourLogo size={32} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-extrabold text-sm tracking-tight text-white">MotoAtlas Tour</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    style={
                      isOnline
                        ? { background: 'rgba(102,187,154,0.2)', color: '#86efac' }
                        : { background: 'rgba(230,162,60,0.25)', color: '#fde68a' }
                    }
                  >
                    {isOnline ? '● Online' : '● Offline'}
                  </span>
                </div>
                <div className="text-[11px] truncate text-slate-300">
                  {lastSyncedAt
                    ? `Sincronizado às ${new Date(lastSyncedAt).toLocaleTimeString('pt-PT', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : 'Copiloto Pedestre'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={!isOnline || syncing || !selectedTripId}
                onClick={() => syncTripBundleFromSupabase(selectedTripId)}
                className="df2-header-btn px-2.5 py-1.5 rounded-xl text-xs font-bold disabled:opacity-45"
                title="Sincronizar dados offline agora"
              >
                {syncing ? '⏳' : '🔄'}
              </button>
              <button
                type="button"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="df2-header-btn px-2.5 py-1.5 rounded-xl text-xs font-bold"
                title="Alternar tema claro/escuro"
              >
                {theme === 'dark' ? '☀️' : '🌙'}
              </button>
              <button
                type="button"
                onClick={() => supabase?.auth.signOut()}
                className="df2-header-btn px-2.5 py-1.5 rounded-xl text-xs font-bold"
                title="Terminar sessão"
              >
                Sair
              </button>
            </div>
          </div>

          {/* Seletor de Viagem */}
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
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1 px-3.5 pt-4 max-w-2xl mx-auto w-full">
        {!activeTrip ? (
          <div className="df-card p-6 text-center space-y-2">
            <div className="text-2xl">🏍️</div>
            <h2 className="text-base font-bold m-0">Nenhuma viagem atribuída</h2>
            <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
              Pede ao organizador da viagem para adicionar o teu e-mail (<b>{session.user.email}</b>) no separador <i>Comitiva &amp; Convites</i> do MotoAtlas Studio com acesso ao <b>Tour</b> ativo.
            </p>
          </div>
        ) : activeTab === 'hoje' ? (
          <TodayCopilotTab
            trip={activeTrip}
            stages={stages}
            selectedStageIndex={selectedStageIndex}
            onSelectStageIndex={setSelectedStageIndex}
            waypointsByStage={waypointsByStage}
            pois={pois}
            stays={stays}
            userPos={userPos}
            gpsStatus={gpsStatus}
            onRequestGps={requestUserGps}
            parkedMoto={parkedMoto}
            onSaveParkedMoto={handlePersistParkedMoto}
            visitedSteps={visitedSteps}
            onToggleStep={(key) => setVisitedSteps(toggleVisitedStep(selectedTripId, key))}
            onOpenWalkMap={() => setIsWalkMapOpen(true)}
            onOpenPoiDetail={(poi) => {
              setSelectedPoiModal(poi);
              setActiveTab('guia');
            }}
            onSwitchTab={setActiveTab}
            groupMembersCount={liveGroupMembers.length}
            onOpenAiConcierge={(cat) => {
              setAiConciergeCategory(cat || 'all');
              setAiConciergeOpen(true);
            }}
            integralRoadbookDoc={integralRoadbookDoc}
            onOpenIntegralRoadbook={handleOpenIntegralRoadbook}
          />
        ) : activeTab === 'roteiro' ? (
          <WalkItineraryTab
            stages={stages}
            selectedStageIndex={selectedStageIndex}
            onSelectStageIndex={setSelectedStageIndex}
            waypointsByStage={waypointsByStage}
            pois={pois}
            userPos={userPos}
            visitedSteps={visitedSteps}
            onToggleStep={(key) => setVisitedSteps(toggleVisitedStep(selectedTripId, key))}
            onOpenWalkMap={() => setIsWalkMapOpen(true)}
            onOpenPoiDetail={(poi) => {
              setSelectedPoiModal(poi);
              setActiveTab('guia');
            }}
          />
        ) : activeTab === 'guia' ? (
          <CulturalGuideTab
            pois={pois}
            userPos={userPos}
            selectedPoi={selectedPoiModal}
            onSelectPoi={setSelectedPoiModal}
            onOpenAiConcierge={(cat) => {
              setAiConciergeCategory(cat || 'all');
              setAiConciergeOpen(true);
            }}
            integralRoadbookDoc={integralRoadbookDoc}
            onOpenIntegralRoadbook={handleOpenIntegralRoadbook}
          />
        ) : activeTab === 'cofre' ? (
          <VaultAndStaysTab docs={docs} stays={stays} />
        ) : (
          <GroupAndSosTab
            travelers={travelers}
            liveGroupMembers={liveGroupMembers}
            userPos={userPos}
            onOpenGroupMap={() => setIsWalkMapOpen(true)}
          />
        )}
      </main>

      {/* Barra de Navegação Inferior Fixa (One-Thumb Bottom Tab Bar) */}
      <nav className="tour-bottom-nav safe-bottom fixed bottom-0 left-0 right-0 z-30 pt-2 px-2">
        <div className="max-w-2xl mx-auto grid grid-cols-5 gap-1">
          {[
            { id: 'hoje', icon: '🧭', label: 'Hoje' },
            { id: 'roteiro', icon: '🚶', label: 'Roteiro' },
            { id: 'guia', icon: '🏛️', label: 'Guia IA' },
            { id: 'cofre', icon: '🎟️', label: 'Cofre' },
            { id: 'comitiva', icon: '👥', label: 'Comitiva' },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className="flex flex-col items-center justify-center py-1.5 rounded-xl transition"
                style={
                  isActive
                    ? {
                        background: 'rgba(91, 155, 213, 0.16)',
                        color: 'var(--accent-bright)',
                      }
                    : {
                        color: 'var(--muted)',
                      }
                }
              >
                <span className="text-lg leading-none">{tab.icon}</span>
                <span className="text-[10.5px] font-bold mt-1">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal do Mapa Pedestre Interativo */}
      <WalkingMapModal
        isOpen={isWalkMapOpen}
        onClose={() => setIsWalkMapOpen(false)}
        title={activeStage ? `Dia ${activeStage.day_number} — ${activeStage.title}` : 'Mapa Pedestre'}
        userPos={userPos}
        parkedMoto={parkedMoto}
        markers={mapMarkersForStage}
        groupMembers={liveGroupMembers}
        shareLocation={shareGroupPos}
        onToggleShareLocation={() => setShareGroupPos((v) => !v)}
        pinnedAiPlace={pinnedAiPlace}
        onClearPinnedAiPlace={() => setPinnedAiPlace(null)}
      />

      <LocalAiConciergeModal
        isOpen={aiConciergeOpen}
        onClose={() => setAiConciergeOpen(false)}
        userPos={userPos}
        fallbackCoord={
          mapMarkersForStage[0]
            ? { lat: mapMarkersForStage[0].latitude, lon: mapMarkersForStage[0].longitude }
            : null
        }
        cityContext={activeStage?.destination_name || activeStage?.title || activeTrip?.title || ''}
        initialCategory={aiConciergeCategory}
        onPinOnWalkMap={(place) => {
          setPinnedAiPlace(place);
          setIsWalkMapOpen(true);
        }}
      />
    </div>
  );
}
