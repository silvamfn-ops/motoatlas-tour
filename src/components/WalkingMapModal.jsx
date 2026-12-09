import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { buildPedestrianNavUrl, haversineMeters, formatWalkingDistance } from '../utils/geoUtils';

const GROUP_COLORS = ['#2563eb', '#d97706', '#9333ea', '#e11d48', '#0891b2', '#65a30d'];

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VJ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function WalkingMapModal({
  isOpen,
  onClose,
  title = 'Mapa Pedestre',
  userPos = null,
  parkedMoto = null,
  markers = [],
  groupMembers = [],
  shareLocation = true,
  onToggleShareLocation,
  pinnedAiPlace = null,
  onClearPinnedAiPlace,
}) {
  const mapElRef = useRef(null);
  const mapInstRef = useRef(null);
  const groupLayerRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !mapElRef.current) return;

    if (mapInstRef.current) {
      mapInstRef.current.remove();
      mapInstRef.current = null;
    }

    const validMarkers = (markers || []).filter(
      (m) => typeof m.latitude === 'number' && typeof m.longitude === 'number'
    );

    let center = [38.7223, -9.1393];
    if (pinnedAiPlace && typeof pinnedAiPlace.lat === 'number') {
      center = [pinnedAiPlace.lat, pinnedAiPlace.lon];
    } else if (userPos) {
      center = [userPos.lat, userPos.lon];
    } else if (parkedMoto && typeof parkedMoto.latitude === 'number') {
      center = [parkedMoto.latitude, parkedMoto.longitude];
    } else if (validMarkers.length > 0) {
      center = [validMarkers[0].latitude, validMarkers[0].longitude];
    }

    const map = L.map(mapElRef.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView(center, 16);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    const boundsPts = [];

    // 1. Posição atual do utilizador (GPS)
    if (userPos && typeof userPos.lat === 'number') {
      const userIcon = L.divIcon({
        className: '',
        html: `<div style="width:24px;height:24px;border-radius:999px;background:#10b981;color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:9.5px;font-weight:900;box-shadow:0 0 0 6px rgba(16,185,129,0.28);">EU</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });
      L.marker([userPos.lat, userPos.lon], { icon: userIcon, zIndexOffset: 500 })
        .addTo(map)
        .bindPopup('<b>📍 A tua posição atual</b>');
      boundsPts.push([userPos.lat, userPos.lon]);
    }

    // 2. Mota estacionada
    if (parkedMoto && typeof parkedMoto.latitude === 'number') {
      const motoIcon = L.divIcon({
        className: '',
        html: `<div style="width:32px;height:32px;border-radius:999px;background:#059669;color:#fff;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 3px 10px rgba(0,0,0,0.4);">🏍️</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      L.marker([parkedMoto.latitude, parkedMoto.longitude], { icon: motoIcon })
        .addTo(map)
        .bindPopup(
          `<b>🏍️ Mota Estacionada</b><br/>${parkedMoto.label || ''}<br/><a href="${buildPedestrianNavUrl(
            parkedMoto.latitude,
            parkedMoto.longitude,
            parkedMoto.label || 'Mota Estacionada'
          )}" target="_blank" style="color:#0284c7;font-weight:700;">🧭 Navegar a pé até à mota</a>`
        );
      boundsPts.push([parkedMoto.latitude, parkedMoto.longitude]);
    }

    // 3. Pontos do roteiro / monumentos do Studio
    const polyCoords = [];
    validMarkers.forEach((m, idx) => {
      const badgeColor = m.color || '#1E466E';
      const pinIcon = L.divIcon({
        className: '',
        html: `<div style="width:28px;height:28px;border-radius:999px;background:${badgeColor};color:#fff;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;box-shadow:0 3px 8px rgba(0,0,0,0.35);">${
          m.badge || idx + 1
        }</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const navLink = buildPedestrianNavUrl(m.latitude, m.longitude, m.name);
      L.marker([m.latitude, m.longitude], { icon: pinIcon })
        .addTo(map)
        .bindPopup(
          `<div style="min-width:170px;">
            <div style="font-weight:800;font-size:13px;color:#0f172a;">${m.name}</div>
            ${m.subtitle ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${m.subtitle}</div>` : ''}
            <a href="${navLink}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;background:#1E466E;color:#fff;padding:4px 9px;border-radius:6px;font-size:11px;font-weight:700;text-decoration:none;">🚶 Ir a pé</a>
          </div>`
        );
      boundsPts.push([m.latitude, m.longitude]);
      polyCoords.push([m.latitude, m.longitude]);
    });

    if (polyCoords.length >= 2) {
      L.polyline(polyCoords, {
        color: '#5b9bd5',
        weight: 3.5,
        dashArray: '6, 6',
        opacity: 0.85,
      }).addTo(map);
    }

    // 4. Destino sugerido pelo Concierge IA (Restaurante / Café / Monumento)
    if (pinnedAiPlace && typeof pinnedAiPlace.lat === 'number') {
      const aiPin = L.divIcon({
        className: '',
        html: `<div style="width:34px;height:34px;border-radius:999px;background:#dc2626;color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 4px 12px rgba(0,0,0,0.45);">📍</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      const navLink = buildPedestrianNavUrl(pinnedAiPlace.lat, pinnedAiPlace.lon, pinnedAiPlace.name);
      L.marker([pinnedAiPlace.lat, pinnedAiPlace.lon], { icon: aiPin, zIndexOffset: 600 })
        .addTo(map)
        .bindPopup(
          `<div style="min-width:180px;">
            <div style="font-size:10px;font-weight:800;color:#b45309;">${pinnedAiPlace.badge}</div>
            <div style="font-weight:800;font-size:13px;color:#0f172a;">${pinnedAiPlace.name}</div>
            <div style="font-size:11px;color:#475569;">${pinnedAiPlace.distanceText} · ${pinnedAiPlace.walkTimeText}</div>
            <a href="${navLink}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;background:#059669;color:#fff;padding:5px 10px;border-radius:6px;font-size:11px;font-weight:700;text-decoration:none;">🚶 Navegar a pé</a>
          </div>`
        )
        .openPopup();
      boundsPts.push([pinnedAiPlace.lat, pinnedAiPlace.lon]);
    }

    groupLayerRef.current = L.layerGroup().addTo(map);

    if (!pinnedAiPlace && boundsPts.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [36, 36], maxZoom: 17 });
    }

    mapInstRef.current = map;
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      if (mapInstRef.current) {
        mapInstRef.current.remove();
        mapInstRef.current = null;
      }
      groupLayerRef.current = null;
    };
  }, [isOpen, userPos, parkedMoto, markers, pinnedAiPlace]);

  // Atualiza marcadores dos participantes do grupo em tempo real sem recriar o mapa
  useEffect(() => {
    if (!isOpen || !groupLayerRef.current) return;
    const layer = groupLayerRef.current;
    layer.clearLayers();

    (groupMembers || []).forEach((member, idx) => {
      if (typeof member.lat !== 'number' || typeof member.lon !== 'number') return;
      const color = GROUP_COLORS[idx % GROUP_COLORS.length];
      const initials = getInitials(member.displayName);
      const distMeters =
        userPos && typeof userPos.lat === 'number'
          ? haversineMeters(userPos.lat, userPos.lon, member.lat, member.lon)
          : null;
      const distStr = distMeters != null ? formatWalkingDistance(distMeters) : '';

      const mIcon = L.divIcon({
        className: '',
        html: `<div style="display:flex;flex-direction:column;align-items:center;">
          <div style="width:30px;height:30px;border-radius:999px;background:${color};color:#fff;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;box-shadow:0 3px 8px rgba(0,0,0,0.45);">${initials}</div>
          <div style="margin-top:2px;background:rgba(13,21,32,0.9);color:#fff;padding:1px 5px;border-radius:6px;font-size:9.5px;font-weight:800;white-space:nowrap;border:1px solid rgba(255,255,255,0.2);">${
            member.displayName.split(' ')[0]
          }${distStr ? ` · ${distStr}` : ''}</div>
        </div>`,
        iconSize: [74, 46],
        iconAnchor: [37, 15],
      });

      L.marker([member.lat, member.lon], { icon: mIcon, zIndexOffset: 450 })
        .addTo(layer)
        .bindPopup(
          `<div style="font-size:12px;">
            <b>🚶 ${member.displayName}</b>
            ${distStr ? `<br/>Distância a ti: <b>${distStr}</b>` : ''}
          </div>`
        );
    });
  }, [isOpen, groupMembers, userPos]);

  function handleFitGroupOnMap() {
    if (!mapInstRef.current) return;
    const pts = [];
    if (userPos && typeof userPos.lat === 'number') pts.push([userPos.lat, userPos.lon]);
    (groupMembers || []).forEach((m) => {
      if (typeof m.lat === 'number' && typeof m.lon === 'number') {
        pts.push([m.lat, m.lon]);
      }
    });
    if (pts.length >= 2) {
      mapInstRef.current.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 17 });
    } else if (pts.length === 1) {
      mapInstRef.current.setView(pts[0], 16, { animate: true });
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: 'var(--bg)' }}>
      <div
        className="df2-header safe-top px-4 pb-3 flex items-center justify-between gap-2 shrink-0"
        style={{ borderRadius: 0 }}
      >
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wider font-bold" style={{ color: 'var(--gold)' }}>
            🗺️ Radar Pedestre &amp; Grupo ({(groupMembers?.length || 0) + 1})
          </div>
          <h3 className="text-base font-bold m-0 truncate text-white">{title}</h3>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {groupMembers?.length > 0 && (
            <button
              type="button"
              onClick={handleFitGroupOnMap}
              className="df2-header-btn px-2.5 py-2 rounded-xl text-xs font-bold"
              title="Enquadrar todos os participantes no mapa"
            >
              🎯 Grupo
            </button>
          )}
          {typeof onToggleShareLocation === 'function' && (
            <button
              type="button"
              onClick={onToggleShareLocation}
              className="px-2.5 py-2 rounded-xl text-xs font-bold text-white"
              style={{ background: shareLocation ? '#059669' : '#475569' }}
            >
              {shareLocation ? '📡 Visível' : '🙈 Oculto'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="df2-header-btn px-3 py-2 rounded-xl text-xs font-bold"
          >
            ✕ Fechar
          </button>
        </div>
      </div>

      <div className="relative flex-1 w-full z-0">
        <div ref={mapElRef} className="w-full h-full" />

        {pinnedAiPlace && (
          <div
            className="absolute top-3 left-3 right-3 z-[400] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2 shadow-lg"
            style={{ background: 'rgba(13,21,32,0.94)', border: '1px solid rgba(214,186,130,0.45)' }}
          >
            <div className="min-w-0 text-xs">
              <div className="font-extrabold text-amber-300 truncate">
                {pinnedAiPlace.badge} · {pinnedAiPlace.name}
              </div>
              <div className="text-[11px] text-slate-300">
                {pinnedAiPlace.distanceText} ({pinnedAiPlace.walkTimeText})
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={buildPedestrianNavUrl(pinnedAiPlace.lat, pinnedAiPlace.lon, pinnedAiPlace.name)}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-600 text-white"
              >
                🚶 Ir a pé
              </a>
              {typeof onClearPinnedAiPlace === 'function' && (
                <button
                  type="button"
                  onClick={onClearPinnedAiPlace}
                  className="px-2 py-1.5 rounded-xl text-[11px] font-bold bg-slate-800 text-slate-200"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div
        className="safe-bottom px-4 pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500" /> Tu
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-600" /> Grupo ({groupMembers?.length || 0})
          </span>
          <span className="flex items-center gap-1">
            <span>🏍️</span> Mota
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: '#1E466E' }} /> Paragens
          </span>
        </div>
        <span style={{ color: 'var(--muted)' }}>Toca num pino para navegar a pé</span>
      </div>
    </div>
  );
}
