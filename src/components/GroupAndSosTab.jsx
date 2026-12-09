import React, { useState } from 'react';

export default function GroupAndSosTab({ travelers = [] }) {
  const [showMedical, setShowMedical] = useState(false);

  return (
    <div className="space-y-4">
      {/* Banner SOS 112 */}
      <div
        className="df-card p-4 flex items-center justify-between gap-3"
        style={{ borderLeft: '4px solid var(--red)' }}
      >
        <div>
          <div className="text-xs font-extrabold uppercase" style={{ color: 'var(--red)' }}>
            🆘 Emergência Europeia
          </div>
          <div className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
            Polícia, Ambulância e Bombeiros (PT / ES / UE)
          </div>
        </div>
        <a
          href="tel:112"
          className="px-4 py-2.5 rounded-xl text-sm font-black text-white shadow shrink-0"
          style={{ background: '#dc2626' }}
        >
          📞 112
        </a>
      </div>

      {/* Controlo de Visibilidade de Dados Médicos / Seguro */}
      <div className="flex items-center justify-between px-1">
        <h2 className="text-sm font-extrabold uppercase tracking-wider m-0" style={{ color: 'var(--gold)' }}>
          👥 Comitiva ({travelers.length})
        </h2>
        <button
          type="button"
          onClick={() => setShowMedical(!showMedical)}
          className="df-input px-3 py-1.5 rounded-xl text-xs font-bold"
        >
          {showMedical ? '🙈 Ocultar Saúde/SOS' : '🩺 Mostrar Saúde/SOS'}
        </button>
      </div>

      {travelers.length === 0 ? (
        <div className="df-card p-5 text-center text-xs" style={{ color: 'var(--muted)' }}>
          Ainda não existem viajantes registados na comitiva desta viagem.
        </div>
      ) : (
        <div className="space-y-3">
          {travelers.map((t) => {
            const cleanPhone = (t.phone || '').replace(/\s+/g, '');
            const waPhone = cleanPhone.replace(/^\+/, '');
            return (
              <div key={t.id} className="df-card p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold">{t.nickname || t.full_name}</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        style={{ background: 'var(--surface-2)', color: 'var(--accent-bright)' }}
                      >
                        {t.role === 'passenger' ? '🎒 Pendura' : '🏍️ Piloto'}
                      </span>
                    </div>
                    {t.nickname && (
                      <div className="text-xs" style={{ color: 'var(--muted)' }}>
                        {t.full_name}
                      </div>
                    )}
                    {(t.bike_model || t.bike_plate) && (
                      <div className="text-xs font-semibold mt-1" style={{ color: 'var(--gold)' }}>
                        🏍️ {t.bike_model || 'Mota'} {t.bike_plate ? `· ${t.bike_plate}` : ''}
                      </div>
                    )}
                  </div>

                  {cleanPhone && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={`tel:${cleanPhone}`}
                        className="df-input px-3 py-2 rounded-xl text-xs font-bold"
                        title="Ligar"
                      >
                        📞
                      </a>
                      <a
                        href={`https://wa.me/${waPhone}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-2 rounded-xl text-xs font-bold text-white"
                        style={{ background: '#059669' }}
                        title="WhatsApp"
                      >
                        💬
                      </a>
                    </div>
                  )}
                </div>

                {showMedical && (
                  <div
                    className="rounded-xl p-3 space-y-1 text-xs"
                    style={{ background: 'var(--surface-2)', border: '1px solid var(--line)' }}
                  >
                    <div className="flex flex-wrap gap-3">
                      {t.blood_type && (
                        <span>
                          🩸 Grupo Sanguíneo: <b>{t.blood_type}</b>
                        </span>
                      )}
                      {t.doc_number && (
                        <span>
                          🪪 {t.doc_type || 'Doc'}: <b>{t.doc_number}</b>
                        </span>
                      )}
                    </div>
                    {t.insurance_policy && (
                      <div>
                        🛡️ Seguro: <b>{t.insurance_policy}</b>
                      </div>
                    )}
                    {t.medical_notes && (
                      <div style={{ color: 'var(--warn)' }}>
                        ⚠️ Notas Médicas: <b>{t.medical_notes}</b>
                      </div>
                    )}
                    {t.dietary_notes && (
                      <div>
                        🍽️ Alimentação: <b>{t.dietary_notes}</b>
                      </div>
                    )}
                    {(t.emergency_contact_name || t.emergency_contact_phone) && (
                      <div className="pt-1 border-t" style={{ borderColor: 'var(--line)' }}>
                        🆘 Contacto Emergência: <b>{t.emergency_contact_name}</b>{' '}
                        {t.emergency_contact_phone && (
                          <a
                            href={`tel:${t.emergency_contact_phone.replace(/\s+/g, '')}`}
                            className="underline font-bold"
                            style={{ color: 'var(--red)' }}
                          >
                            ({t.emergency_contact_phone})
                          </a>
                        )}
                      </div>
                    )}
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
