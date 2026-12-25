'use strict';
// Unico punto di contatto con il database. La demo sostituisce window.API.
window.API = (() => {
  const K = 'salesiani.codice', C = 'salesiani.copia';
  const leggi = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const scrivi = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* memoria non disponibile */ } };
  let codice = null;
  const estrai = t => (/(?:#c=|^)([0-9a-f]{64})$/.exec((t || '').trim()) || [])[1] || null;
  const usa = c => { if (c !== leggi(K)) scrivi(C, null); codice = c; scrivi(K, c); };
  const daLink = estrai(location.hash.length > 1 ? location.hash : '');
  if (daLink) { usa(daLink); history.replaceState(null, '', location.pathname); } else codice = leggi(K);
  async function rpc(nome, dati) {
    const { url, chiave } = window.CONFIG;
    const intest = { 'Content-Type': 'application/json', apikey: chiave };
    if (chiave.startsWith('eyJ')) intest.Authorization = 'Bearer ' + chiave;
    let r;
    try { r = await fetch(`${url}/rest/v1/rpc/${nome}`, { method: 'POST', headers: intest, body: JSON.stringify({ p_codice: codice, ...dati }), cache: 'no-store', signal: AbortSignal.timeout(15000) }); }
    catch { throw new Error('rete'); }
    if (!r.ok) {
      const t = await r.text();
      throw new Error(t.includes('collegamento_non_valido') ? 'accesso' : 'server');
    }
    const t = await r.text(); return t ? JSON.parse(t) : null;
  }
  return {
    haCodice: () => !!codice,
    entra: t => { const c = estrai(t); if (c) usa(c); return !!c; },
    copia: () => { try { return JSON.parse(leggi(C)); } catch { return null; } },
    carica: async () => { const d = await rpc('app_carica', {}); scrivi(C, JSON.stringify(d)); return d; },
    stato: (id, s) => rpc('app_stato', { p_attivita: id, p_stato: s }),
    pianifica: (id, d) => rpc('app_pianifica', { p_attivita: id, p_data: d }),
    procurare: (id, v) => rpc('app_procurare', { p_attivita: id, p_valore: v }),
    rimanda: (id, v) => rpc('app_rimanda', { p_attivita: id, p_attivo: v }),
    notifiche: {
      stato: () => rpc('app_notifiche_stato', {}),
      attiva: s => rpc('app_notifiche_attiva', { p_endpoint: s.endpoint, p_p256dh: s.keys.p256dh, p_auth: s.keys.auth }),
      spegni: e => rpc('app_notifiche_spegni', { p_endpoint: e }),
      prova: e => rpc('app_notifiche_prova', { p_endpoint: e }),
      esito: n => rpc('app_notifiche_esito', { p_invio: n })
    },
    giornata: (g, azione) => rpc('app_giornata', { p_data: g, p_azione: azione }),
    premio: (n, v) => rpc('app_premio', { p_numero: n, p_consegnato: v }),
    nota: (id, t) => rpc('app_nota', { p_attivita: id, p_testo: t }),
    zaino: (data, voce, messo) => rpc('app_zaino', { p_data: data, p_voce: voce, p_messo: messo })
  };
})();
