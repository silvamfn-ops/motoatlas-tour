import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { buildPedestrianNavUrl } from '../utils/geoUtils';

export default function WalkingMapModal({
  isOpen,
  onClose,
  title = 'Mapa Pedestre',
  userPos = null,
  parkedMoto = null,
  markers = [],
}) {
  const mapElRef = useRef(null);
  const mapInstRef = useRef(null);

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
    if (userPos) {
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

    // 1. Posição atual do utilizador (GPS do telemóvel)
    if (userPos && typeof userPos.lat === 'number') {
      const userIcon = L.divIcon({
        className: '',
        html: `<div style="width:18px;height:18px;border-radius:999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,0.28);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      L.marker([userPos.lat, userPos.lon], { icon: userIcon })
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

    // 3. Pontos do roteiro / monumentos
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

    if (boundsPts.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPts), { padding: [36, 36], maxZoom: 17 });
    }

    mapInstRef.current = map;

    return () => {
      if (mapInstRef.current) {
        mapInstRef.current.remove();
        mapInstRef.current = null;
      }
    };
  }, [isOpen, userPos, parkedMoto, markers]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: 'var(--bg)' }}>
      <div
        className="df2-header safe-top px-4 pb-3 flex items-center justify-between gap-2 shrink-0"
        style={{ borderRadius: 0 }}
      >
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wider font-bold" style={{ color: 'var(--gold)' }}>
            🗺️ Radar Pedestre
          </div>
          <h3 className="text-base font-bold m-0 truncate text-white">{title}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="df2-header-btn px-3.5 py-2 rounded-xl text-xs font-bold shrink-0"
        >
          ✕ Fechar
        </button>
      </div>

      <div ref={mapElRef} className="flex-1 w-full z-0" />

      <div
        className="safe-bottom px-4 pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
        style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-600" /> Tu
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
