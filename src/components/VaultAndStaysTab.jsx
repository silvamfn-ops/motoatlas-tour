import React, { useState } from 'react';
import { getSupabaseClient } from '../lib/supabase';
import { buildAddressNavUrl } from '../utils/geoUtils';

export default function VaultAndStaysTab({ docs = [], stays = [] }) {
  const supabase = getSupabaseClient();
  const [activeDocModal, setActiveDocModal] = useState(null);
  const [signedFileUrl, setSignedFileUrl] = useState('');
  const [loadingFile, setLoadingFile] = useState(false);
  const [openingRoadbook, setOpeningRoadbook] = useState(false);

  const integralRoadbookDoc = docs.find((d) => d.doc_type === 'roadbook_pdf') || null;
  const standardDocs = docs.filter((d) => d.doc_type !== 'roadbook_pdf');

  async function handleOpenIntegralRoadbook(doc) {
    if (!doc?.storage_path || !supabase) return;
    setOpeningRoadbook(true);
    try {
      const { data, error } = await supabase.storage
        .from('mototour-vault')
        .createSignedUrl(doc.storage_path, 3600);
      if (error) throw error;
      if (data?.signedUrl) {
        window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      alert('Não foi possível descarregar/abrir o Roadbook PDF: ' + err.message);
    } finally {
      setOpeningRoadbook(false);
    }
  }

  async function handleOpenDoc(doc) {
    setActiveDocModal(doc);
    setSignedFileUrl('');
    if (doc.storage_path && supabase) {
      setLoadingFile(true);
      try {
        const { data, error } = await supabase.storage
          .from('mototour-vault')
          .createSignedUrl(doc.storage_path, 3600);
        if (!error && data?.signedUrl) {
          setSignedFileUrl(data.signedUrl);
        }
      } finally {
        setLoadingFile(false);
      }
    }
  }

  return (
    <div className="space-y-5">
      {/* Cartão em Destaque: Roadbook Integral em PDF (gerido no MotoAtlas Studio) */}
      {integralRoadbookDoc && (
        <div
          className="df-card p-4 space-y-3"
          style={{ borderLeft: '4px solid var(--gold)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>
                📘 Documento Integral da Viagem
              </div>
              <h2 className="text-base font-bold m-0 mt-0.5">{integralRoadbookDoc.title}</h2>
              {integralRoadbookDoc.notes && (
                <p className="text-xs m-0 mt-1" style={{ color: 'var(--muted)' }}>
                  {integralRoadbookDoc.notes}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={openingRoadbook}
              onClick={() => handleOpenIntegralRoadbook(integralRoadbookDoc)}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-white shadow shrink-0 disabled:opacity-50"
              style={{ background: '#059669' }}
            >
              {openingRoadbook ? '⏳ A abrir...' : '📥 Abrir / Guardar PDF'}
            </button>
          </div>
          <div
            className="rounded-xl px-3 py-2 text-[11px]"
            style={{ background: 'var(--surface-2)', color: 'var(--muted)' }}
          >
            💡 <b>Dica offline:</b> Abre o PDF uma vez com rede e toca em <i>Partilhar → Guardar em Ficheiros / Livros</i> no telemóvel para consulta instantânea sem internet.
          </div>
        </div>
      )}

      {/* Bilhetes & Vouchers */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-extrabold uppercase tracking-wider m-0" style={{ color: 'var(--gold)' }}>
            🎟️ Bilhetes &amp; Documentos ({standardDocs.length})
          </h2>
        </div>

        {standardDocs.length === 0 ? (
          <div className="df-card p-5 text-center text-xs" style={{ color: 'var(--muted)' }}>
            Ainda não há bilhetes ou documentos guardados no Cofre desta viagem.
          </div>
        ) : (
          <div className="space-y-2.5">
            {standardDocs.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => handleOpenDoc(doc)}
                className="df-card w-full p-4 text-left flex items-center justify-between gap-3 active:scale-[0.99] transition"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase" style={{ color: 'var(--accent-bright)' }}>
                    {doc.doc_type === 'ticket' ? '🎫 Bilhete / Entrada' : '📄 Documento'}
                    {doc.valid_date ? ` · ${doc.valid_date}` : ''}
                  </div>
                  <div className="text-sm font-bold truncate mt-0.5">{doc.title}</div>
                  {doc.qr_code_payload && (
                    <div className="text-xs font-mono truncate mt-0.5" style={{ color: 'var(--gold)' }}>
                      Código: {doc.qr_code_payload}
                    </div>
                  )}
                </div>
                <span className="df-input px-3 py-2 rounded-xl text-xs font-bold shrink-0">
                  Abrir
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Alojamentos / Estadias */}
      <div className="space-y-2.5">
        <h2 className="text-sm font-extrabold uppercase tracking-wider m-0 px-1" style={{ color: 'var(--accent-bright)' }}>
          🏨 Alojamentos &amp; Estacionamento ({stays.length})
        </h2>

        {stays.length === 0 ? (
          <div className="df-card p-5 text-center text-xs" style={{ color: 'var(--muted)' }}>
            Ainda não existem hotéis registados nesta viagem.
          </div>
        ) : (
          <div className="space-y-3">
            {stays.map((stay) => (
              <div key={stay.id} className="df-card p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold" style={{ color: 'var(--good)' }}>
                      {stay.check_in_date || 'Check-in'} → {stay.check_out_date || 'Check-out'}
                    </div>
                    <h3 className="text-base font-bold m-0 mt-0.5">{stay.name}</h3>
                  </div>
                  {stay.address && (
                    <a
                      href={buildAddressNavUrl(stay.address)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2 rounded-xl text-xs font-bold text-white shrink-0"
                      style={{ background: '#1E466E' }}
                    >
                      🧭 Mapa
                    </a>
                  )}
                </div>

                {stay.address && (
                  <div className="text-xs" style={{ color: 'var(--muted)' }}>
                    📍 {stay.address}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 text-xs">
                  {stay.booking_reference && (
                    <span
                      className="px-2.5 py-1 rounded-lg font-mono font-bold"
                      style={{ background: 'var(--gold-soft)', color: 'var(--gold)' }}
                    >
                      Reserva: {stay.booking_reference}
                    </span>
                  )}
                  <span
                    className="px-2.5 py-1 rounded-lg font-semibold"
                    style={{ background: 'var(--surface-2)', color: 'var(--text)' }}
                  >
                    {stay.has_private_parking ? '🏍️ Garagem / Parque Privado' : '🅿️ Estacionamento Exterior'}
                  </span>
                </div>

                {stay.parking_notes && (
                  <div className="text-xs pt-1" style={{ color: 'var(--muted)' }}>
                    📝 {stay.parking_notes}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de Alto Contraste para Leitura de Código / Bilhete na Entrada */}
      {activeDocModal && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white text-slate-900 overflow-y-auto">
          <div className="bg-slate-900 text-white safe-top px-4 pb-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                🎟️ Modo Leitura Rápida
              </div>
              <h3 className="text-sm font-bold m-0 truncate">{activeDocModal.title}</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveDocModal(null)}
              className="bg-white/15 px-3.5 py-2 rounded-xl text-xs font-bold"
            >
              ✕ Fechar
            </button>
          </div>

          <div className="p-5 space-y-4 flex-1 flex flex-col items-center justify-center text-center max-w-lg mx-auto w-full">
            {activeDocModal.qr_code_payload && (
              <div className="w-full p-5 rounded-2xl border-2 border-slate-900 bg-slate-50 space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">
                  Código / Referência de Entrada
                </div>
                <div className="text-xl font-mono font-black tracking-wider break-all select-all text-slate-900">
                  {activeDocModal.qr_code_payload}
                </div>
              </div>
            )}

            {loadingFile && <div className="text-sm font-semibold text-slate-600">⏳ A carregar anexo...</div>}

            {signedFileUrl && activeDocModal.file_mime_type?.startsWith('image/') && (
              <img
                src={signedFileUrl}
                alt={activeDocModal.title}
                className="w-full rounded-xl border border-slate-300 shadow"
              />
            )}

            {signedFileUrl && !activeDocModal.file_mime_type?.startsWith('image/') && (
              <a
                href={signedFileUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full py-3.5 px-4 rounded-xl bg-blue-900 text-white font-bold text-sm shadow"
              >
                📄 Abrir Documento / PDF Original
              </a>
            )}

            {activeDocModal.notes && (
              <p className="text-xs text-slate-600 m-0">{activeDocModal.notes}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
