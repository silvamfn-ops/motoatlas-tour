import React, { useState } from 'react';
import {
  haversineMeters,
  formatWalkingDistance,
  estimateWalkingMinutes,
  computeBearingDegrees,
  bearingToCardinalPt,
  buildPedestrianNavUrl,
  buildAddressNavUrl,
} from '../utils/geoUtils';

export default function TodayCopilotTab({
  trip,
  stages = [],
  selectedStageIndex = 0,
  onSelectStageIndex,
  waypointsByStage = {},
  pois = [],
  stays = [],
  userPos = null,
  gpsStatus = 'idle',
  onRequestGps,
  parkedMoto = null,
  onSaveParkedMoto,
  visitedSteps = {},
  onToggleStep,
  onOpenWalkMap,
  onOpenPoiDetail,
  onSwitchTab,
  groupMembersCount = 0,
  onOpenAiConcierge,
  integralRoadbookDoc = null,
  onOpenIntegralRoadbook,
}) {
  const [showPinEditor, setShowPinEditor] = useState(false);
  const [pinNoteInput, setPinNoteInput] = useState(parkedMoto?.note || '');
  const [pinPhotoDataUrl, setPinPhotoDataUrl] = useState(parkedMoto?.photo || '');
  const [savingPin, setSavingPin] = useState(false);

  const currentStage = stages[selectedStageIndex] || stages[0] || null;
  const stageWaypoints = currentStage ? waypointsByStage[currentStage.id] || [] : [];

  // Identifica o estacionamento de mota planeado nesta etapa (se não houver pino manual ativo)
  const plannedParkingWp =
    stageWaypoints.find((w) => w.waypoint_type === 'moto_parking') ||
    stageWaypoints.find((w) => w.waypoint_type === 'hotel') ||
    null;

  const activeMotoTarget = parkedMoto
    ? parkedMoto
    : plannedParkingWp
    ? {
        label: plannedParkingWp.name,
        latitude: Number(plannedParkingWp.latitude),
        longitude: Number(plannedParkingWp.longitude),
        note: plannedParkingWp.notes || 'Estacionamento planeado no MotoAtlas Studio',
        isPlanned: true,
      }
    : null;

  const distToMotoMeters =
    userPos && activeMotoTarget && typeof activeMotoTarget.latitude === 'number'
      ? haversineMeters(
          userPos.lat,
          userPos.lon,
          activeMotoTarget.latitude,
          activeMotoTarget.longitude
        )
      : null;

  const bearingToMoto =
    userPos && activeMotoTarget && typeof activeMotoTarget.latitude === 'number'
      ? computeBearingDegrees(
          userPos.lat,
          userPos.lon,
          activeMotoTarget.latitude,
          activeMotoTarget.longitude
        )
      : null;

  // Recolhe todos os passos a pé da etapa selecionada
  const walkStepsFlat = [];
  stageWaypoints.forEach((wp) => {
    const subs = Array.isArray(wp.sub_itinerary) ? wp.sub_itinerary : [];
    subs.forEach((st, idx) => {
      const stepKey = `${wp.id}::${st.id || idx}`;
      walkStepsFlat.push({
        ...st,
        stepKey,
        parentWpName: wp.name,
        parentLat: wp.latitude,
        parentLon: wp.longitude,
        visited: Boolean(visitedSteps[stepKey]),
      });
    });
  });

  const nextPendingStep = walkStepsFlat.find((s) => !s.visited) || walkStepsFlat[0] || null;
  const completedCount = walkStepsFlat.filter((s) => s.visited).length;

  // Hotel da noite (correspondente à data da etapa ou último alojamento)
  const tonightStay =
    (currentStage?.stage_date &&
      stays.find(
        (s) =>
          s.check_in_date &&
          s.check_out_date &&
          currentStage.stage_date >= s.check_in_date &&
          currentStage.stage_date < s.check_out_date
      )) ||
    (currentStage?.stage_date && stays.find((s) => s.check_in_date === currentStage.stage_date)) ||
    stays[selectedStageIndex] ||
    stays[0] ||
    null;

  function handleCaptureCurrentGpsPin() {
    setSavingPin(true);
    if (!navigator.geolocation) {
      alert('O teu dispositivo não suporta geolocalização GPS.');
      setSavingPin(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const newPin = {
          label: currentStage ? `Mota — Dia ${currentStage.day_number} (${currentStage.destination_name || currentStage.title})` : 'Mota Estacionada',
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          note: pinNoteInput.trim(),
          photo: pinPhotoDataUrl || '',
          savedAt: new Date().toISOString(),
          isPlanned: false,
        };
        onSaveParkedMoto(newPin);
        setSavingPin(false);
        setShowPinEditor(false);
      },
      (err) => {
        setSavingPin(false);
        alert('Não foi possível obter o GPS atual: ' + err.message);
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }

  function handlePinPhotoCapture(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 800;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setPinPhotoDataUrl(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  return (
    <div className="space-y-4">
      {/* Seletor rápido de Dia / Etapa */}
      {stages.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {stages.map((st, idx) => {
            const active = idx === selectedStageIndex;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectStageIndex(idx)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition shrink-0"
                style={
                  active
                    ? {
                        background: 'linear-gradient(135deg, #1E466E, #2B5B84)',
                        color: '#ffffff',
                        boxShadow: 'var(--shadow-sm)',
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
      )}

      {/* Barra Rápida: Grupo em Tempo Real no Mapa & Concierge IA Local */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onOpenWalkMap}
          className="df-card p-3 text-left flex items-center justify-between gap-2 active:scale-[0.99] transition"
        >
          <div className="min-w-0">
            <div className="text-[10.5px] font-extrabold uppercase" style={{ color: 'var(--good)' }}>
              👥 Grupo no Mapa
            </div>
            <div className="text-xs font-bold truncate mt-0.5">
              {groupMembersCount > 0 ? `${groupMembersCount + 1} ativos agora` : 'Ver posição GPS'}
            </div>
          </div>
          <span className="text-base shrink-0">🗺️</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenAiConcierge && onOpenAiConcierge('food')}
          className="df-card p-3 text-left flex items-center justify-between gap-2 active:scale-[0.99] transition"
        >
          <div className="min-w-0">
            <div className="text-[10.5px] font-extrabold uppercase" style={{ color: 'var(--gold)' }}>
              🤖 Guia IA Zona
            </div>
            <div className="text-xs font-bold truncate mt-0.5">
              Comer &amp; Visitar
            </div>
          </div>
          <span className="text-base shrink-0">🍽️</span>
        </button>
      </div>

      {/* Cartão Principal: Radar da Mota Estacionada */}
      <div className="df-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--good)' }}>
              🏍️ Radar da Mota Estacionada
            </div>
            <h2 className="text-base font-bold m-0 mt-0.5">
              {activeMotoTarget ? activeMotoTarget.label : 'Nenhum estacionamento marcado'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setPinNoteInput(parkedMoto?.note || '');
              setPinPhotoDataUrl(parkedMoto?.photo || '');
              setShowPinEditor(!showPinEditor);
            }}
            className="df-input px-3 py-1.5 rounded-xl text-xs font-bold shrink-0"
          >
            {parkedMoto ? '📍 Atualizar GPS' : '📍 Marcar Aqui'}
          </button>
        </div>

        {activeMotoTarget && (
          <div
            className="rounded-xl p-3 flex items-center justify-between gap-3"
            style={{ background: 'var(--surface-2)', border: '1px solid var(--line)' }}
          >
            <div className="space-y-0.5 min-w-0">
              {distToMotoMeters !== null ? (
                <>
                  <div className="text-lg font-extrabold" style={{ color: 'var(--accent-bright)' }}>
                    {formatWalkingDistance(distToMotoMeters)}{' '}
                    <span className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
                      (~{estimateWalkingMinutes(distToMotoMeters)} min a pé · rumo {bearingToCardinalPt(bearingToMoto)} {bearingToMoto}°)
                    </span>
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                    {activeMotoTarget.isPlanned
                      ? '📌 Local planeado no roteiro (toca em "Marcar Aqui" ao estacionar)'
                      : `✅ ${
                          activeMotoTarget.sourceApp === 'road'
                            ? 'Partilhado pelo MotoAtlas Road'
                            : 'Marcado no Tour'
                        }${activeMotoTarget.updatedBy ? ` (${activeMotoTarget.updatedBy})` : ''} às ${new Date(
                          activeMotoTarget.savedAt
                        ).toLocaleTimeString('pt-PT', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xs font-semibold">
                    GPS: {activeMotoTarget.latitude.toFixed(5)}, {activeMotoTarget.longitude.toFixed(5)}
                  </div>
                  <button
                    type="button"
                    onClick={onRequestGps}
                    className="text-xs font-bold underline"
                    style={{ color: 'var(--accent-bright)' }}
                  >
                    {gpsStatus === 'loading' ? '⏳ A localizar telemóvel...' : '📡 Ativar GPS para ver distância a pé'}
                  </button>
                </>
              )}
              {activeMotoTarget.note && (
                <div className="text-xs pt-1" style={{ color: 'var(--text)' }}>
                  📝 {activeMotoTarget.note}
                </div>
              )}
            </div>

            <a
              href={buildPedestrianNavUrl(
                activeMotoTarget.latitude,
                activeMotoTarget.longitude,
                activeMotoTarget.label
              )}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-white text-center shrink-0 shadow"
              style={{ background: '#059669' }}
            >
              🧭 Levar-me
              <br />à Mota
            </a>
          </div>
        )}

        {parkedMoto?.photo && (
          <img
            src={parkedMoto.photo}
            alt="Local onde a mota ficou estacionada"
            className="w-full max-h-44 object-cover rounded-xl border"
            style={{ borderColor: 'var(--line)' }}
          />
        )}

        {showPinEditor && (
          <div
            className="rounded-xl p-3.5 space-y-2.5"
            style={{ background: 'var(--surface-2)', border: '1px solid var(--line-strong)' }}
          >
            <div className="text-xs font-bold">📌 Guardar posição exata onde estacionaste agora:</div>
            <input
              placeholder="Nota rápida (ex.: Parque subterrâneo Piso -1, Lugar 42, frente à muralha)"
              value={pinNoteInput}
              onChange={(e) => setPinNoteInput(e.target.value)}
              className="df-input w-full px-3 py-2 text-xs"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="df-input px-3 py-2 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                <span>📷 Foto do lugar</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePinPhotoCapture}
                  className="hidden"
                />
              </label>

              <div className="flex items-center gap-2">
                {parkedMoto && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveParkedMoto(null);
                      setShowPinEditor(false);
                    }}
                    className="df-input px-2.5 py-2 text-xs font-semibold"
                    style={{ color: 'var(--red)' }}
                  >
                    Limpar
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingPin}
                  onClick={handleCaptureCurrentGpsPin}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white"
                  style={{ background: '#059669' }}
                >
                  {savingPin ? '⏳ A gravar GPS...' : '💾 Guardar Posição GPS'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Cartão: Próximo Passo a Pé & Progresso do Dia */}
      {currentStage && (
        <div className="df-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                🚶 Programa Pedestre · Dia {currentStage.day_number}
              </div>
              <h3 className="text-base font-bold m-0 mt-0.5">{currentStage.title}</h3>
            </div>
            <button
              type="button"
              onClick={onOpenWalkMap}
              className="df-input px-3 py-1.5 rounded-xl text-xs font-bold shrink-0"
            >
              🗺️ Mapa
            </button>
          </div>

          {walkStepsFlat.length > 0 ? (
            <>
              <div className="flex items-center justify-between text-xs" style={{ color: 'var(--muted)' }}>
                <span>
                  Progresso das visitas: <b>{completedCount}</b> de <b>{walkStepsFlat.length}</b> concluídas
                </span>
                <button
                  type="button"
                  onClick={() => onSwitchTab('roteiro')}
                  className="font-bold underline"
                  style={{ color: 'var(--accent-bright)' }}
                >
                  Ver tudo →
                </button>
              </div>

              {nextPendingStep && (
                <div
                  className="rounded-xl p-3.5 space-y-2"
                  style={{ background: 'var(--surface-2)', border: '1px solid var(--line)' }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-bold" style={{ color: 'var(--good)' }}>
                      🕒 {nextPendingStep.time || '--:--'}
                      {nextPendingStep.end_time ? ` – ${nextPendingStep.end_time}` : ''}
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
                      {nextPendingStep.visited ? '✅ Concluído' : '⏭️ Próxima paragem'}
                    </span>
                  </div>
                  <div className="font-bold text-sm">{nextPendingStep.title}</div>
                  {nextPendingStep.notes && (
                    <p className="text-xs m-0 line-clamp-3" style={{ color: 'var(--muted)' }}>
                      {nextPendingStep.notes}
                    </p>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onToggleStep(nextPendingStep.stepKey)}
                      className="flex-1 py-2 rounded-xl text-xs font-bold text-white"
                      style={{ background: nextPendingStep.visited ? '#475569' : '#1E466E' }}
                    >
                      {nextPendingStep.visited ? '↺ Desmarcar' : '✓ Marcar como Visitado'}
                    </button>
                    {typeof nextPendingStep.latitude === 'number' && typeof nextPendingStep.longitude === 'number' && (
                      <a
                        href={buildPedestrianNavUrl(
                          nextPendingStep.latitude,
                          nextPendingStep.longitude,
                          nextPendingStep.title
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="df-input px-3.5 py-2 rounded-xl text-xs font-bold"
                      >
                        🚶 Ir a pé
                      </a>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
              Este dia tem {stageWaypoints.length} ponto(s) de passagem registados. Abre o separador <b>Roteiro</b> para consultar os horários e notas.
            </p>
          )}
        </div>
      )}

      {/* Atalhos Rápidos: Roadbook Integral PDF, Hotel da Noite & Fichas Culturais */}
      <div className="grid grid-cols-1 gap-3">
        {integralRoadbookDoc && (
          <div
            className="df-card p-3.5 flex items-center justify-between gap-3"
            style={{ borderLeft: '4px solid var(--gold)' }}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                📘 Roadbook Integral (PDF)
              </div>
              <div className="font-bold text-sm truncate mt-0.5">{integralRoadbookDoc.title}</div>
            </div>
            <button
              type="button"
              onClick={() => onOpenIntegralRoadbook && onOpenIntegralRoadbook(integralRoadbookDoc)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-white shrink-0 shadow"
              style={{ background: '#059669' }}
            >
              📄 Abrir PDF
            </button>
          </div>
        )}
        {tonightStay && (
          <div className="df-card p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--accent-bright)' }}>
                🏨 Alojamento da Noite
              </div>
              <div className="font-bold text-sm truncate mt-0.5">{tonightStay.name}</div>
              {tonightStay.address && (
                <div className="text-xs truncate mt-0.5" style={{ color: 'var(--muted)' }}>
                  📍 {tonightStay.address}
                </div>
              )}
              {tonightStay.booking_reference && (
                <div className="text-[11px] font-mono mt-1" style={{ color: 'var(--gold)' }}>
                  Reserva: {tonightStay.booking_reference}
                </div>
              )}
            </div>
            {tonightStay.address && (
              <a
                href={buildAddressNavUrl(tonightStay.address)}
                target="_blank"
                rel="noreferrer"
                className="df-input px-3 py-2 rounded-xl text-xs font-bold shrink-0"
              >
                🧭 Mapa
              </a>
            )}
          </div>
        )}

        {pois.length > 0 && (
          <div className="df-card p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                🏛️ Destaques Culturais ({pois.length})
              </div>
              <button
                type="button"
                onClick={() => onSwitchTab('guia')}
                className="text-xs font-bold underline"
                style={{ color: 'var(--accent-bright)' }}
              >
                Abrir Guia
              </button>
            </div>
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {pois.slice(0, 6).map((poi) => (
                <button
                  key={poi.id}
                  type="button"
                  onClick={() => onOpenPoiDetail(poi)}
                  className="df-input w-44 shrink-0 overflow-hidden text-left flex flex-col"
                >
                  {poi.hero_photo_url ? (
                    <img
                      src={poi.hero_photo_url}
                      alt={poi.name}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="w-full h-24 object-cover block"
                    />
                  ) : (
                    <div
                      className="w-full h-24 flex items-center justify-center text-2xl"
                      style={{ background: 'var(--surface-2)' }}
                    >
                      🏛️
                    </div>
                  )}
                  <div className="p-2.5">
                    <div className="font-bold text-xs truncate">{poi.name}</div>
                    <div className="text-[11px] truncate" style={{ color: 'var(--muted)' }}>
                      {poi.city}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
